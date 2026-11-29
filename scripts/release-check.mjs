#!/usr/bin/env node
// release-check.mjs - the whole-tree check. Run it before making the repo public, and before
// any batch publish:
//   node scripts/release-check.mjs            every tracked file AND the full git history
//   node scripts/release-check.mjs --tree     tracked files only
// It scans with the same rules as the commit gate (scripts/leak-lib.mjs + .githooks/denylist.local),
// and also checks every commit message and the author and committer emails. Exit 1 on any hit.
//
// History matters: making a repo public publishes every old commit too. A leak that was
// "fixed" in a later commit is still public in the one before it.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { loadDenylist, lineHits, redact, SKIP, ROOT, GENERIC } from './leak-lib.mjs'

const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 })
const TREE_ONLY = process.argv.includes('--tree')

let deny
try { deny = loadDenylist() } catch (e) { console.error(`release check: ${e.message}`); process.exit(2) }
const hits = []

// 1. every tracked text file
const files = git('ls-files', '-z').split('\0').filter(Boolean)
let scanned = 0
for (const f of files) {
  if (SKIP.some((re) => re.test(f))) continue
  const buf = readFileSync(path.join(ROOT, f))
  if (buf.includes(0)) continue // binary
  scanned++
  buf.toString('utf8').split(/\r?\n/).forEach((line, i) => {
    for (const why of lineHits(line, deny)) hits.push(`tree ${f}:${i + 1}: ${why}\n    ${redact(line.trim(), deny)}`)
  })
}
console.log(`release check: ${scanned} tracked text file(s) of ${files.length}, ${deny.count} private terms`)

// 2. full history: every added line in every commit, every message, every identity
if (!TREE_ONLY) {
  const commits = git('rev-list', '--all').split('\n').filter(Boolean)
  const emailRule = GENERIC.find((g) => g.name === 'email address')
  for (const c of commits) {
    const short = c.slice(0, 7)
    const ids = git('show', '-s', '--format=%an%n%ae%n%cn%n%ce', c).split('\n').filter(Boolean)
    for (const id of ids) {
      // A GitHub noreply address names the account that owns the repo, which is public anyway.
      if (!/@users\.noreply\.github\.com$/i.test(id) && deny.re.test(id)) hits.push(`history ${short} identity: private term from denylist.local`)
      if (id.includes('@') && !emailRule.allow(id)) hits.push(`history ${short} identity: email address (${redact(id)})`)
    }
    const msg = git('show', '-s', '--format=%B', c)
    msg.split('\n').forEach((line) => { for (const why of lineHits(line, deny)) hits.push(`history ${short} message: ${why}\n    ${redact(line.trim(), deny)}`) })
    const patch = git('show', '--format=', '--unified=0', '--no-color', '--no-ext-diff', c)
    let file = null
    for (const raw of patch.split('\n')) {
      if (raw.startsWith('+++ ')) { file = raw.replace(/^\+\+\+ (b\/)?/, ''); continue }
      if (!raw.startsWith('+') || !file || SKIP.some((re) => re.test(file))) continue
      for (const why of lineHits(raw.slice(1), deny)) hits.push(`history ${short} ${file}: ${why}\n    ${redact(raw.slice(1).trim())}`)
    }
  }
  console.log(`release check: ${commits.length} commit(s) in history`)
}

if (hits.length) {
  console.error(`\nRELEASE CHECK FAILED: ${hits.length} problem(s)\n`)
  console.error(hits.join('\n'))
  console.error('\nA hit in history stays public even if the current tree is clean. Fixing it means rewriting history (a person decides that).')
  process.exit(1)
}
console.log(TREE_ONLY ? '\nRELEASE CHECK PASSED: the tree is clean (history not scanned: run without --tree).' : '\nRELEASE CHECK PASSED: tree and history are clean.')
