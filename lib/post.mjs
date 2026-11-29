// post.mjs - one function per platform that takes a queue row and posts it, plus the checks
// that run before anything leaves. The scheduler and the one-off commands share these, so a
// post is checked the same way however it is sent.
import { existsSync, statSync } from 'node:fs'
import { basename } from 'node:path'
import { config } from './config.mjs'
import { assertCopy } from './lint.mjs'
import { rewriteLinks } from './links.mjs'
import { userPath } from './paths.mjs'
import { probeVideo } from './media.mjs'
import * as yt from './youtube.mjs'
import * as xapi from './x.mjs'
import * as fb from './facebook.mjs'
import * as ig from './instagram.mjs'
import * as tt from './tiktok.mjs'

const need = (f, what) => {
  if (!f) throw new Error(`no ${what} given`)
  const p = userPath(f)
  if (!existsSync(p)) throw new Error(`${what} not found: ${p}`)
  return p
}

/** Checks that need no network. Throws with a plain reason. Returns a short summary for printing. */
export function checkRow(row, cfg = config()) {
  const p = row.post || {}
  switch (row.platform) {
    case 'youtube': {
      const file = need(p.file, 'video file')
      checkYoutubeCopy(p.title, p.description || '', cfg)
      if (cfg.youtube.require4k) checkYoutube4k(file)
      if (p.thumbnail) need(p.thumbnail, 'thumbnail')
      if (p.captions) need(p.captions, 'captions file')
      return `${basename(file)} "${p.title}" (${mb(file)})`
    }
    case 'x': {
      const posts = p.posts.map((t) => rewriteLinks(t, 'x', cfg).text)
      xapi.checkThread(posts)
      posts.forEach((t, i) => assertCopy(t, `post ${i + 1}`, { platform: 'x', cfg }))
      for (const m of p.media || []) need(m, 'media file')
      return `${posts.length} post(s): "${posts[0].slice(0, 60)}${posts[0].length > 60 ? '...' : ''}"${p.media?.length ? ` + ${p.media.length} media` : ''}`
    }
    case 'facebook': {
      assertCopy(p.message || '', 'message', { platform: 'facebook', cfg })
      if (p.comment) assertCopy(p.comment, 'first comment', { platform: 'facebook', cfg })
      if (p.video) need(p.video, 'video')
      for (const ph of p.photos || []) if (!/^https?:\/\//.test(ph)) need(ph, 'photo')
      const kind = p.video ? `video ${basename(p.video)}` : p.photos?.length ? `${p.photos.length} photo(s)` : p.link ? 'link' : 'text'
      return `${kind}: "${String(p.message || '').slice(0, 60)}"`
    }
    case 'instagram': {
      assertCopy(p.caption || '', 'caption', { platform: 'instagram', cfg })
      const bad = ig.captionProblems(p.caption)
      if (bad.length) throw new Error(bad.join('; '))
      for (const f of p.files) if (!/^https?:\/\//.test(f)) need(f, 'file')
      if ((p.kind || 'reel') === 'reel') {
        const size = statSync(userPath(p.files[0])).size
        if (size > cfg.instagram.maxReelBytes) throw new Error(`${basename(p.files[0])} is ${(size / 1e6).toFixed(0)} MB, over Instagram's 300 MB. Make a smaller copy: node bin/instagram-encode.mjs <file>`)
      }
      return `${p.kind || 'reel'} ${p.files.map((f) => basename(f)).join(', ')}`
    }
    case 'tiktok': {
      const file = need(p.file, 'video')
      if (p.caption) assertCopy(p.caption, 'caption', { platform: 'tiktok', cfg })
      return `${basename(file)} to the TikTok inbox (${mb(file)})`
    }
    default: throw new Error(`unknown platform ${row.platform}`)
  }
}

const mb = (f) => `${(statSync(f).size / 1048576).toFixed(1)} MB`

export function checkYoutubeCopy(title, description, cfg = config()) {
  if (!title || !title.trim()) throw new Error('YouTube needs a title.')
  if (title.length > 100) throw new Error(`The title is ${title.length} characters; YouTube allows 100.`)
  if (description.length > 5000) throw new Error(`The description is ${description.length} characters; YouTube allows 5000.`)
  if (/[<>]/.test(title + description)) throw new Error('YouTube refuses < and > in titles and descriptions.')
  if (cfg.youtube.refuseTitleInDescription && description.split(/\r?\n/)[0].trim().toLowerCase() === title.trim().toLowerCase()) {
    throw new Error('The description starts with the title, so it would show twice. Remove the first line of the description.')
  }
  assertCopy(title, 'title', { platform: 'youtube', cfg })
  assertCopy(description, 'description', { platform: 'youtube', cfg })
}

export function checkYoutube4k(file) {
  const { width, height } = probeVideo(file)
  if (Math.min(width, height) < 2160) {
    throw new Error(`${width}x${height} is not 4K (youtube.require4k is on in config.json). Render a native 3840x2160 (or 2160x3840 vertical) master, or turn the rule off.`)
  }
}

/**
 * Post one row. `ctx.save()` persists the row (Instagram saves progress between steps).
 * Returns { id, url, note? }. Throws on failure.
 */
export async function postRow(row, ctx = {}) {
  const cfg = ctx.cfg || config()
  const log = ctx.log || console.log
  const save = ctx.save || (() => {})
  const p = row.post || {}
  const account = row.account || ''
  checkRow(row, cfg)
  switch (row.platform) {
    case 'youtube': {
      const client = await yt.youtube(account)
      client.requireWrite()
      const publishAt = p.publishAt ? yt.checkPublishAt(p.publishAt) : null
      const meta = yt.uploadMeta({ title: p.title, description: p.description || '', tags: p.tags || [], categoryId: p.category || cfg.youtube.defaultCategory, privacy: p.privacy || cfg.youtube.defaultPrivacy, publishAt, madeForKids: p.madeForKids })
      log(`uploading to "${await yt.channelName(client)}"...`)
      const out = await yt.uploadVideo(client, userPath(p.file), meta)
      yt.recordUpload({ account, videoId: out.id, file: userPath(p.file), title: p.title, description: p.description || '', publishAt, privacy: meta.status.privacyStatus })
      const notes = []
      if (p.synthetic) await yt.setSynthetic(client, out.id).then(() => notes.push('synthetic disclosure set'), (e) => notes.push(`synthetic disclosure FAILED: ${e.message}`))
      if (p.thumbnail) {
        await yt.waitForProcessing(client, out.id, { log })
        await yt.setThumbnail(client, out.id, userPath(p.thumbnail)).then(() => notes.push('thumbnail set'), (e) => notes.push(`thumbnail FAILED: ${e.message}`))
      }
      if (p.captions) await yt.uploadCaptions(client, out.id, userPath(p.captions), p.captionLang || 'en').then(() => notes.push('captions uploaded'), (e) => notes.push(`captions FAILED: ${e.message}`))
      if (p.playlists?.length) {
        const lists = await yt.listPlaylists(client)
        for (const name of p.playlists) {
          const pl = yt.resolvePlaylist(lists, name)
          if (!pl) { notes.push(`playlist "${name}" not found`); continue }
          await yt.addToPlaylist(client, out.id, pl.id).then(() => notes.push(`added to ${pl.snippet.title}`), (e) => notes.push(`playlist FAILED: ${e.message}`))
        }
      }
      return { id: out.id, url: `https://youtu.be/${out.id}`, note: [`privacy ${out.status?.privacyStatus}${publishAt ? `, goes public ${publishAt}` : ''}`, ...notes].join('; ') }
    }
    case 'x': {
      const posts = p.posts.map((t) => rewriteLinks(t, 'x', cfg).text)
      const r = await xapi.postThread(account, posts, { media: (p.media || []).map((m) => userPath(m)) })
      return { id: r.ids[0], url: r.url, ids: r.ids }
    }
    case 'facebook': {
      const message = rewriteLinks(p.message || '', 'facebook', cfg).text
      const comment = p.comment ? rewriteLinks(p.comment, 'facebook', cfg).text : undefined
      const photos = (p.photos || []).map((f) => (/^https?:\/\//.test(f) ? f : userPath(f)))
      try {
        const id = await fb.postToPage({ account, message, link: p.link, photo: photos.length ? photos : undefined, video: p.video ? userPath(p.video) : undefined, comment })
        return { id, url: `https://www.facebook.com/${id}` }
      } catch (e) {
        // The post landed and only the comment failed: record it as posted so it is never sent twice.
        if (e.postedId) return { id: e.postedId, url: `https://www.facebook.com/${e.postedId}`, note: e.message }
        throw e
      }
    }
    case 'instagram': {
      row.state ??= {}
      const files = p.files.map((f) => (/^https?:\/\//.test(f) ? f : userPath(f)))
      const caption = rewriteLinks(p.caption || '', 'instagram', cfg).text
      const r = await ig.advance({ kind: p.kind || 'reel', files, caption }, row.state, { account, save, log, maxReelBytes: cfg.instagram.maxReelBytes })
      if (r.status === 'waiting') { const e = new Error('Instagram is still processing; the next run will pick it up'); e.retryLater = true; throw e }
      return { id: row.state.mediaId, url: r.permalink || '' }
    }
    case 'tiktok': {
      const r = await tt.uploadToInbox(userPath(p.file), { account })
      return { id: r.publishId, url: '', note: `in the TikTok inbox. Open the TikTok app, paste the caption, tap Post.${p.caption ? `\nCaption:\n${p.caption}` : ''}` }
    }
    default: throw new Error(`unknown platform ${row.platform}`)
  }
}
