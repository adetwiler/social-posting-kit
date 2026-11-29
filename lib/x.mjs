// x.mjs - post to X (Twitter) with the v2 API: single posts, threads, images and video.
//
// Keys (.env): X_CLIENT_ID, X_CLIENT_SECRET (your X app), X_REFRESH_TOKEN (per account:
// X_REFRESH_TOKEN_<ACCOUNT>). Get the refresh token with: node bin/x-auth.mjs [--account NAME]
//
// Lessons kept:
//   - X ROTATES the refresh token every time it is used. The new one is saved to .env BEFORE
//     anything else happens, or the account is locked out the next day.
//   - Refreshing also kills the previous access token. So one post fetches ONE token and passes it
//     to the media upload; letting the upload fetch its own made every image post fail with 401.
//   - X counts every link as 23 characters, however long or short it really is.
//   - An image or video that fails to upload stops the post. A post that silently drops its
//     picture is not the post you approved.
import { readFileSync, statSync } from 'node:fs'
import { basename, extname } from 'node:path'
import { key, keyName, setKey } from './env.mjs'
import { MIME } from './media.mjs'

const TOKEN_URL = 'https://api.x.com/2/oauth2/token'
const TWEETS_URL = 'https://api.x.com/2/tweets'
const UPLOAD_URL = 'https://api.x.com/2/media/upload'
export const SCOPES = ['tweet.read', 'tweet.write', 'users.read', 'media.write', 'offline.access']
export const MAX = 280
const TCO = 23

/** Split a thread file into posts: posts are separated by a line holding only --- */
export const splitThread = (text) => String(text).replace(/\r\n/g, '\n').split(/^\s*---\s*$/m).map((s) => s.trim()).filter(Boolean)

export const xLength = (text) => String(text).replace(/https?:\/\/\S+/g, 'x'.repeat(TCO)).length

export function basicAuth() {
  return 'Basic ' + Buffer.from(`${key('X_CLIENT_ID', null, { required: true })}:${key('X_CLIENT_SECRET', null, { required: true })}`).toString('base64')
}

/** A fresh access token; saves the rotated refresh token first. */
export async function accessToken(account) {
  const name = keyName('X_REFRESH_TOKEN', account)
  const refresh = key('X_REFRESH_TOKEN', account, { required: true, hint: `Run: node bin/x-auth.mjs${account ? ' --account ' + account : ''}` })
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { Authorization: basicAuth(), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh }),
  })
  const tok = await res.json().catch(() => ({}))
  if (!res.ok || !tok.access_token) throw new Error(`X sign-in failed (${res.status}): ${JSON.stringify(tok).slice(0, 200)}. If this keeps happening, run bin/x-auth.mjs again.`)
  // If the token came from the plain key (no account suffix), save it back to that same key.
  const saveAs = key(name) ? name : 'X_REFRESH_TOKEN'
  if (tok.refresh_token && tok.refresh_token !== refresh) setKey(saveAs, tok.refresh_token)
  return tok.access_token
}

/** Throws with a plain reason if any post is too long or the thread is empty. */
export function checkThread(posts) {
  if (!Array.isArray(posts) || !posts.length) throw new Error('Nothing to post: the thread is empty.')
  const long = posts.map((p, i) => (xLength(p) > MAX ? `#${i + 1} (${xLength(p)})` : null)).filter(Boolean)
  if (long.length) throw new Error(`Too long for X (280 max, links count as 23): ${long.join(', ')}`)
}

async function uploadImage(token, file) {
  const form = new FormData()
  form.append('media', new Blob([readFileSync(file)], { type: MIME[extname(file).toLowerCase()] || 'application/octet-stream' }), basename(file))
  form.append('media_category', 'tweet_image')
  const res = await fetch(UPLOAD_URL, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`image upload refused (${res.status}): ${body?.detail || JSON.stringify(body).slice(0, 200)}${res.status === 403 ? ' (the token probably lacks media.write: run bin/x-auth.mjs again)' : ''}`)
  const id = body?.data?.id || body?.media_id_string || body?.id
  if (!id) throw new Error(`image upload returned no id: ${JSON.stringify(body).slice(0, 200)}`)
  return id
}

