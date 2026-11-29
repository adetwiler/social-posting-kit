// config.mjs - the non-secret settings: your accounts, your rules, your time zone.
// Secrets go in .env. Everything here is safe to read aloud.
//
// config.json is optional. Anything you leave out uses the default below.
import { readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { ROOT } from './paths.mjs'

export const CONFIG_FILE = process.env.SOCIAL_KIT_CONFIG ? path.resolve(process.env.SOCIAL_KIT_CONFIG) : path.join(ROOT, 'config.json')

export const DEFAULTS = {
  // IANA time zone used when a time has no offset, and for printing times.
  // Examples: "America/New_York", "America/Chicago", "Europe/London".
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  youtube: {
    // Refuse to upload anything smaller than 4K (short side under 2160 px). Off by default.
    require4k: false,
    defaultPrivacy: 'unlisted',
    defaultCategory: '22', // 22 People & Blogs. 20 is Gaming, 27 Education, 24 Entertainment.
    // Refuse a description whose first line repeats the title (it then shows twice everywhere).
    refuseTitleInDescription: true,
  },
  lint: {
    // Refuse public copy that contains an em dash or en dash.
    banDashes: true,
    // Words or phrases that must never appear in public copy (a private name, an old brand).
    // Case-insensitive. Keep this list in config.json, which is gitignored.
    bannedWords: [],
    // Warn on emoji. Set to "refuse" to block, "off" to skip.
    emoji: 'off',
  },
  links: {
    // Optional link rewrites, applied before a post goes out. Use this if you have tracked short
    // links (for example yoursite.com/yt) and want raw links replaced automatically.
    // Each rule: { "match": "https://yoursite.com/shop", "replace": "https://yoursite.com/go/shop", "platforms": ["x","facebook"] }
    rewrites: [],
  },
  scheduler: {
    // Wait at least this many minutes between two posts to the same platform and account.
    // Facebook and Instagram flag bursts as spam.
    minGapMinutes: 15,
    // Give up on a row after this many failed tries.
    maxAttempts: 3,
    // A row more than this many hours late is marked "missed" instead of posting late. 0 = always post.
    maxLateHours: 0,
  },
  instagram: {
    // Instagram's own limit is 300 MB per Reel.
    maxReelBytes: 300e6,
  },
}

function merge(a, b) {
  if (Array.isArray(a) || Array.isArray(b) || typeof a !== 'object' || typeof b !== 'object' || !a || !b) return b ?? a
  const out = { ...a }
  for (const k of Object.keys(b)) out[k] = merge(a[k], b[k])
  return out
}

let cached = null
export function config() {
  if (cached) return cached
  let user = {}
  if (existsSync(CONFIG_FILE)) {
    try { user = JSON.parse(readFileSync(CONFIG_FILE, 'utf8').replace(/^\uFEFF/, '')) }
    catch (e) { throw new Error(`config.json is not valid JSON: ${e.message}`) }
  }
  cached = merge(DEFAULTS, user)
  return cached
}
