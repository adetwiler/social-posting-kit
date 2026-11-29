#!/usr/bin/env node
// Read a post back FROM THE PLATFORM, to prove it is really there. An exit code of 0 only means
// the platform accepted the request; this asks the platform what it actually has.
//
//   node bin/verify.mjs <queue-id>                 a posted queue row (uses its saved id)
//   node bin/verify.mjs youtube <videoId>          or name the platform and id yourself
//   node bin/verify.mjs facebook <postId>
//   node bin/verify.mjs instagram <mediaId>
//   node bin/verify.mjs x <postId>
//   node bin/verify.mjs tiktok <publishId>
//   --account NAME   a second account
//
// Read only. Posts and changes nothing.
import { parseArgs, helpIf, run } from '../lib/args.mjs'
import { readQueue } from '../lib/queue.mjs'
import { fmt } from '../lib/time.mjs'

const argv = process.argv.slice(2)
helpIf(argv, 'Usage: node bin/verify.mjs <queue-id> | <youtube|facebook|instagram|x|tiktok> <id> [--account NAME]')
const a = parseArgs(argv, { known: ['account'] })

const READERS = {
  async youtube(id, account) {
    const yt = await import('../lib/youtube.mjs')
    const c = await yt.youtube(account)
    const v = (await c.api(`videos?part=snippet,status,processingDetails,contentDetails&id=${id}`)).items?.[0]
    if (!v) return { ok: false, lines: [`No video ${id} on this channel.`] }
    const s = v.status
    return { ok: s.uploadStatus !== 'rejected' && s.uploadStatus !== 'failed', lines: [
      `title       ${v.snippet.title}`,
      `privacy     ${s.privacyStatus}${s.publishAt ? `, goes public ${fmt(s.publishAt)}` : ''}`,
      `upload      ${s.uploadStatus}${s.rejectionReason ? ` (${s.rejectionReason})` : ''}, processing ${v.processingDetails?.processingStatus || '?'}`,
      `length      ${v.contentDetails.duration} ${v.contentDetails.definition}`,
      `link        https://youtu.be/${id}`] }
  },
  async facebook(id, account) {
    const { pageCreds, graphGet } = await import('../lib/facebook.mjs')
    const { token } = pageCreds(account)
    // A video id answers with video fields; a feed post id with post fields. Try the post shape first.
    const post = await graphGet(id, { fields: 'permalink_url,created_time,is_published,message', access_token: token }).catch(() => null)
    if (post) return { ok: post.is_published !== false, lines: [`published   ${post.is_published !== false}`, `created     ${fmt(post.created_time)}`, `link        ${post.permalink_url}`] }
    const vid = await graphGet(id, { fields: 'permalink_url,created_time,published,scheduled_publish_time,status', access_token: token })
    return { ok: true, lines: [
      `published   ${vid.published}${vid.scheduled_publish_time ? `, scheduled for ${fmt(vid.scheduled_publish_time * 1000)}` : ''}`,
      `processing  ${vid.status?.video_status || '?'}`,
      `link        https://www.facebook.com${vid.permalink_url || ''}`] }
  },
  async instagram(id, account) {
    const { igCreds } = await import('../lib/instagram.mjs')
    const { graphGet } = await import('../lib/facebook.mjs')
    const { token } = igCreds(account)
    const m = await graphGet(id, { fields: 'permalink,media_type,media_product_type,timestamp,caption', access_token: token })
    return { ok: !!m.permalink, lines: [`type        ${m.media_type} / ${m.media_product_type}`, `posted      ${fmt(m.timestamp)}`, `link        ${m.permalink}`] }
  },
  async x(id, account) {
    const { accessToken } = await import('../lib/x.mjs')
    const token = await accessToken(account)
    const j = await fetch(`https://api.x.com/2/tweets/${id}?tweet.fields=created_at,public_metrics`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json())
    if (!j.data) return { ok: false, lines: [`X says: ${JSON.stringify(j.errors || j).slice(0, 300)}`] }
    return { ok: true, lines: [`text        ${j.data.text.split('\n')[0].slice(0, 80)}`, `posted      ${fmt(j.data.created_at)}`, `link        https://x.com/i/status/${id}`] }
  },
  async tiktok(id, account) {
    const { accessToken } = await import('../lib/tiktok.mjs')
    const token = await accessToken(account)
    const j = await fetch('https://open.tiktokapis.com/v2/post/publish/status/fetch/', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify({ publish_id: id }) }).then((r) => r.json())
    const st = j.data?.status
    return { ok: st === 'SEND_TO_USER_INBOX' || st === 'PUBLISH_COMPLETE', lines: [`status      ${st || JSON.stringify(j.error || j).slice(0, 200)}`, 'SEND_TO_USER_INBOX means it is in the inbox; posting it in the app is still your step.'] }
  },
}

run(async () => {
  let [platform, id] = a.positional
  let account = a.flag('account', '')
  if (platform && !id) {
    const row = readQueue().find((r) => r.id === platform)
    if (!row) throw new Error(`No queue row "${platform}". Give a platform and id: node bin/verify.mjs youtube <videoId>`)
    if (row.status !== 'posted') throw new Error(`${row.id} is ${row.status}, not posted, so there is nothing to read back.`)
    ;({ platform } = row); id = row.result?.id; account = account || row.account || ''
    if (!id) throw new Error(`${row.id} has no saved platform id.`)
  }
  if (!READERS[platform]) throw new Error(`Platform must be one of: ${Object.keys(READERS).join(', ')}`)
  const r = await READERS[platform](id, account)
  for (const l of r.lines) console.log(l)
  console.log(r.ok ? '\nVerified on the platform.' : '\nNOT verified: see above.')
  if (!r.ok) process.exitCode = 1
})
