// links.mjs - optional link rewrites from config.json (links.rewrites).
//
// Why: if you have a tracked short link (yoursite.com/yt that logs the click and then redirects),
// a raw link posted by mistake records nothing, and you can never get that click back. A rule
// here turns the raw link into the tracked one, or (in the copy check) refuses the post until
// you use it. With no rules, nothing changes.
import { config } from './config.mjs'

const URL_RE = /https?:\/\/[^\s<>"')]+/g

/** Apply the rewrite rules for one platform. Returns the new text and what changed. */
export function rewriteLinks(text, platform = '', cfg = config()) {
  const rules = (cfg.links?.rewrites || []).filter((r) => r && r.match && r.replace && (!r.platforms || !platform || r.platforms.includes(platform)))
  const changes = []
  const out = String(text ?? '').replace(URL_RE, (url) => {
    const clean = url.replace(/[.,;:!?]+$/, '')
    const tail = url.slice(clean.length)
    const rule = rules.find((r) => clean === r.match || clean === r.match.replace(/\/$/, '') || clean.replace(/\/$/, '') === r.match.replace(/\/$/, ''))
    if (!rule) return url
    changes.push({ from: clean, to: rule.replace })
    return rule.replace + tail
  })
  return { text: out, changes }
}
