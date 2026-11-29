// instagram.mjs - post to an Instagram professional (Business or Creator) account that is linked
// to your Facebook Page: Reels, single images, carousels (2 to 10 images) and image Stories.
//
// Keys (.env): INSTAGRAM_USER_ID plus the page's FACEBOOK_PAGE_TOKEN and FACEBOOK_PAGE_ID
// (per account: INSTAGRAM_USER_ID_<ACCOUNT> and so on). bin/facebook-auth.mjs finds and saves all
// three when the Instagram account is linked to the page.
//
// How Instagram posting works (it is a 3-step dance, and each step can fail separately):
//   1. create a "container" (Instagram's draft of the post),
//   2. upload the video into it (Reels) and wait until Instagram says FINISHED,
//   3. publish the container.
// Instagram's API cannot schedule ahead. The kit's scheduler waits until the time and then does
// all three steps.
//
// Lessons kept:
//   - Upload Reels in 16 MB pieces. One big request times out at about 40 seconds and the
//     container then fails with "Video Transcoding Error".
//   - The reply to the LAST piece can time out even though every byte arrived. Do not treat that
//     as failure; ask the container's status instead.
//   - Never upload into the same container twice. Once it is FINISHED, only publish.
//   - Instagram only takes images as a public URL. A local image is first uploaded to your Page as
//     an unpublished, temporary photo, and that photo's URL is handed to Instagram. Nothing shows
//     on the Page.
//   - Reels: 300 MB max, vertical 1080x1920 is the safe shape. Send a 1080p copy, not a 4K master.
//   - Caption: 2,200 characters max, 30 hashtags max.
import { readFileSync, statSync } from 'node:fs'
import { basename, extname } from 'node:path'
import { key } from './env.mjs'
import { GRAPH } from './facebook.mjs'
import { MIME } from './media.mjs'

export const CHUNK = 16e6
export const CAPTION_MAX = 2200
export const HASHTAG_MAX = 30

export function igCreds(account) {
  const hint = 'Run: node bin/facebook-auth.mjs (it saves the Instagram id too, once the account is linked to the page)'
  return {
    igUser: key('INSTAGRAM_USER_ID', account, { required: true, hint }),
    token: key('INSTAGRAM_TOKEN', account) || key('FACEBOOK_PAGE_TOKEN', account, { required: true, hint }),
    pageId: key('FACEBOOK_PAGE_ID', account),
  }
}

