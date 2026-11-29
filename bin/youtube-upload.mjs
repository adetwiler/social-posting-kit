#!/usr/bin/env node
// Upload a video to YouTube. Dry run unless you add --fire.
//
//   node bin/youtube-upload.mjs <video.mp4> --title "..." [options]          (dry run: checks and prints)
//   node bin/youtube-upload.mjs <video.mp4> --title "..." [options] --fire   (uploads)
//
//   --desc "text" | --desc-file <file.txt>   the description (use a file for anything multi-line)
//   --privacy unlisted|private|public       default from config.json (unlisted)
//   --publish-at "2026-12-01 15:00"          schedule it. YouTube publishes it at that time by itself,
//                                            so your computer does not need to be on. Forces private
//                                            until then (that is how YouTube schedules).
//   --tags "a,b,c"   --category 22   --playlist "Name" (repeatable)
//   --thumbnail <png|jpg>   --captions <file.srt> [--caption-lang en]
//   --made-for-kids         --synthetic   (YouTube's altered or synthetic content label)
//   --account NAME          which channel (.env YOUTUBE_REFRESH_TOKEN_NAME); default is the main one
//
// Every upload is recorded in data/youtube-uploads.jsonl (which file became which video).
import { readFileSync } from 'node:fs'
import { parseArgs, helpIf, run } from '../lib/args.mjs'
import { userPath } from '../lib/paths.mjs'
import { parseWhen, fmt } from '../lib/time.mjs'
import { checkRow, postRow } from '../lib/post.mjs'
import { config } from '../lib/config.mjs'

const argv = process.argv.slice(2)
helpIf(argv, readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'))
const a = parseArgs(argv, {
  known: ['title', 'desc', 'desc-file', 'privacy', 'publish-at', 'tags', 'category', 'playlist', 'thumbnail', 'captions', 'caption-lang', 'made-for-kids', 'synthetic', 'account', 'fire', 'dry-run'],
  booleans: ['made-for-kids', 'synthetic', 'fire', 'dry-run'],
})

run(async () => {
  const file = a.positional[0]
  if (!file || !a.flag('title')) throw new Error('Usage: node bin/youtube-upload.mjs <video.mp4> --title "..." [--fire]. Add --help for every option.')
  const privacy = a.flag('privacy', config().youtube.defaultPrivacy)
  if (!['unlisted', 'private', 'public'].includes(privacy)) throw new Error('--privacy must be unlisted, private or public')
  const publishAt = a.flag('publish-at') ? parseWhen(a.flag('publish-at')).toISOString() : null
  if (publishAt && a.flag('privacy') && a.flag('privacy') !== 'private') throw new Error('--publish-at keeps the video private until that time (YouTube flips it public itself). Leave out --privacy.')
  const row = {
    id: 'one-off', platform: 'youtube', account: a.flag('account', ''), when: new Date().toISOString(),
    post: {
      file: userPath(file), title: a.flag('title'),
      description: a.flag('desc-file') ? readFileSync(userPath(a.flag('desc-file')), 'utf8').replace(/\r\n/g, '\n') : a.flag('desc', ''),
      privacy, publishAt, tags: (a.flag('tags') || '').split(',').map((t) => t.trim()).filter(Boolean), category: a.flag('category'),
      playlists: a.all('playlist'), thumbnail: a.flag('thumbnail'), captions: a.flag('captions'), captionLang: a.flag('caption-lang', 'en'),
      madeForKids: a.has('made-for-kids'), synthetic: a.has('synthetic'),
    },
  }
  console.log(`video     ${checkRow(row)}`)
  console.log(`channel   ${row.account || '(main)'}`)
  console.log(`privacy   ${publishAt ? `private, goes public ${fmt(publishAt)}` : privacy}`)
  console.log(`title     ${row.post.title}`)
  console.log(`desc      ${row.post.description.split('\n')[0] || '(empty)'}${row.post.description.includes('\n') ? ' ...' : ''}`)
  if (row.post.tags.length) console.log(`tags      ${row.post.tags.join(', ')}`)
  if (!a.has('fire')) { console.log('\nDry run: nothing uploaded. Add --fire to upload.'); return }
  const r = await postRow(row)
  console.log(`\nUploaded: ${r.url}\n  studio: https://studio.youtube.com/video/${r.id}/edit\n  ${r.note}`)
  console.log('\nYouTube is still processing it. Give it a few minutes before opening the link.')
})
