// facebook.mjs - post to a Facebook PAGE with the Graph API: text, link, photo(s), native video
// (which Facebook shows as a Reel when it is vertical), and videos scheduled inside Facebook.
//
// Keys (.env): FACEBOOK_PAGE_ID and FACEBOOK_PAGE_TOKEN (per page: FACEBOOK_PAGE_ID_<ACCOUNT>).
// Get them with: node bin/facebook-auth.mjs
//
// IMPORTANT: no API can post to a personal Facebook profile. Meta removed that in 2018, and
// "professional mode" does not change it. Pages only. A personal post is copy-paste by hand.
//
// Lessons kept:
//   - Video always goes up in chunks to graph-video.facebook.com. One big request over a few tens
//     of MB is refused (413) or dropped with an empty reply.
//   - A scheduled video (scheduledAt) is held by Facebook and published by Facebook at that time,
//     so your computer does not need to be on. Facebook only accepts a time between about 20
//     minutes and 28 days from now (checked in fbScheduleProblem below).
//   - Links do best in the FIRST COMMENT, not the post body (use `comment`).
//   - Too many uploads too fast on a new page triggers spam code 368. Space batches out.
import { readFileSync } from 'node:fs'
import { basename, extname } from 'node:path'
import { key } from './env.mjs'
import { MIME } from './media.mjs'

export const GRAPH_VERSION = 'v25.0'
export const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`

export function pageCreds(account) {
  const hint = 'Run: node bin/facebook-auth.mjs'
  return {
    pageId: key('FACEBOOK_PAGE_ID', account, { required: true, hint }),
    token: key('FACEBOOK_PAGE_TOKEN', account, { required: true, hint }),
  }
}

export async function graphGet(path, params) {
  const r = await fetch(`${GRAPH}/${path}?${new URLSearchParams(params)}`)
  const j = await r.json().catch(() => ({}))
  if (j.error) throw new Error(`Facebook ${path.split('?')[0]}: ${j.error.message || JSON.stringify(j.error).slice(0, 300)}`)
  return j
}

/** Why Facebook would refuse this schedule time, or null when it is fine. */
export function fbScheduleProblem(at, now = Date.now()) {
  const t = new Date(at).getTime()
  if (!Number.isFinite(t)) return `not a time: ${at}`
  if (t < now + 20 * 60e3) return 'less than 20 minutes away (Facebook refuses that; post it now instead, or pick a later time)'
  if (t > now + 28 * 864e5) return 'more than 28 days away (Facebook refuses that; schedule it later)'
  return null
}

const mimeOf = (f) => MIME[extname(f).toLowerCase()] || 'application/octet-stream'

async function uploadVideoChunked({ pageId, token, file, message, scheduledAt }) {
  const VG = `${GRAPH.replace('graph.facebook.com', 'graph-video.facebook.com')}/${pageId}/videos`
  const call = async (fields, chunk) => {
    const form = new FormData()
    form.set('access_token', token)
    for (const [k, v] of Object.entries(fields)) form.set(k, String(v))
    if (chunk) form.set('video_file_chunk', new Blob([chunk], { type: 'application/octet-stream' }), basename(file))
    const r = await fetch(VG, { method: 'POST', body: form })
    const text = await r.text()
    let out
    try { out = JSON.parse(text) } catch { throw new Error(`video ${fields.upload_phase}: HTTP ${r.status}, unreadable reply: ${text.slice(0, 200) || '(empty)'}`) }
    if (out.error) throw new Error(`video ${fields.upload_phase}: ${out.error.message || JSON.stringify(out.error).slice(0, 300)}`)
    return out
  }
  const buf = readFileSync(file)
  const s = await call({ upload_phase: 'start', file_size: buf.length })
  let start = Number(s.start_offset), end = Number(s.end_offset)
  while (start < end) {
    const t = await call({ upload_phase: 'transfer', upload_session_id: s.upload_session_id, start_offset: start }, buf.subarray(start, end))
    start = Number(t.start_offset); end = Number(t.end_offset)
  }
  const fin = { upload_phase: 'finish', upload_session_id: s.upload_session_id, description: message || '' }
  if (scheduledAt) { fin.published = 'false'; fin.scheduled_publish_time = Math.floor(new Date(scheduledAt).getTime() / 1000) }
  const f = await call(fin)
  if (!f.success) throw new Error(`video upload did not finish: ${JSON.stringify(f).slice(0, 200)}`)
  return s.video_id
}

async function photoForm(token, photo, extra) {
  const b = new FormData()
  b.set('access_token', token)
  for (const [k, v] of Object.entries(extra)) b.set(k, v)
  if (/^https?:\/\//.test(photo)) b.set('url', photo)
  else b.set('source', new Blob([readFileSync(photo)], { type: mimeOf(photo) }), basename(photo))
  return b
}

/**
 * Post to the page. Give exactly one of: message only (text), link, photo (one path/URL or an
 * array for a multi-photo post), or video. Returns the post (or video) id.
 */
export async function postToPage({ account, message = '', link, photo, video, comment, scheduledAt }) {
  const { pageId, token } = pageCreds(account)
  if (scheduledAt && !video) throw new Error('Facebook scheduling here is for video posts. Use the scheduler for other kinds.')
  if (scheduledAt && comment) throw new Error('A scheduled post cannot get a first comment yet (it is not published).')
  if (scheduledAt) { const p = fbScheduleProblem(scheduledAt); if (p) throw new Error(`Schedule time is ${p}.`) }
  let j
  if (video) {
    j = { id: await uploadVideoChunked({ pageId, token, file: video, message, scheduledAt }) }
  } else if (Array.isArray(photo) && photo.length > 1) {
    const ids = []
    for (const p of photo) {
      const u = await (await fetch(`${GRAPH}/${pageId}/photos`, { method: 'POST', body: await photoForm(token, p, { published: 'false' }) })).json()
      if (u.error || !u.id) throw new Error(`photo ${basename(String(p))}: ${u.error?.message || JSON.stringify(u).slice(0, 300)}`)
      ids.push(u.id)
    }
    const body = new URLSearchParams({ message, access_token: token })
    ids.forEach((id, i) => body.set(`attached_media[${i}]`, JSON.stringify({ media_fbid: id })))
    j = await (await fetch(`${GRAPH}/${pageId}/feed`, { method: 'POST', body })).json()
  } else if (photo) {
    const one = Array.isArray(photo) ? photo[0] : photo
    j = await (await fetch(`${GRAPH}/${pageId}/photos`, { method: 'POST', body: await photoForm(token, one, { caption: message }) })).json()
  } else {
    if (!message && !link) throw new Error('Nothing to post.')
    const body = new URLSearchParams({ message, access_token: token })
    if (link) body.set('link', link)
    j = await (await fetch(`${GRAPH}/${pageId}/feed`, { method: 'POST', body })).json()
  }
  if (j.error) throw new Error(`Facebook refused the post: ${j.error.message || JSON.stringify(j.error).slice(0, 300)}`)
  const postId = j.post_id || j.id
  if (comment) {
    const cj = await (await fetch(`${GRAPH}/${postId}/comments`, { method: 'POST', body: new URLSearchParams({ message: comment, access_token: token }) })).json()
    if (cj.error) {
      const err = new Error(`posted ${postId} but the first comment failed: ${cj.error.message}. Add the comment by hand; do not post again.`)
      err.postedId = postId
      throw err
    }
  }
  return postId
}

/** Free read: which page this token posts to. */
export async function whichPage(account) {
  const { pageId, token } = pageCreds(account)
  const p = await graphGet(pageId, { fields: 'id,name', access_token: token })
  return p.name
}
