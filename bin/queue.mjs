#!/usr/bin/env node
// The posting queue: add posts for later, read them, approve them. The scheduler
// (bin/scheduler.mjs) sends approved posts when their time comes.
//
// Add (every new post starts as a DRAFT; nothing goes out until you approve it):
//   node bin/queue.mjs add x         --when "2026-12-01 09:00" --text "post one" [--text "reply"] [--media img.png]
//   node bin/queue.mjs add facebook  --when "..." --message "..." [--photo a.jpg] [--video v.mp4] [--link URL] [--comment "..."]
//   node bin/queue.mjs add instagram --when "..." --kind reel|image|carousel|story --file f [--file f2] --caption "..."
//   node bin/queue.mjs add tiktok    --when "..." --file clip.mp4 [--caption "..."]
//   node bin/queue.mjs add youtube   --when "..." --file v.mp4 --title "..." [--desc-file d.txt] [--privacy public] [--thumbnail t.png]
//     common: --account NAME, --id my-id, --approve (skip the draft step), --text-file / --caption-file / --message-file
//   node bin/queue.mjs import rows.json     add many rows at once (see docs/queue.md for the shape)
//
// Read and decide:
//   node bin/queue.mjs list [--all]          what is coming up (--all includes posted, dropped, failed)
//   node bin/queue.mjs show <id>             one row in full
//   node bin/queue.mjs approve <id> [...]    draft -> approved
//   node bin/queue.mjs unapprove <id>        approved -> draft
//   node bin/queue.mjs move <id> --when "..."
//   node bin/queue.mjs drop <id>             take it off (kept in the file; restore brings it back)
//   node bin/queue.mjs restore <id>          dropped / missed -> draft
//   node bin/queue.mjs retry <id>            failed -> approved, attempts reset
//
// Tip for YouTube: `youtube-upload --publish-at` hands the schedule to YouTube itself, so your
// computer does not need to be on. Use the queue for YouTube only if you want the upload itself later.
import { readFileSync } from 'node:fs'
import { parseArgs, helpIf, run } from '../lib/args.mjs'
import { userPath } from '../lib/paths.mjs'
import { parseWhen, fmt } from '../lib/time.mjs'
import { addRow, readQueue, updateRow, validateRow, queuePath, PLATFORMS } from '../lib/queue.mjs'
import { checkRow } from '../lib/post.mjs'

