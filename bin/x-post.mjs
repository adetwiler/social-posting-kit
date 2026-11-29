#!/usr/bin/env node
// Post to X right now. Dry run unless you add --fire. (To post later, use bin/queue.mjs.)
//
//   node bin/x-post.mjs "one post"                                   dry run
//   node bin/x-post.mjs "post one" "post two" "post three" --fire    a thread
//   node bin/x-post.mjs --file thread.txt --fire                     a thread from a file: posts are
//                                                                    separated by a line with only ---
//   --media <image or video>   attach to the first post (repeat for up to 4 images)
//   --account NAME             which account (.env X_REFRESH_TOKEN_NAME)
//   node bin/x-post.mjs --whoami                                     which account the token is for
//
// Tip: X shows links in the body with less reach. Put the link in the second post (a reply).
import { readFileSync } from 'node:fs'
import { parseArgs, helpIf, run } from '../lib/args.mjs'
import { userPath } from '../lib/paths.mjs'
import { checkRow, postRow } from '../lib/post.mjs'
import { whoami, splitThread } from '../lib/x.mjs'

const argv = process.argv.slice(2)
helpIf(argv, readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'))
const a = parseArgs(argv, { known: ['file', 'media', 'account', 'fire', 'dry-run', 'whoami'], booleans: ['fire', 'dry-run', 'whoami'] })

run(async () => {
  if (a.has('whoami')) { console.log('@' + await whoami(a.flag('account', ''))); return }
  const posts = a.flag('file') ? splitThread(readFileSync(userPath(a.flag('file')), 'utf8')) : a.positional
  if (!posts.length) throw new Error('Nothing to post. node bin/x-post.mjs "your post" [--fire]')
  const row = { id: 'one-off', platform: 'x', account: a.flag('account', ''), when: new Date().toISOString(), post: { posts, media: a.all('media').map((m) => userPath(m)) } }
  console.log(checkRow(row))
  posts.forEach((p, i) => console.log(`\n[${i + 1}/${posts.length}]\n${p}`))
  if (!a.has('fire')) { console.log('\nDry run: nothing posted. Add --fire to post.'); return }
  const r = await postRow(row)
  console.log(`\nPosted: ${r.url}`)
})
