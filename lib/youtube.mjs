// youtube.mjs - YouTube Data API v3: sign-in, upload, schedule, privacy, thumbnail, playlists,
// title/description edits, and reading what is on the channel.
//
// Keys (.env): YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET (one Google Cloud OAuth client), and one
// YOUTUBE_REFRESH_TOKEN per channel (YOUTUBE_REFRESH_TOKEN_<ACCOUNT> for extra channels).
// Get the refresh token with: node bin/youtube-auth.mjs [--account NAME]
//
// Lessons kept from running this for real:
//   - videos.update REPLACES the whole part you send. Sending only {privacyStatus} silently clears
//     made-for-kids and embeddable; sending only a description wipes the title and tags. So every
//     edit here reads the current value first and sends everything back.
//   - A scheduled video MUST be private with publishAt. Send publishAt with public or unlisted and
//     YouTube ignores the schedule and publishes right away.
//   - containsSyntheticMedia is ignored on upload, so it is set by a second call afterwards.
//   - For a Short, set the thumbnail after processing finishes or it may not stick.
import { createReadStream, readFileSync, statSync, appendFileSync, existsSync } from 'node:fs'
import { basename, extname } from 'node:path'
import { key } from './env.mjs'
import { dataFile } from './paths.mjs'
import { MIME } from './media.mjs'

const API = 'https://www.googleapis.com/youtube/v3/'
const UPLOAD = 'https://www.googleapis.com/upload/youtube/v3/'

export const SCOPES_READ = ['https://www.googleapis.com/auth/youtube.readonly']
export const SCOPES_WRITE = ['https://www.googleapis.com/auth/youtube']

export async function accessToken(account) {
  const hint = `Run: node bin/youtube-auth.mjs${account ? ' --account ' + account : ''}`
  const body = new URLSearchParams({
    client_id: key('YOUTUBE_CLIENT_ID', null, { required: true }),
    client_secret: key('YOUTUBE_CLIENT_SECRET', null, { required: true }),
    refresh_token: key('YOUTUBE_REFRESH_TOKEN', account, { required: true, hint }),
    grant_type: 'refresh_token',
  })
  const tok = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body }).then((r) => r.json())
  if (!tok.access_token) {
    const why = tok.error === 'invalid_grant'
      ? 'Google refused the refresh token (revoked, expired, or the OAuth app is still in "Testing", which expires tokens after 7 days). ' + hint
      : JSON.stringify(tok)
    throw new Error(`YouTube sign-in failed: ${why}`)
  }
  return { token: tok.access_token, scope: tok.scope || '' }
}

/** A signed-in client for one channel. */
export async function youtube(account) {
  const { token, scope } = await accessToken(account)
  const api = async (path, init = {}) => {
    const r = await fetch(API + path, { ...init, headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(init.headers || {}) } })
    const j = await r.json().catch(() => ({}))
    if (j.error) throw new Error(`YouTube ${path.split('?')[0]}: ${j.error.message || JSON.stringify(j.error).slice(0, 300)}`)
    return j
  }
  const canWrite = /auth\/youtube($|\s)|youtube\.force-ssl|youtube\.upload/.test(scope)
  const requireWrite = () => {
    if (!canWrite) throw new Error(`This channel's token is read-only (scopes: ${scope}). Re-run: node bin/youtube-auth.mjs${account ? ' --account ' + account : ''}`)
  }
  return { token, scope, canWrite, requireWrite, api, account }
}

export async function channelName(yt) {
  const ch = await yt.api('channels?part=snippet&mine=true')
  const name = ch.items?.[0]?.snippet?.title
  if (!name) throw new Error('Signed in, but no YouTube channel came back for this Google account. Pick the channel (brand account) on the consent screen.')
  return name
}

/** Check a schedule time. Returns an ISO string, or throws. */
export function checkPublishAt(at, now = Date.now()) {
  const when = new Date(at)
  if (Number.isNaN(when.getTime())) throw new Error(`Not a time I can read: ${at}. Use e.g. 2026-12-01T15:00:00-05:00`)
  if (when.getTime() <= now) throw new Error(`${when.toISOString()} is in the past. YouTube would publish it right away.`)
  return when.toISOString()
}

