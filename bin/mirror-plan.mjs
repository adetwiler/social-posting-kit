#!/usr/bin/env node
// Mirror your YouTube Shorts to Facebook and Instagram: one queue row per Short per platform,
// at the SAME time the Short goes public on YouTube. Rows are added as DRAFTS for you to approve.
//
//   node bin/mirror-plan.mjs                     dry run: shows the rows it would add
//   node bin/mirror-plan.mjs --add               adds them to the queue as drafts
//   --to facebook,instagram                      which platforms (default both)
//   --backfill-hour 11                           also mirror Shorts that are ALREADY public, one a day
//                                                at this hour (your time zone), oldest first, from tomorrow
//   --account NAME                               the YouTube channel (and the same name for FB/IG keys)
//   --max-seconds 180                            what counts as a Short
//
// Which local file is which video comes from data/youtube-uploads.jsonl, which bin/youtube-upload.mjs
// writes on every upload. A video uploaded some other way has no file and is listed, never guessed.
// Instagram gets the -ig1080.mp4 copy next to the original (make it: node bin/instagram-encode.mjs).
// Running it again is safe: a video that already has a row is skipped.
import { existsSync } from 'node:fs'
import { parseArgs, helpIf, run } from '../lib/args.mjs'
import { config } from '../lib/config.mjs'
import { parseWhen, fmt } from '../lib/time.mjs'
import { readQueue, addRow } from '../lib/queue.mjs'
import * as yt from '../lib/youtube.mjs'

const argv = process.argv.slice(2)
helpIf(argv, 'Usage: node bin/mirror-plan.mjs [--add] [--to facebook,instagram] [--backfill-hour 11] [--account NAME]')
const a = parseArgs(argv, { known: ['add', 'to', 'backfill-hour', 'account', 'max-seconds'], booleans: ['add'] })
const igCopy = (f) => f.replace(/\.(mp4|mov|m4v|mkv|webm)$/i, '') + '-ig1080.mp4'

run(async () => {
  const account = a.flag('account', '')
  const targets = a.flag('to', 'facebook,instagram').split(',').map((s) => s.trim()).filter(Boolean)
  const maxSec = Number(a.flag('max-seconds', 180))
  const client = await yt.youtube(account)
  const vids = await yt.listChannelVideos(client)
  const fileOf = Object.fromEntries(yt.readUploads().map((u) => [u.videoId, u.file]))
  const existing = new Set(readQueue().map((r) => r.mirrorOf && `${r.platform}:${r.mirrorOf}`).filter(Boolean))
  const now = Date.now()
  // YouTube reports a length of 0 until it finishes processing a fresh upload. Such a video is
  // NOT "not a Short": it is just not ready. Say so instead of skipping it silently.
  const processing = vids.filter((v) => v.seconds === 0)
  const shorts = vids.filter((v) => v.seconds > 0 && v.seconds <= maxSec)
  const scheduled = shorts.filter((v) => v.privacy === 'private' && v.publishAt && new Date(v.publishAt).getTime() > now)
  const backfill = a.flag('backfill-hour') != null ? shorts.filter((v) => v.privacy === 'public').sort((x, y) => x.publishedAt.localeCompare(y.publishedAt)) : []

  const plan = []
  const problems = []
  const tz = config().timeZone
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const dayPlus = (n) => { const d = new Date(`${today}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
  const hour = String(a.flag('backfill-hour', 11)).padStart(2, '0')
  const add = (v, when, kind) => {
    const file = fileOf[v.id]
    if (!file) return problems.push(`${v.id} "${v.title}": no local file on record (not uploaded with this kit)`)
    if (!existsSync(file)) return problems.push(`${v.id} "${v.title}": file is gone: ${file}`)
    const message = v.description.trim() ? `${v.title}\n\n${v.description.trim()}` : v.title
    for (const platform of targets) {
      if (existing.has(`${platform}:${v.id}`)) continue
      const post = platform === 'facebook' ? { message, video: file } : { kind: 'reel', files: [igCopy(file)], caption: message }
      if (platform === 'instagram' && !existsSync(igCopy(file))) problems.push(`${v.id}: Instagram copy missing, make it before approving: node bin/instagram-encode.mjs "${file}"`)
      plan.push({ id: `${platform}-yt-${v.id}`, platform, account, when, status: 'draft', mirrorOf: v.id, mirrorKind: kind, post })
    }
  }
  for (const v of scheduled) add(v, new Date(v.publishAt).toISOString(), 'mirror')
  let d = 1
  for (const v of backfill) { add(v, parseWhen(`${dayPlus(d)} ${hour}:00`).toISOString(), 'backfill'); d++ }

  for (const v of processing) problems.push(`${v.id} "${v.title}": YouTube is still processing it (no length yet). Run this again in a few minutes.`)
  plan.sort((x, y) => x.when.localeCompare(y.when))
  for (const r of plan) console.log(`${fmt(r.when).padEnd(22)} ${r.platform.padEnd(9)} ${r.mirrorKind.padEnd(8)} ${r.id}`)
  if (problems.length) console.log('\nPROBLEMS:\n  ' + problems.join('\n  '))
  if (!a.has('add')) { console.log(`\n${plan.length} row(s) would be added as drafts. Add --add to add them.`); return }
  for (const r of plan) addRow(r)
  console.log(`\nAdded ${plan.length} draft(s). Read them (node bin/queue.mjs list), then approve.`)
})
