// tiktok.mjs - send a video to your TikTok INBOX as a draft. You then open the TikTok app, write
// the caption, and tap Post. That tap is the publish.
//
// Why inbox and not direct posting: direct posting needs TikTok's "Direct Post" audit. Upload to
// inbox only needs the video.upload scope, and in Sandbox mode with your own account as a test
// user it needs no app review at all.
//
// Keys (.env): TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET, TIKTOK_REFRESH_TOKEN (per account:
// TIKTOK_REFRESH_TOKEN_<ACCOUNT>). Get the refresh token with: node bin/tiktok-auth.mjs
//
// Lessons kept:
//   - The access token lasts 24 hours and is made fresh each run. The refresh token lasts a year,
//     and TikTok MAY hand back a new one. A new one is saved to .env right away.
//   - A file up to 64 MB must go as ONE chunk the size of the whole file. Sending 12 MB as a 10 MB
//     chunk got "The chunk size is invalid".
//   - At most 5 drafts can wait in the inbox per 24 hours.
import { statSync, openSync, readSync, closeSync } from 'node:fs'
import { key, keyName, setKey } from './env.mjs'

const API = 'https://open.tiktokapis.com'
const MB = 1024 * 1024
export const SCOPES = ['user.info.basic', 'video.upload']

export function chunkPlan(size, chunk = 10 * MB) {
  if (!(size > 0)) throw new Error('TikTok: the video is empty')
  if (size <= 64 * MB) return { chunkSize: size, count: 1 }
  const c = Math.min(Math.max(chunk, 5 * MB), 64 * MB)
  const count = Math.max(1, Math.floor(size / c))
  if (size - c * (count - 1) > 128 * MB) throw new Error('TikTok: the last chunk would be over 128 MB')
  return { chunkSize: c, count }
}

export function chunkRanges(size, plan) {
  const out = []
  for (let i = 0; i < plan.count; i++) {
    const start = i * plan.chunkSize
    out.push([start, i === plan.count - 1 ? size - 1 : start + plan.chunkSize - 1])
  }
  return out
}

async function api(path, { token, body, form } = {}) {
  const res = await fetch(API + path, {
    method: 'POST',
    headers: form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8' },
    body: form ? new URLSearchParams(form).toString() : JSON.stringify(body ?? {}),
  })
  return { status: res.status, json: await res.json().catch(() => ({})) }
}

/** Swap an authorization code (from bin/tiktok-auth.mjs) for tokens. */
export async function exchangeCode(code, redirectUri) {
  const { json } = await api('/v2/oauth/token/', { form: {
    client_key: key('TIKTOK_CLIENT_KEY', null, { required: true }), client_secret: key('TIKTOK_CLIENT_SECRET', null, { required: true }),
    code, grant_type: 'authorization_code', redirect_uri: redirectUri } })
  if (!json.refresh_token) throw new Error(`TikTok did not return a token: ${json.error || ''} ${json.error_description || JSON.stringify(json).slice(0, 300)}`)
  return json
}

export async function accessToken(account) {
  const name = keyName('TIKTOK_REFRESH_TOKEN', account)
  const rt = key('TIKTOK_REFRESH_TOKEN', account, { required: true, hint: 'Run: node bin/tiktok-auth.mjs' })
  const { json } = await api('/v2/oauth/token/', { form: {
    client_key: key('TIKTOK_CLIENT_KEY', null, { required: true }), client_secret: key('TIKTOK_CLIENT_SECRET', null, { required: true }),
    grant_type: 'refresh_token', refresh_token: rt } })
  if (!json.access_token) throw new Error(`TikTok sign-in failed: ${json.error || ''} ${json.error_description || JSON.stringify(json).slice(0, 200)}`)
  const saveAs = key(name) ? name : 'TIKTOK_REFRESH_TOKEN'
  if (json.refresh_token && json.refresh_token !== rt) setKey(saveAs, json.refresh_token)
  return json.access_token
}

export async function whoami(account) {
  const token = await accessToken(account)
  const j = await fetch(`${API}/v2/user/info/?fields=open_id,display_name`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json()).catch(() => ({}))
  if (j.error?.code && j.error.code !== 'ok') throw new Error(`TikTok user/info ${j.error.code}: ${j.error.message}`)
  return j.data?.user?.display_name || null
}

/** Upload one local video to the inbox. Resolves when TikTok says it reached the inbox. */
export async function uploadToInbox(file, { account, pollMs = 3000, maxPolls = 60 } = {}) {
  if (!/\.(mp4|mov|webm)$/i.test(file)) throw new Error(`TikTok takes mp4, mov or webm: ${file}`)
  const token = await accessToken(account)
  const size = statSync(file).size
  const plan = chunkPlan(size)
  const init = await api('/v2/post/publish/inbox/video/init/', { token, body: { source_info: { source: 'FILE_UPLOAD', video_size: size, chunk_size: plan.chunkSize, total_chunk_count: plan.count } } })
  const { publish_id: publishId, upload_url: uploadUrl } = init.json.data || {}
  if (!publishId || !uploadUrl) throw new Error(`TikTok upload could not start (${init.status}): ${init.json.error?.code || ''} ${init.json.error?.message || ''}`)
  const type = /\.mov$/i.test(file) ? 'video/quicktime' : /\.webm$/i.test(file) ? 'video/webm' : 'video/mp4'
  const fd = openSync(file, 'r')
  try {
    for (const [start, end] of chunkRanges(size, plan)) {
      const buf = Buffer.alloc(end - start + 1)
      readSync(fd, buf, 0, buf.length, start)
      const put = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': type, 'Content-Length': String(buf.length), 'Content-Range': `bytes ${start}-${end}/${size}` }, body: buf })
      if (![200, 201, 206].includes(put.status)) throw new Error(`TikTok refused bytes ${start}-${end} (${put.status})`)
    }
  } finally { closeSync(fd) }
  let status = 'PROCESSING_UPLOAD'
  for (let i = 0; i < maxPolls; i++) {
    const s = await api('/v2/post/publish/status/fetch/', { token, body: { publish_id: publishId } })
    status = s.json.data?.status || status
    if (status === 'SEND_TO_USER_INBOX' || status === 'PUBLISH_COMPLETE') return { publishId, status }
    if (status === 'FAILED') throw new Error(`TikTok could not process it: ${s.json.data?.fail_reason || 'no reason given'}`)
    await new Promise((r) => setTimeout(r, pollMs))
  }
  throw new Error(`TikTok was still at ${status} after ${maxPolls} checks (it may still arrive in the inbox; check the app before sending again)`)
}