/** The metadata body for videos.insert. Pure, so it can be tested. */
export function uploadMeta({ title, description = '', tags = [], categoryId = '22', privacy = 'unlisted', publishAt = null, madeForKids = false }) {
  return {
    snippet: { title, description, tags, categoryId },
    status: { privacyStatus: publishAt ? 'private' : privacy, ...(publishAt ? { publishAt } : {}), selfDeclaredMadeForKids: !!madeForKids, embeddable: true },
  }
}

/** Resumable upload of a local file. Returns the new video id. */
export async function uploadVideo(yt, file, meta) {
  yt.requireWrite()
  const size = statSync(file).size
  const start = await fetch(`${UPLOAD}videos?uploadType=resumable&part=snippet,status`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${yt.token}`, 'content-type': 'application/json', 'X-Upload-Content-Length': String(size), 'X-Upload-Content-Type': 'video/*' },
    body: JSON.stringify(meta),
  })
  if (!start.ok) throw new Error(`upload could not start (${start.status}): ${(await start.text()).slice(0, 500)}`)
  const session = start.headers.get('location')
  if (!session) throw new Error('YouTube did not return an upload address.')
  const res = await fetch(session, { method: 'PUT', headers: { 'content-type': 'video/*', 'content-length': String(size) }, body: createReadStream(file), duplex: 'half' })
  const out = await res.json().catch(() => ({}))
  if (!res.ok || !out.id) throw new Error(`upload failed (${res.status}): ${JSON.stringify(out).slice(0, 600)}`)
  return out
}

/** Record every upload so other tools (the mirror planner) know which file became which video. */
export function recordUpload(row) {
  appendFileSync(dataFile('youtube-uploads.jsonl'), JSON.stringify({ at: new Date().toISOString(), ...row }) + '\n')
}

export function readUploads() {
  const f = dataFile('youtube-uploads.jsonl')
  if (!existsSync(f)) return []
  return readFileSync(f, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => { try { return JSON.parse(l) } catch { return null } }).filter(Boolean)
}

export async function waitForProcessing(yt, id, { maxMinutes = 15, log = console.log } = {}) {
  for (let i = 0; i < maxMinutes * 4; i++) {
    const p = await yt.api(`videos?part=processingDetails&id=${id}`).catch(() => ({}))
    const st = p.items?.[0]?.processingDetails?.processingStatus
    if (st === 'succeeded') return st
    if (st === 'failed' || st === 'terminated') { log(`processing ${st}`); return st }
    if (i === 0) log('waiting for YouTube to finish processing...')
    await new Promise((r) => setTimeout(r, 15_000))
  }
  return 'timeout'
}

/** Set the custom thumbnail. PNG or JPEG, 2 MB max. */
export async function setThumbnail(yt, id, image) {
  yt.requireWrite()
  const mime = MIME[extname(image).toLowerCase()]
  if (!['image/png', 'image/jpeg'].includes(mime)) throw new Error('YouTube thumbnails must be PNG or JPEG.')
  const size = statSync(image).size
  if (size > 2 * 1024 * 1024) throw new Error(`${basename(image)} is ${(size / 1048576).toFixed(2)} MB. YouTube allows 2 MB.`)
  const r = await fetch(`${UPLOAD}thumbnails/set?videoId=${id}&uploadType=media`, { method: 'POST', headers: { Authorization: `Bearer ${yt.token}`, 'content-type': mime }, body: readFileSync(image) })
  if (!r.ok) {
    const t = await r.text()
    throw new Error(`thumbnail failed (${r.status}): ${t.slice(0, 300)}${r.status === 403 ? '\n(403 usually means custom thumbnails are not enabled yet: verify the channel by phone at youtube.com/verify)' : ''}`)
  }
}

export async function uploadCaptions(yt, id, srtFile, lang = 'en') {
  const boundary = 'cap' + Date.now()
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ snippet: { videoId: id, language: lang, name: '' } })}\r\n--${boundary}\r\ncontent-type: application/octet-stream\r\n\r\n`),
    readFileSync(srtFile), Buffer.from(`\r\n--${boundary}--\r\n`)])
  const r = await fetch(`${UPLOAD}captions?uploadType=multipart&part=snippet`, { method: 'POST', headers: { Authorization: `Bearer ${yt.token}`, 'content-type': `multipart/related; boundary=${boundary}` }, body })
  if (!r.ok) throw new Error(`captions failed (${r.status}): ${(await r.text()).slice(0, 300)}`)
}

