#!/usr/bin/env node
// Put your posting schedule in your calendar: writes a .ics file you import into Google Calendar,
// Outlook, or Apple Calendar. Works on any computer (no Calendar app automation).
//
//   node bin/calendar.mjs                        every approved and draft row -> data/posting-schedule.ics
//   node bin/calendar.mjs --out C:\Users\you\Desktop\posts.ics
//   node bin/calendar.mjs --event "Short goes live" --start "2026-12-01 15:00" [--minutes 15] [--alert 15] [--notes "..."] [--url https://...]
//
// Import: Google Calendar -> Settings -> Import & export -> Import.  Outlook -> double-click the file.
// Each event keeps the same id every time, so importing again updates events instead of doubling them
// (Google and Outlook both do this; if one ever doubles, delete the old ones and import once).
import { writeFileSync } from 'node:fs'
import { parseArgs, helpIf, run } from '../lib/args.mjs'
import { userPath, dataFile } from '../lib/paths.mjs'
import { parseWhen } from '../lib/time.mjs'
import { readQueue } from '../lib/queue.mjs'
import { vevent, ics, stamp } from '../lib/ics.mjs'

const argv = process.argv.slice(2)
helpIf(argv, 'Usage: node bin/calendar.mjs [--out file.ics] | --event "title" --start "YYYY-MM-DD HH:MM" [--minutes 15] [--alert 15] [--notes ".."] [--url ..]')
const a = parseArgs(argv, { known: ['out', 'event', 'start', 'minutes', 'alert', 'notes', 'url'] })

run(async () => {
  const out = a.flag('out') ? userPath(a.flag('out')) : dataFile(a.flag('event') ? 'event.ics' : 'posting-schedule.ics')
  let events
  if (a.flag('event')) {
    if (!a.flag('start')) throw new Error('--event needs --start "YYYY-MM-DD HH:MM"')
    const start = parseWhen(a.flag('start'))
    events = [vevent({ uid: `${stamp(start)}-${Buffer.from(a.flag('event')).toString('hex').slice(0, 16)}@social-posting-kit`, title: a.flag('event'), start, minutes: Number(a.flag('minutes', 15)), alert: Number(a.flag('alert', 15)), notes: a.flag('notes', ''), url: a.flag('url', '') })]
  } else {
    const rows = readQueue().filter((r) => ['approved', 'draft'].includes(r.status) && new Date(r.when).getTime() > Date.now() - 864e5)
    events = rows.map((r) => {
      const text = r.post?.title || r.post?.posts?.[0] || r.post?.message || r.post?.caption || ''
      return vevent({ uid: `${r.id}@social-posting-kit`, title: `${r.status === 'draft' ? '[DRAFT] ' : ''}${r.platform}: ${String(text).split('\n')[0].slice(0, 60)}`, start: r.when, alert: r.status === 'draft' ? 60 : 0, notes: `${r.id}\n${text}` })
    })
  }
  writeFileSync(out, ics(events))
  console.log(`Wrote ${events.length} event(s) to ${out}\nImport it into your calendar (see --help).`)
})
