#!/usr/bin/env node
// Post to Instagram now. Dry run unless you add --fire. (To post later, use bin/queue.mjs.)
//
//   node bin/instagram-post.mjs reel     clip-ig1080.mp4 --caption "..." --fire
//   node bin/instagram-post.mjs image    photo.jpg       --caption "..." --fire
//   node bin/instagram-post.mjs carousel a.jpg b.jpg c.jpg --caption "..." --fire
//   node bin/instagram-post.mjs story    photo.jpg --fire
//
//   --caption-file f.txt   the caption from a file
//   --account NAME         a second account
//   --whoami               which Instagram account the token posts to, and today's posting quota
//
// Reels: send a 1080x1920 copy under 300 MB, not a 4K master (bin/instagram-encode.mjs makes one).
// Images must be JPEG. Instagram cannot schedule through the API; the queue does that for you.
// If a Reel is still processing when this gives up waiting, run the same command again: it picks
// up the same upload (saved in data/instagram-oneoff.json) instead of posting twice.
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs'
import { parseArgs, helpIf, run } from '../lib/args.mjs'
import { userPath, dataFile } from '../lib/paths.mjs'
import { checkRow, postRow } from '../lib/post.mjs'
import { whoami, quota } from '../lib/instagram.mjs'

const argv = process.argv.slice(2)
helpIf(argv, readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'))
const a = parseArgs(argv, { known: ['caption', 'caption-file', 'account', 'fire', 'dry-run', 'whoami'], booleans: ['fire', 'dry-run', 'whoami'] })

run(async () => {
  const account = a.flag('account', '')
  if (a.has('whoami')) { const q = await quota(account); console.log(`@${await whoami(account)} (posts in the last 24h: ${q.used} of ${q.total})`); return }
  const [kind, ...files] = a.positional
  if (!['reel', 'image', 'carousel', 'story'].includes(kind) || !files.length) throw new Error('Usage: node bin/instagram-post.mjs reel|image|carousel|story <file...> --caption "..." [--fire]')
  const caption = a.flag('caption-file') ? readFileSync(userPath(a.flag('caption-file')), 'utf8').replace(/\r\n/g, '\n').trim() : a.flag('caption', '')
  const post = { kind, files: files.map((f) => (/^https?:\/\//.test(f) ? f : userPath(f))), caption }
  const resumeFile = dataFile('instagram-oneoff.json')
  const saved = existsSync(resumeFile) ? JSON.parse(readFileSync(resumeFile, 'utf8')) : null
  const same = saved && JSON.stringify(saved.post) === JSON.stringify(post) && (saved.account || '') === account
  const row = { id: 'one-off', platform: 'instagram', account, when: new Date().toISOString(), post, state: same ? saved.state : {} }
  console.log(checkRow(row))
  if (same) console.log('(resuming an earlier upload of this same post)')
  if (!a.has('fire')) { console.log('\nDry run: nothing posted. Add --fire to post.'); return }
  const save = () => writeFileSync(resumeFile, JSON.stringify({ post, account, state: row.state }, null, 1))
  try {
    const r = await postRow(row, { save })
    unlinkSync(resumeFile)
    console.log(`\nPosted: ${r.url || r.id}`)
  } catch (e) {
    if (e.retryLater) { console.log('\nInstagram is still processing the video. Run the same command again in a few minutes; it will continue, not repost.'); return }
    throw e
  }
})
