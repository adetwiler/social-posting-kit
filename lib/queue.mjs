// queue.mjs - the ONE list of scheduled posts, for every platform: data/queue.json.
//
// A row's life:
//   draft     added, waiting for a person to read it and approve it
//   approved  will go out at its time when the scheduler runs with --fire
//   posted    done (the platform's id and link are saved on the row)
//   failed    tried maxAttempts times; the error is on the row. `queue retry <id>` brings it back.
//   missed    more than scheduler.maxLateHours late, so it was not posted late
//   dropped   you took it off. Still in the file. `queue restore <id>` brings it back.
//
// Nothing is ever deleted from the file, so nothing you queued can be lost by a mistake.
import { readFileSync, writeFileSync, renameSync, existsSync, openSync, closeSync, unlinkSync, statSync } from 'node:fs'
import { dataFile } from './paths.mjs'

export const PLATFORMS = ['youtube', 'facebook', 'instagram', 'x', 'tiktok']
export const STATUSES = ['draft', 'approved', 'posted', 'failed', 'missed', 'dropped']

export const queuePath = () => dataFile('queue.json')

export function readQueue(file = queuePath()) {
  if (!existsSync(file)) return []
  const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
  if (!text.trim()) return []
  const q = JSON.parse(text)
  if (!Array.isArray(q)) throw new Error(`${file} should be a list ([ ... ]).`)
  return q
}

export function writeQueue(rows, file = queuePath()) {
  const tmp = `${file}.tmp-${process.pid}`
  const body = JSON.stringify(rows, null, 2) + '\n'
  try { writeFileSync(tmp, body); renameSync(tmp, file) } catch { writeFileSync(file, body) }
}

/** Check a row before it goes in. Throws with a plain reason. */
export function validateRow(row) {
  if (!row.id || !/^[A-Za-z0-9._-]+$/.test(row.id)) throw new Error(`bad id "${row.id}" (letters, numbers, dot, dash, underscore)`)
  if (!PLATFORMS.includes(row.platform)) throw new Error(`unknown platform "${row.platform}" (use ${PLATFORMS.join(', ')})`)
  if (!STATUSES.includes(row.status)) throw new Error(`unknown status "${row.status}"`)
  if (Number.isNaN(new Date(row.when).getTime())) throw new Error(`bad time "${row.when}"`)
  const p = row.post || {}
  if (row.platform === 'x' && !(Array.isArray(p.posts) && p.posts.length)) throw new Error('an X row needs post.posts (a list of one or more posts)')
  if (row.platform === 'youtube' && !(p.file && p.title)) throw new Error('a YouTube row needs post.file and post.title')
  if (row.platform === 'tiktok' && !p.file) throw new Error('a TikTok row needs post.file')
  if (row.platform === 'instagram' && !(Array.isArray(p.files) && p.files.length)) throw new Error('an Instagram row needs post.files')
  if (row.platform === 'facebook' && !(p.message || p.video || p.photos?.length || p.link)) throw new Error('a Facebook row needs a message, link, photos or video')
  return row
}

export function addRow(row, file = queuePath()) {
  const q = readQueue(file)
  const full = { status: 'draft', account: '', created: new Date().toISOString(), attempts: 0, ...row }
  validateRow(full)
  if (q.some((r) => r.id === full.id)) throw new Error(`id "${full.id}" is already in the queue. Pick another id.`)
  q.push(full)
  writeQueue(q, file)
  return full
}

/** Change one row in place with a function. Returns the changed row. */
export function updateRow(id, fn, file = queuePath()) {
  const q = readQueue(file)
  const row = q.find((r) => r.id === id)
  if (!row) throw new Error(`No row with id "${id}". Run: node bin/queue.mjs list`)
  fn(row)
  ;(row.history ??= []).push({ at: new Date().toISOString(), status: row.status })
  writeQueue(q, file)
  return row
}

/**
 * Which rows the scheduler may act on now, oldest first. Pure, so it can be tested.
 * Returns [{ row, action: 'post'|'miss'|'wait-gap' }].
 */
export function dueRows(rows, { now = Date.now(), maxLateHours = 0, minGapMinutes = 0 } = {}) {
  const lastPost = new Map()
  for (const r of rows) if (r.status === 'posted' && r.postedAt) {
    const k = `${r.platform}:${r.account || ''}`
    lastPost.set(k, Math.max(lastPost.get(k) || 0, new Date(r.postedAt).getTime()))
  }
  const out = []
  const due = rows.filter((r) => r.status === 'approved' && new Date(r.when).getTime() <= now).sort((a, b) => new Date(a.when) - new Date(b.when))
  const takenThisRun = new Set()
  for (const r of due) {
    const k = `${r.platform}:${r.account || ''}`
    if (maxLateHours > 0 && now - new Date(r.when).getTime() > maxLateHours * 3600e3 && !r.state?.containerId) { out.push({ row: r, action: 'miss' }); continue }
    const gapOk = now - (lastPost.get(k) || 0) >= minGapMinutes * 60e3
    // In-progress Instagram rows always resume; otherwise one new post per platform+account per run.
    if (r.state?.containerId || (gapOk && !takenThisRun.has(k))) { out.push({ row: r, action: 'post' }); takenThisRun.add(k) }
    else out.push({ row: r, action: 'wait-gap' })
  }
  return out
}

/** A lock so two scheduler runs (a timer and a --watch) never post the same row at once. */
export function withLock(fn) {
  const lock = dataFile('scheduler.lock')
  if (existsSync(lock)) {
    const age = Date.now() - statSync(lock).mtimeMs
    if (age < 30 * 60e3) { console.log('Another scheduler run is in progress (data/scheduler.lock). Skipping this run.'); return Promise.resolve(null) }
    unlinkSync(lock) // a crashed run left it behind more than 30 minutes ago
  }
  let fd
  try { fd = openSync(lock, 'wx') } catch { console.log('Another scheduler run just started. Skipping this run.'); return Promise.resolve(null) }
  closeSync(fd)
  return Promise.resolve().then(fn).finally(() => { try { unlinkSync(lock) } catch { /* already gone */ } })
}
