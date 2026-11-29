#!/usr/bin/env node
// Change a video that is already on YouTube. Dry run unless you add --fire.
//
//   node bin/youtube-manage.mjs privacy   <videoId> --privacy public|unlisted|private [--fire]
//   node bin/youtube-manage.mjs schedule  <videoId> --at "2026-12-01 15:00" [--fire]
//   node bin/youtube-manage.mjs thumbnail <videoId> <image.png|jpg> [--fire]
//   node bin/youtube-manage.mjs edit      <videoId> [--title "..."] [--desc "..." | --desc-file f.txt] [--tags "a,b"] [--fire]
//   node bin/youtube-manage.mjs playlist  <videoId> --playlist "Name or id" [--playlist ...] [--fire]
//   node bin/youtube-manage.mjs playlists                        list your playlists
//   node bin/youtube-manage.mjs list [--days 30]                 every video: privacy, schedule, views
//   node bin/youtube-manage.mjs whoami                           which channel the token belongs to
//
// Add --account NAME for a second channel.
//
// Every change reads the video's current settings first and sends them all back with only your
// change, because YouTube's update call wipes any field you leave out.
import { readFileSync } from 'node:fs'
import { parseArgs, helpIf, run } from '../lib/args.mjs'
import { userPath } from '../lib/paths.mjs'
import { parseWhen, fmt } from '../lib/time.mjs'
import { checkYoutubeCopy } from '../lib/post.mjs'
import * as yt from '../lib/youtube.mjs'

const argv = process.argv.slice(2)
const HELP = readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n')
helpIf(argv, HELP)
const a = parseArgs(argv, { known: ['privacy', 'at', 'title', 'desc', 'desc-file', 'tags', 'playlist', 'account', 'days', 'fire', 'dry-run'], booleans: ['fire', 'dry-run'] })
const [cmd, videoId, extra] = a.positional
const FIRE = a.has('fire')
const done = (msg) => console.log(FIRE ? msg : '\nDry run: nothing changed. Add --fire to make the change.')

run(async () => {
  if (!cmd) { console.log(HELP); return }
  const client = await yt.youtube(a.flag('account', ''))
  if (cmd === 'whoami') { console.log(await yt.channelName(client)); return }
  if (cmd === 'playlists') { for (const p of await yt.listPlaylists(client)) console.log(`${p.id}  ${p.snippet.title}`); return }
  if (cmd === 'list') {
    const days = Number(a.flag('days', 3650))
    const since = Date.now() - days * 864e5
    const vids = (await yt.listChannelVideos(client)).filter((v) => new Date(v.publishAt || v.publishedAt).getTime() >= since)
    vids.sort((x, y) => String(x.publishAt || x.publishedAt).localeCompare(String(y.publishAt || y.publishedAt)))
    for (const v of vids) console.log(`${(v.publishAt ? 'scheduled ' + fmt(v.publishAt) : fmt(v.publishedAt)).padEnd(30)} ${v.privacy.padEnd(9)} ${String(v.views).padStart(7)} views  ${v.id}  ${v.title}`)
    const slots = vids.map((v) => v.publishAt).filter(Boolean)
    const dup = slots.filter((s, i) => slots.indexOf(s) !== i)
    console.log(dup.length ? `\nWARNING: two videos are scheduled for the same moment: ${dup.join(', ')}` : `\n${vids.length} video(s).`)
    return
  }
  if (!videoId) throw new Error(`Which video? node bin/youtube-manage.mjs ${cmd} <videoId> ...`)
  if (cmd === 'privacy' || cmd === 'schedule') {
    const at = cmd === 'schedule' ? yt.checkPublishAt(parseWhen(a.flag('at')).toISOString()) : null
    const privacy = at ? 'private' : a.flag('privacy')
    if (!['unlisted', 'private', 'public'].includes(privacy)) throw new Error('--privacy must be unlisted, private or public')
    const info = await client.api(`videos?part=snippet,status&id=${videoId}`)
    const item = info.items?.[0]
    if (!item) throw new Error(`Video ${videoId} is not on this channel.`)
    console.log(`"${item.snippet.title}": ${item.status.privacyStatus} -> ${at ? `private, public at ${fmt(at)}` : privacy}`)
    if (FIRE) { const r = await yt.setPrivacy(client, videoId, { privacy, at }); done(`Done: now ${r.after?.privacyStatus}${r.after?.publishAt ? `, publishes ${fmt(r.after.publishAt)}` : ''}`) } else done()
    return
  }
  if (cmd === 'thumbnail') {
    if (!extra) throw new Error('Which image? node bin/youtube-manage.mjs thumbnail <videoId> <image.png>')
    console.log(`thumbnail ${userPath(extra)} -> ${videoId}`)
    if (FIRE) { await yt.setThumbnail(client, videoId, userPath(extra)); done('Thumbnail set. It can take a few minutes to show everywhere.') } else done()
    return
  }
  if (cmd === 'edit') {
    const title = a.flag('title')
    const description = a.flag('desc-file') ? readFileSync(userPath(a.flag('desc-file')), 'utf8').replace(/\r\n/g, '\n').trimEnd() : a.flag('desc')
    const tags = a.flag('tags') != null ? a.flag('tags').split(',').map((t) => t.trim()).filter(Boolean) : null
    if (title == null && description == null && tags == null) throw new Error('Nothing to change. Give --title, --desc / --desc-file, or --tags.')
    const cur = (await client.api(`videos?part=snippet&id=${videoId}`)).items?.[0]?.snippet
    if (!cur) throw new Error(`Video ${videoId} is not on this channel.`)
    checkYoutubeCopy(title ?? cur.title, description ?? cur.description ?? '')
    if (title != null) console.log(`title:\n  ${cur.title}\n  -> ${title}`)
    if (description != null) console.log(`description:\n--- now ---\n${cur.description || '(empty)'}\n--- new ---\n${description}`)
    if (tags != null) console.log(`tags: ${(cur.tags || []).join(', ') || '(none)'} -> ${tags.join(', ') || '(none)'}`)
    if (FIRE) { await yt.updateSnippet(client, videoId, { title, description, tags }); done('Updated.') } else done()
    return
  }
  if (cmd === 'playlist') {
    const lists = await yt.listPlaylists(client)
    let bad = 0
    for (const name of a.all('playlist')) {
      const pl = yt.resolvePlaylist(lists, name)
      if (!pl) { console.log(`no single playlist matches "${name}" (see: node bin/youtube-manage.mjs playlists)`); bad++; continue }
      console.log(`${videoId} -> ${pl.snippet.title}`)
      if (FIRE) await yt.addToPlaylist(client, videoId, pl.id)
    }
    done('Added.')
    if (bad) process.exitCode = 1
    return
  }
  throw new Error(`Unknown command "${cmd}". Run with --help.`)
})