export function captionProblems(caption) {
  const c = String(caption ?? '')
  const out = []
  if (c.length > CAPTION_MAX) out.push(`caption is ${c.length} characters; Instagram allows ${CAPTION_MAX}`)
  const tags = c.match(/(^|\s)#[\p{L}\p{N}_]+/gu) ?? []
  if (tags.length > HASHTAG_MAX) out.push(`${tags.length} hashtags; Instagram allows ${HASHTAG_MAX}`)
  return out
}

/** [start, end) byte ranges for a chunked upload. */
export function chunks(size, chunk = CHUNK) {
  if (!(size > 0)) throw new Error(`bad upload size ${size}`)
  const out = []
  for (let off = 0; off < size; off += chunk) out.push([off, Math.min(size, off + chunk)])
  return out
}

/** What to do next with a container, given what we saved and what Instagram reports. Pure. */
export function nextStep(st, remote) {
  if (st?.mediaId) return 'done'
  if (!st?.containerId) return 'create'
  if (remote === 'PUBLISHED') return 'recover-published'
  if (remote === 'EXPIRED') return 'recreate'
  if (remote === 'ERROR') return 'fail'
  if (remote === 'FINISHED') return 'publish'
  if (!st.uploadedAt) return 'upload'
  return 'wait'
}

async function graph(method, path, params, token) {
  const q = new URLSearchParams({ ...params, access_token: token })
  const r = await fetch(method === 'GET' ? `${GRAPH}/${path}?${q}` : `${GRAPH}/${path}`, method === 'GET' ? {} : { method, body: q })
  const text = await r.text()
  let j
  try { j = JSON.parse(text) } catch { throw new Error(`Instagram ${path}: HTTP ${r.status}, unreadable reply: ${text.slice(0, 200)}`) }
  if (j.error) throw new Error(`Instagram ${path}: ${j.error.message || JSON.stringify(j.error).slice(0, 300)}`)
  return j
}

async function hostImage(file, c) {
  if (/^https?:\/\//.test(file)) return file
  if (!c.pageId) throw new Error('FACEBOOK_PAGE_ID is needed to host a local image for Instagram.')
  if (!/\.jpe?g$/i.test(file)) throw new Error(`Instagram takes JPEG images. Convert ${basename(file)} to .jpg first.`)
  const body = new FormData()
  body.set('access_token', c.token); body.set('published', 'false'); body.set('temporary', 'true')
  body.set('source', new Blob([readFileSync(file)], { type: MIME[extname(file).toLowerCase()] }), basename(file))
  const up = await (await fetch(`${GRAPH}/${c.pageId}/photos`, { method: 'POST', body })).json()
  if (!up.id) throw new Error(`could not host ${basename(file)}: ${up.error?.message || JSON.stringify(up).slice(0, 300)}`)
  const p = await graph('GET', up.id, { fields: 'images' }, c.token)
  const best = [...(p.images ?? [])].sort((a, b) => b.width - a.width)[0]
  if (!best?.source) throw new Error(`no image URL came back for ${basename(file)}`)
  return best.source
}

async function uploadReel(st, file, c, log) {
  const buf = readFileSync(file)
  const parts = chunks(buf.length)
  for (const [i, [start, end]] of parts.entries()) {
    const r = await fetch(st.uploadUri, { method: 'POST', headers: { Authorization: `OAuth ${c.token}`, offset: String(start), file_size: String(buf.length) }, body: buf.subarray(start, end) })
    const text = await r.text()
    let j = {}
    try { j = JSON.parse(text) } catch { /* reported below */ }
    const last = i === parts.length - 1
    if (last && r.status === 400 && j.debug_info?.type === 'ProcessingFailedError') { log('last piece sent; the reply timed out, so the container status decides'); break }
    if (last ? !(r.ok && j.success === true) : r.status !== 206 && !(r.ok && j.success === true)) {
      throw new Error(`upload piece ${i + 1}/${parts.length}: HTTP ${r.status} ${text.slice(0, 300)}`)
    }
  }
  st.uploadedAt = new Date().toISOString()
}

/**
 * Drive one post as far as it can go. `st` is a plain object the caller saves after every
 * `save()` call, so a crash or a timeout resumes where it stopped instead of posting twice.
 *
 * post: { kind: 'reel'|'image'|'carousel'|'story', files: [paths or URLs], caption }
 * returns { status: 'posted'|'waiting'|'failed', permalink? }
 */
export async function advance(post, st, { account, save = () => {}, log = console.log, budgetMs = 5 * 60e3, maxReelBytes = 300e6 } = {}) {
  const c = igCreds(account)
  const kind = post.kind || 'reel'
  const files = post.files || []
  if (!files.length) throw new Error('Instagram post has no file.')
  const deadline = Date.now() + budgetMs
  for (;;) {
    const remote = st.containerId ? (await graph('GET', st.containerId, { fields: 'status_code,status' }, c.token)).status_code ?? null : null
    const step = nextStep(st, remote)
    if (step === 'done') return { status: 'posted', permalink: st.permalink }
    if (step === 'create') {
      if (kind === 'reel') {
        const size = statSync(files[0]).size
        if (size > maxReelBytes) throw new Error(`${basename(files[0])} is ${(size / 1e6).toFixed(0)} MB; Instagram Reels allow 300 MB. Make a 1080p copy: node bin/instagram-encode.mjs`)
        const j = await graph('POST', `${c.igUser}/media`, { media_type: 'REELS', upload_type: 'resumable', caption: post.caption || '', share_to_feed: 'true' }, c.token)
        Object.assign(st, { containerId: j.id, uploadUri: j.uri, containerCreatedAt: new Date().toISOString(), uploadedAt: null })
      } else if (kind === 'carousel') {
        if (files.length < 2 || files.length > 10) throw new Error('A carousel needs 2 to 10 images.')
        const children = []
        for (const f of files) children.push((await graph('POST', `${c.igUser}/media`, { image_url: await hostImage(f, c), is_carousel_item: 'true' }, c.token)).id)
        const j = await graph('POST', `${c.igUser}/media`, { media_type: 'CAROUSEL', children: children.join(','), caption: post.caption || '' }, c.token)
        Object.assign(st, { containerId: j.id, containerCreatedAt: new Date().toISOString(), uploadedAt: new Date().toISOString() })
      } else if (kind === 'image' || kind === 'story') {
        const params = kind === 'story' ? { image_url: await hostImage(files[0], c), media_type: 'STORIES' } : { image_url: await hostImage(files[0], c), caption: post.caption || '' }
        const j = await graph('POST', `${c.igUser}/media`, params, c.token)
        Object.assign(st, { containerId: j.id, containerCreatedAt: new Date().toISOString(), uploadedAt: new Date().toISOString() })
      } else throw new Error(`unknown Instagram kind "${kind}" (use reel, image, carousel or story)`)
      save(); log(`container ${st.containerId} created`); continue
    }
    if (step === 'upload') { await uploadReel(st, files[0], c, log); save(); log('video uploaded'); continue }
    if (step === 'recreate') { Object.assign(st, { containerId: null, uploadUri: null, uploadedAt: null }); save(); continue }
    if (step === 'fail') {
      const s = await graph('GET', st.containerId, { fields: 'status' }, c.token)
      throw new Error(`Instagram could not process it: ${s.status || 'no detail given'}`)
    }
    if (step === 'recover-published') {
      const j = await graph('GET', `${c.igUser}/media`, { fields: 'id,caption', limit: '50' }, c.token)
      const hit = (j.data ?? []).find((m) => (m.caption ?? '').trim() === String(post.caption || '').trim())
      if (!hit) throw new Error('Instagram says it was published, but the post was not found. Check the account by hand; do not post again.')
      st.mediaId = hit.id
    }
    if (step === 'publish') st.mediaId = (await graph('POST', `${c.igUser}/media_publish`, { creation_id: st.containerId }, c.token)).id
    if (st.mediaId) {
      st.postedAt ??= new Date().toISOString(); save()
      const m = await graph('GET', st.mediaId, { fields: 'permalink,media_product_type' }, c.token).catch(() => ({}))
      st.permalink = m.permalink; save()
      return { status: 'posted', permalink: st.permalink }
    }
    if (Date.now() > deadline) return { status: 'waiting' }
    log(`Instagram is still processing (${remote}); checking again in 10 seconds`)
    await new Promise((r) => setTimeout(r, 10_000))
  }
}

/** Free read: posts used in the last 24 hours, out of the account's limit. */
export async function quota(account) {
  const c = igCreds(account)
  const j = await graph('GET', `${c.igUser}/content_publishing_limit`, { fields: 'config,quota_usage' }, c.token)
  const d = j.data?.[0] ?? {}
  return { used: Number(d.quota_usage ?? 0), total: Number(d.config?.quota_total ?? 0) }
}

export async function whoami(account) {
  const c = igCreds(account)
  const j = await graph('GET', c.igUser, { fields: 'username' }, c.token)
  return j.username
}
