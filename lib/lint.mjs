// lint.mjs - the copy check every post goes through before it leaves.
//
// It is a short list on purpose: things a machine can catch for sure. It cannot tell you whether
// a post is good, true or kind. Read your post before you approve it.
import { config } from './config.mjs'
import { rewriteLinks } from './links.mjs'

const DASHES = /[\u2014\u2013]/ // em dash, en dash
const EMOJI = /\p{Extended_Pictographic}/u

/**
 * Everything wrong with a piece of public copy, as plain sentences, split into
 * `problems` (refuse) and `warnings` (print, still allowed).
 */
export function checkCopy(text, { platform = '', cfg = config() } = {}) {
  const t = String(text ?? '')
  const problems = []
  const warnings = []
  if (cfg.lint.banDashes && DASHES.test(t)) problems.push('contains an em dash or en dash (turn off with lint.banDashes in config.json)')
  for (const w of cfg.lint.bannedWords || []) {
    if (w && t.toLowerCase().includes(String(w).toLowerCase())) problems.push(`contains a banned word or phrase: "${w}"`)
  }
  if (cfg.lint.emoji !== 'off' && EMOJI.test(t)) (cfg.lint.emoji === 'refuse' ? problems : warnings).push('contains emoji')
  const { changes } = rewriteLinks(t, platform, cfg)
  for (const c of changes) problems.push(`link ${c.from} has a rewrite rule (${c.to}); use that link instead`)
  return { problems, warnings }
}

/** Throw if the copy has a problem. `what` names the field in the message ("title", "caption"). */
export function assertCopy(text, what, opts = {}) {
  const { problems, warnings } = checkCopy(text, opts)
  for (const w of warnings) console.log(`warning: the ${what} ${w}`)
  if (problems.length) {
    const err = new Error(`The ${what} was refused:\n  - ${problems.join('\n  - ')}`)
    err.code = 'COPY_REFUSED'
    throw err
  }
}
