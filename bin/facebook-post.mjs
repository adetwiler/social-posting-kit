#!/usr/bin/env node
// Post to your Facebook Page now, or hand a video to Facebook to publish later.
// Dry run unless you add --fire.
//
//   node bin/facebook-post.mjs --message "text" [--link https://...] --fire
//   node bin/facebook-post.mjs --message "caption" --photo a.jpg [--photo b.jpg] --fire
//   node bin/facebook-post.mjs --message "caption" --video reel.mp4 --fire
//   node bin/facebook-post.mjs --message "caption" --video reel.mp4 --schedule "2026-12-01 15:00" --fire
//
//   --comment "text"     posted as the first comment (the best place for a link)
//   --message-file f.txt the message from a file
//   --account NAME       a second page
//   --whoami             which page the token posts to
//
// --schedule (videos only): Facebook holds the video and publishes it itself at that time, so your
// computer does not need to be on. Facebook accepts 20 minutes to 28 days ahead. A vertical video
// shows as a Reel.
import { readFileSync } from 'node:fs'
import { parseArgs, helpIf, run } from '../lib/args.mjs'
import { userPath } from '../lib/paths.mjs'
import { parseWhen, fmt } from '../lib/time.mjs'
import { checkRow, postRow } from '../lib/post.mjs'
import { postToPage, whichPage, fbScheduleProblem } from '../lib/facebook.mjs'
import { rewriteLinks } from '../lib/links.mjs'

const argv = process.argv.slice(2)
helpIf(argv, readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'))
const a = parseArgs(argv, { known: ['message', 'message-file', 'link', 'photo', 'video', 'comment', 'schedule', 'account', 'fire', 'dry-run', 'whoami'], booleans: ['fire', 'dry-run', 'whoami'] })

run(async () => {
  const account = a.flag('account', '')
  if (a.has('whoami')) { console.log(await whichPage(account)); return }
  const message = a.flag('message-file') ? readFileSync(userPath(a.flag('message-file')), 'utf8').replace(/\r\n/g, '\n').trim() : a.flag('message', '')
  const row = { id: 'one-off', platform: 'facebook', account, when: new Date().toISOString(), post: {
    message, link: a.flag('link'), photos: a.all('photo').map((p) => (/^https?:\/\//.test(p) ? p : userPath(p))), video: a.flag('video') ? userPath(a.flag('video')) : undefined, comment: a.flag('comment') } }
  console.log(checkRow(row))
  const schedule = a.flag('schedule') ? parseWhen(a.flag('schedule')).toISOString() : null
  if (schedule) {
    if (!row.post.video) throw new Error('--schedule works with --video. For other posts, use the queue (bin/queue.mjs).')
    const why = fbScheduleProblem(schedule)
    if (why) throw new Error(`${fmt(schedule)} is ${why}`)
    console.log(`Facebook will publish it at ${fmt(schedule)}.`)
  }
  if (!a.has('fire')) { console.log('\nDry run: nothing posted. Add --fire to post.'); return }
  if (schedule) {
    const id = await postToPage({ account, message: rewriteLinks(message, 'facebook').text, video: row.post.video, scheduledAt: schedule })
    console.log(`\nHanded to Facebook (video id ${id}). See it under Meta Business Suite, Planner.`)
    return
  }
  const r = await postRow(row)
  console.log(`\nPosted: ${r.url}${r.note ? `\n${r.note}` : ''}`)
})
