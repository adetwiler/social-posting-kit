// leak-lib.mjs - what counts as a leak, shared by the commit gate and the release check.
//
// Two kinds of rule:
//   1. Generic tells, committed here because they hide nothing: em/en dashes, token-shaped
//      strings, absolute home paths, email addresses.
//   2. YOUR private terms (names, ids, handles), one regex per line in .githooks/denylist.local.
//      That file is gitignored on purpose: a committed list of the things you are hiding would
//      itself be the leak. Copy .githooks/denylist.example to start one.
//
// Fail closed: with no denylist, or an empty one, both gates REFUSE. A leak check with no list
// would pass anything, which is worse than failing.
import { readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const DENYLIST = path.join(ROOT, '.githooks', 'denylist.local')

// Placeholders that are fine in docs and tests: C:\Users\you, /Users/someone, /home/<name>.
const HOME_OK = '(?:you|someone|your-?username|name|<[^>]*>)\\b'
const ALLOWED_EMAILS = new Set(['noreply@anthropic.com'])

export const GENERIC = [
  { name: 'em or en dash', re: /[\u2014\u2013]/ },
  // Case-sensitive on purpose: an API path like /2/users/me is not a home folder.
  { name: 'absolute home path', re: new RegExp(`(?:(?<![\\w/.])/Users/|(?<![\\w/.])/home/|[A-Za-z]:[\\\\/]+[Uu]sers[\\\\/]+)(?!${HOME_OK})[A-Za-z0-9._-]+`) },
  { name: 'email address', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/, allow: (m) => ALLOWED_EMAILS.has(m.toLowerCase()) || /@users\.noreply\.github\.com$/i.test(m) },
  { name: 'token-shaped string', re: /\b(?:sk-[A-Za-z0-9_-]{20,}|sk_l[i]ve_[A-Za-z0-9]{10,}|gh[pousr]_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}|EAA[A-Za-z0-9]{30,}|ya29\.[A-Za-z0-9_-]{20,}|1\/\/0[A-Za-z0-9_-]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,})/ },
  // Any long run of key characters that mixes letters and digits and is not plain hex (a git sha).
  { name: 'long secret-like string', re: /[A-Za-z0-9_+/=-]{40,}/, allow: (m) => /^[0-9a-f]+$/i.test(m) || !/[0-9]/.test(m) || !/[A-Za-z]/.test(m) || /^[-=_]+$/.test(m) },
]

/** The private terms, as one case-insensitive regex. Throws (refuse) when missing or empty. */
export function loadDenylist(file = DENYLIST) {
  if (!existsSync(file)) throw new Error(`REFUSED: ${path.relative(ROOT, file)} is missing. Copy .githooks/denylist.example to .githooks/denylist.local and fill in your private terms. A leak check with no denylist would pass anything.`)
  const terms = readFileSync(file, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
  if (!terms.length) throw new Error(`REFUSED: ${path.relative(ROOT, file)} has no terms in it.`)
  const bad = terms.filter((t) => { try { new RegExp(t); return false } catch { return true } })
  if (bad.length) throw new Error(`REFUSED: these denylist lines are not valid regular expressions: ${bad.join(' | ')}`)
  return { re: new RegExp(terms.map((t) => `(?:${t})`).join('|'), 'i'), count: terms.length }
}

/** Every problem on one line of text. Pure. Never echoes the matched denylist term itself. */
export function lineHits(line, deny) {
  const out = []
  if (deny && deny.re.test(line)) out.push('private term from denylist.local')
  for (const g of GENERIC) {
    const re = new RegExp(g.re.source, g.re.flags.includes('g') ? g.re.flags : g.re.flags + 'g')
    for (const m of line.matchAll(re)) { if (!g.allow || !g.allow(m[0])) { out.push(g.name); break } }
  }
  return out
}

/** Redact a line for printing: the reader needs the place, not the secret again. */
export function redact(line, deny) {
  let s = line.replace(/[A-Za-z0-9_+/=-]{24,}/g, (m) => m.slice(0, 4) + '...[redacted]')
  if (deny) s = s.replace(new RegExp(deny.re.source, 'gi'), '[private]')
  return s.length > 120 ? s.slice(0, 117) + '...' : s
}

// Files that are scanned. Binary files are skipped by the callers (git grep -I / diff --text off).
export const SKIP = [/^\.githooks\/denylist\.local$/]