const argv = process.argv.slice(2)
const HELP = readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n')
helpIf(argv, HELP)
const a = parseArgs(argv, {
  known: ['when', 'text', 'text-file', 'media', 'message', 'message-file', 'photo', 'video', 'link', 'comment', 'kind', 'file', 'caption', 'caption-file', 'title', 'desc', 'desc-file', 'privacy', 'thumbnail', 'tags', 'playlist', 'account', 'id', 'approve', 'all'],
  booleans: ['approve', 'all'],
})
const [cmd, ...rest] = a.positional
const readText = (flagName, fileFlag) => (a.flag(fileFlag) ? readFileSync(userPath(a.flag(fileFlag)), 'utf8').replace(/\r\n/g, '\n').trim() : a.flag(flagName, ''))
const local = (f) => (/^https?:\/\//.test(f) ? f : userPath(f))

function buildPost(platform) {
  switch (platform) {
    case 'x': {
      let posts = a.all('text')
      if (a.flag('text-file')) posts = readText('text', 'text-file').split(/^\s*---\s*$/m).map((s) => s.trim()).filter(Boolean)
      return { posts, media: a.all('media').map(local) }
    }
    case 'facebook': return { message: readText('message', 'message-file'), photos: a.all('photo').map(local), video: a.flag('video') ? local(a.flag('video')) : undefined, link: a.flag('link') || undefined, comment: a.flag('comment') || undefined }
    case 'instagram': return { kind: a.flag('kind', 'reel'), files: a.all('file').map(local), caption: readText('caption', 'caption-file') }
    case 'tiktok': return { file: a.flag('file') ? local(a.flag('file')) : undefined, caption: readText('caption', 'caption-file') }
    case 'youtube': return { file: a.flag('file') ? local(a.flag('file')) : undefined, title: a.flag('title'), description: readText('desc', 'desc-file'), privacy: a.flag('privacy') || undefined, thumbnail: a.flag('thumbnail') ? local(a.flag('thumbnail')) : undefined, tags: (a.flag('tags') || '').split(',').map((t) => t.trim()).filter(Boolean), playlists: a.all('playlist') }
    default: throw new Error(`Which platform? ${PLATFORMS.join(', ')}`)
  }
}

function line(r) {
  return `${fmt(r.when).padEnd(22)} ${r.status.padEnd(9)} ${r.platform.padEnd(9)} ${(r.account || '-').padEnd(8)} ${r.id}${r.lastError && r.status !== 'posted' ? `\n${' '.repeat(23)}last error: ${String(r.lastError).slice(0, 120)}` : ''}${r.result?.url ? `\n${' '.repeat(23)}${r.result.url}` : ''}`
}

run(async () => {
  if (!cmd) { console.log(HELP); return }
  if (cmd === 'add') {
    const platform = rest[0]
    if (!a.flag('when')) throw new Error('When should it go out? --when "2026-12-01 09:00" (your time zone) or --when now')
    const when = parseWhen(a.flag('when')).toISOString()
    const id = a.flag('id') || `${platform}-${when.slice(0, 16).replace(/[:T]/g, '')}-${Math.random().toString(36).slice(2, 6)}`
    const row = { id, platform, account: a.flag('account', ''), when, status: a.has('approve') ? 'approved' : 'draft', post: buildPost(platform) }
    validateRow({ ...row, created: '' })
    console.log(checkRow(row))
    addRow(row)
    console.log(`\nAdded ${id} as ${row.status} for ${fmt(when)}.${row.status === 'draft' ? `\nApprove it when you have read it: node bin/queue.mjs approve ${id}` : ''}`)
    return
  }
  if (cmd === 'import') {
    const rows = JSON.parse(readFileSync(userPath(rest[0]), 'utf8').replace(/^\uFEFF/, ''))
    let n = 0
    for (const r of Array.isArray(rows) ? rows : rows.rows || []) {
      const row = { ...r, when: parseWhen(r.when).toISOString(), status: r.status === 'approved' ? 'approved' : 'draft' }
      try { checkRow(row); addRow(row); n++ } catch (e) { console.log(`skipped ${r.id}: ${e.message}`) }
    }
    console.log(`Added ${n} row(s).`)
    return
  }
  const q = readQueue()
  if (cmd === 'list') {
    const rows = q.filter((r) => a.has('all') || ['draft', 'approved', 'failed'].includes(r.status)).sort((x, y) => new Date(x.when) - new Date(y.when))
    if (!rows.length) { console.log(`Nothing in the queue (${queuePath()}).`); return }
    for (const r of rows) console.log(line(r))
    const drafts = rows.filter((r) => r.status === 'draft').length
    if (drafts) console.log(`\n${drafts} draft(s) waiting for approval.`)
    return
  }
  if (cmd === 'show') { const r = q.find((x) => x.id === rest[0]); if (!r) throw new Error(`No row "${rest[0]}"`); console.log(JSON.stringify(r, null, 2)); return }
  const ids = rest
  if (!ids.length) throw new Error(`Which row? node bin/queue.mjs ${cmd} <id>`)
  for (const id of ids) {
    const r = updateRow(id, (row) => {
      if (cmd === 'approve') { if (row.status !== 'draft') throw new Error(`${id} is ${row.status}, not a draft`); checkRow(row); row.status = 'approved'; row.approvedAt = new Date().toISOString() }
      else if (cmd === 'unapprove') { if (row.status !== 'approved') throw new Error(`${id} is ${row.status}`); row.status = 'draft' }
      else if (cmd === 'move') { if (row.status === 'posted') throw new Error(`${id} already posted`); row.when = parseWhen(a.flag('when')).toISOString() }
      else if (cmd === 'drop') { if (row.status === 'posted') throw new Error(`${id} already posted; delete it on the platform`); row.droppedFrom = row.status; row.status = 'dropped' }
      else if (cmd === 'restore') { if (!['dropped', 'missed'].includes(row.status)) throw new Error(`${id} is ${row.status}`); row.status = 'draft' }
      else if (cmd === 'retry') { if (row.status !== 'failed') throw new Error(`${id} is ${row.status}, not failed`); row.status = 'approved'; row.attempts = 0 }
      else throw new Error(`Unknown command "${cmd}". Run with --help.`)
    })
    console.log(line(r))
  }
})
