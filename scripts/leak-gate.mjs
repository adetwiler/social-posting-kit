#!/usr/bin/env node
// leak-gate.mjs - the per-commit gate. Scans ONLY the lines this commit adds, so an old line
// never blocks an unrelated commit. Run by .githooks/pre-commit; you can also run it by hand:
//   node scripts/leak-gate.mjs
// With --message <file> (the commit-msg hook) it checks the commit message instead.
// Exit 1 = refused (the commit does not happen). Install once: node scripts/install-hooks.mjs
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { readFileSync } from 'node:fs'
import { loadDenylist, lineHits, redact, SKIP, ROOT } from './leak-lib.mjs'

const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })

/** Parse `git diff -U0` into { file, line, text } for every added line. Pure. */
export function addedLines(diff) {
  const out = []
  let file = null, ln = 0
  for (const raw of diff.split('\n')) {
    if (raw.startsWith('+++ ')) { file = raw.replace(/^\+\+\+ (b\/)?/, ''); continue }
    if (raw.startsWith('@@ ')) { ln = Number((raw.match(/\+(\d+)/) || [])[1] || 0); continue }
    if (raw.startsWith('+') && file && file !== '/dev/null') { out.push({ file, line: ln, text: raw.slice(1).replace(/\r$/, '') }); ln++ }
  }
  return out
}

function main() {
  let deny
  try { deny = loadDenylist() } catch (e) { console.error(`leak gate: ${e.message}`); process.exit(1) }
  // commit-msg hook: the message is published with the commit, so it is checked too.
  const mi = process.argv.indexOf('--message')
  if (mi > 0) {
    const lines = readFileSync(process.argv[mi + 1], 'utf8').split(/\r?\n/).filter((l) => !l.startsWith('#'))
    const bad = []
    lines.forEach((l, i) => { for (const why of lineHits(l, deny)) bad.push(`message line ${i + 1}: ${why}\n    ${redact(l.trim(), deny)}`) })
    if (bad.length) { console.error(`\nleak gate REFUSED the commit message:\n\n${bad.join('\n')}\n`); process.exit(1) }
    return
  }
  // The first commit has no HEAD; diff against the empty tree so it is all additions.
  let base = []
  try { git('rev-parse', '--verify', '--quiet', 'HEAD') } catch { base = ['4b825dc642cb6eb9a060e54bf8d69288fbee4904'] } // git's empty tree
  const diff = git('diff', '--cached', ...base, '--unified=0', '--no-color', '--no-ext-diff', '--diff-filter=ACMR')
  const hits = []
  for (const a of addedLines(diff)) {
    if (SKIP.some((re) => re.test(a.file))) continue
    for (const why of lineHits(a.text, deny)) hits.push(`${a.file}:${a.line}: ${why}\n    ${redact(a.text.trim(), deny)}`)
  }
  if (hits.length) {
    console.error(`\nleak gate REFUSED this commit (${hits.length} problem(s)):\n`)
    console.error(hits.join('\n'))
    console.error('\nFix the lines above and stage again. (Bypassing with --no-verify ships the leak.)')
    process.exit(1)
  }
  console.log(`leak gate: ok (${addedLines(diff).length} added line(s) checked, ${deny.count} private terms)`)
}

// Run only as a command, not when the tests import addedLines.
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main()