/** Read the current status, change only privacy (and the schedule), send the rest back. */
export async function setPrivacy(yt, id, { privacy, at = null }) {
  yt.requireWrite()
  const info = await yt.api(`videos?part=snippet,status&id=${id}`)
  const item = info.items?.[0]
  if (!item) throw new Error(`Video ${id} is not on this channel.`)
  const status = { ...item.status, privacyStatus: at ? 'private' : privacy }
  if (at) status.publishAt = new Date(at).toISOString()
  else delete status.publishAt
  const out = await yt.api('videos?part=status', { method: 'PUT', body: JSON.stringify({ id, status }) })
  return { before: item.status, after: out.status, title: item.snippet.title }
}

/** Mark the video as containing altered or synthetic media (YouTube's disclosure). */
export async function setSynthetic(yt, id) {
  const info = await yt.api(`videos?part=status&id=${id}`)
  const status = { ...info.items[0].status, containsSyntheticMedia: true }
  return yt.api('videos?part=status', { method: 'PUT', body: JSON.stringify({ id, status }) })
}

/** Change title / description / tags, keeping every other snippet field. Null means "keep". */
export async function updateSnippet(yt, id, { title = null, description = null, tags = null }) {
  yt.requireWrite()
  const got = await yt.api(`videos?part=snippet&id=${id}`)
  const s = got.items?.[0]?.snippet
  if (!s) throw new Error(`Video ${id} is not on this channel.`)
  const snippet = {
    title: title ?? s.title,
    description: description ?? s.description,
    tags: tags ?? s.tags ?? [],
    categoryId: s.categoryId,
    ...(s.defaultLanguage ? { defaultLanguage: s.defaultLanguage } : {}),
    ...(s.defaultAudioLanguage ? { defaultAudioLanguage: s.defaultAudioLanguage } : {}),
  }
  const out = await yt.api('videos?part=snippet', { method: 'PUT', body: JSON.stringify({ id, snippet }) })
  return { before: s, after: out.snippet }
}

export async function listPlaylists(yt) {
  const all = []
  let page = ''
  do {
    const r = await yt.api(`playlists?part=snippet&mine=true&maxResults=50${page ? '&pageToken=' + page : ''}`)
    all.push(...(r.items || []))
    page = r.nextPageToken || ''
  } while (page)
  return all
}

/** Find one playlist by id, exact title, or a title fragment that matches only one. */
export function resolvePlaylist(playlists, name) {
  const n = String(name).toLowerCase()
  const exact = playlists.find((p) => p.id === name || p.snippet.title.toLowerCase() === n)
  if (exact) return exact
  const loose = playlists.filter((p) => p.snippet.title.toLowerCase().includes(n))
  return loose.length === 1 ? loose[0] : null
}

export async function addToPlaylist(yt, videoId, playlistId) {
  return yt.api('playlistItems?part=snippet', { method: 'POST', body: JSON.stringify({ snippet: { playlistId, resourceId: { kind: 'youtube#video', videoId } } }) })
}

/** Every upload on the channel with its status and times. */
export async function listChannelVideos(yt) {
  const ch = await yt.api('channels?part=contentDetails&mine=true')
  const uploads = ch.items?.[0]?.contentDetails?.relatedPlaylists?.uploads
  if (!uploads) return []
  const ids = []
  let page = ''
  do {
    const pl = await yt.api(`playlistItems?part=contentDetails&playlistId=${uploads}&maxResults=50${page ? '&pageToken=' + page : ''}`)
    ids.push(...(pl.items || []).map((i) => i.contentDetails.videoId))
    page = pl.nextPageToken || ''
  } while (page)
  const out = []
  for (let i = 0; i < ids.length; i += 50) {
    const vs = await yt.api(`videos?part=status,snippet,contentDetails,statistics&id=${ids.slice(i, i + 50).join(',')}`)
    for (const v of vs.items || []) out.push({
      id: v.id, title: v.snippet.title, description: v.snippet.description || '',
      privacy: v.status.privacyStatus, publishAt: v.status.publishAt || null, publishedAt: v.snippet.publishedAt,
      seconds: isoSeconds(v.contentDetails.duration), views: Number(v.statistics?.viewCount || 0),
    })
  }
  return out
}

export function isoSeconds(d) {
  const m = String(d || '').match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/)
  if (!m) return 0
  return (Number(m[1] || 0) * 86400) + (Number(m[2] || 0) * 3600) + (Number(m[3] || 0) * 60) + Number(m[4] || 0)
}