async function uploadVideo(token, file) {
  const bytes = readFileSync(file)
  const auth = { Authorization: `Bearer ${token}` }
  const init = await fetch(`${UPLOAD_URL}/initialize`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ media_type: 'video/mp4', total_bytes: bytes.length, media_category: 'tweet_video' }) })
  const ib = await init.json().catch(() => ({}))
  const id = ib?.data?.id
  if (!init.ok || !id) throw new Error(`video upload could not start (${init.status}): ${JSON.stringify(ib).slice(0, 200)}`)
  const CHUNK = 4 * 1024 * 1024
  for (let i = 0; i * CHUNK < bytes.length; i++) {
    const form = new FormData()
    form.append('segment_index', String(i))
    form.append('media', new Blob([bytes.subarray(i * CHUNK, (i + 1) * CHUNK)]), basename(file))
    const ap = await fetch(`${UPLOAD_URL}/${id}/append`, { method: 'POST', headers: auth, body: form })
    if (!ap.ok) throw new Error(`video piece ${i} refused (${ap.status}): ${(await ap.text()).slice(0, 200)}`)
  }
  const fin = await fetch(`${UPLOAD_URL}/${id}/finalize`, { method: 'POST', headers: auth })
  let body = await fin.json().catch(() => ({}))
  if (!fin.ok) throw new Error(`video finalize refused (${fin.status}): ${JSON.stringify(body).slice(0, 200)}`)
  // A post sent while the video is still processing silently drops it, so wait for "succeeded".
  let info = body?.data?.processing_info
  const started = Date.now()
  while (info && info.state !== 'succeeded') {
    if (info.state === 'failed') throw new Error(`X could not process the video: ${JSON.stringify(info).slice(0, 200)}`)
    if (Date.now() - started > 180_000) throw new Error('X was still processing the video after 3 minutes.')
    await new Promise((r) => setTimeout(r, (info.check_after_secs || 2) * 1000))
    body = await (await fetch(`${UPLOAD_URL}?media_id=${id}&command=STATUS`, { headers: auth })).json().catch(() => ({}))
    info = body?.data?.processing_info
  }
  return id
}

const isVideo = (f) => /\.(mp4|mov|m4v)$/i.test(f)

/**
 * Post a thread (one post is a thread of one). Media rides on the first post.
 * @returns {Promise<{ids:string[], url:string}>}
 */
export async function postThread(account, posts, { media = [] } = {}) {
  checkThread(posts)
  for (const m of media) statSync(m) // missing file: fail before anything is posted
  const token = await accessToken(account)
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
  const ids = []
  for (const [i, text] of posts.entries()) {
    const body = ids.length ? { text, reply: { in_reply_to_tweet_id: ids[ids.length - 1] } } : { text }
    if (i === 0 && media.length) {
      const mediaIds = []
      for (const m of media) mediaIds.push(isVideo(m) ? await uploadVideo(token, m) : await uploadImage(token, m))
      body.media = { media_ids: mediaIds }
    }
    const res = await fetch(TWEETS_URL, { method: 'POST', headers, body: JSON.stringify(body) })
    const j = await res.json().catch(() => ({}))
    if (!res.ok || !j.data?.id) {
      const err = new Error(`post ${i + 1}/${posts.length} failed (${res.status}): ${JSON.stringify(j).slice(0, 200)}. Already posted: ${ids.join(',') || 'none'}`)
      err.partial = ids
      throw err
    }
    ids.push(j.data.id)
  }
  return { ids, url: `https://x.com/i/status/${ids[0]}` }
}

export async function whoami(account) {
  const token = await accessToken(account)
  const me = await fetch('https://api.x.com/2/users/me', { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json())
  return me?.data?.username || null
}
