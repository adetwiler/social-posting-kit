#!/usr/bin/env node
// Send a video to your TikTok inbox as a draft. Dry run unless you add --fire.
// You then open the TikTok app, add the caption, and tap Post.
//
//   node bin/tiktok-send.mjs clip.mp4 [--caption "..."] --fire
//   node bin/tiktok-send.mjs --whoami
//
// The caption is printed (and logged to data/logs/posts.log) for you to paste, because TikTok's
// inbox upload does not take one. At most 5 drafts can wait in the inbox per 24 hours.
import { readFileSync } from 'node:fs'
import { parseArgs, helpIf, run } from '../lib/args.mjs'
import { userPath } from '../lib/paths.mjs'
import { checkRow, postRow } from '../lib/post.mjs'
import { whoami } from '../lib/tiktok.mjs'
import { logLine } from '../lib/notify.mjs'

const argv = process.argv.slice(2)
helpIf(argv, readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'))
const a = parseArgs(argv, { known: ['caption', 'account', 'fire', 'dry-run', 'whoami'], booleans: ['fire', 'dry-run', 'whoami'] })

run(async () => {
  const account = a.flag('account', '')
  if (a.has('whoami')) { console.log(await whoami(account)); return }
  const file = a.positional[0]
  if (!file) throw new Error('Which video? node bin/tiktok-send.mjs <video.mp4> [--fire]')
  const row = { id: 'one-off', platform: 'tiktok', account, when: new Date().toISOString(), post: { file: userPath(file), caption: a.flag('caption', '') } }
  console.log(checkRow(row))
  if (!a.has('fire')) { console.log('\nDry run: nothing sent. Add --fire to send.'); return }
  const r = await postRow(row)
  logLine(`tiktok one-off ${file}: ${r.note}`)
})
