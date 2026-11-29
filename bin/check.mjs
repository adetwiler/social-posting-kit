#!/usr/bin/env node
// Check copy before it goes anywhere: the same checks every post runs, on any text files.
//
//   node bin/check.mjs caption.txt description.txt
//   node bin/check.mjs drafts\                  every .txt and .md file in a folder
//   node bin/check.mjs caption.txt --links      also check every link answers (needs internet)
//
// Checks: em and en dashes, your banned words (config.json lint.bannedWords), emoji (if turned on),
// links that have a rewrite rule, and (with --links) links that do not load.
// Exit code 1 if anything is refused, so you can use it in other scripts.
import { readFileSync, statSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { parseArgs, helpIf, run } from '../lib/args.mjs'
import { userPath } from '../lib/paths.mjs'
import { checkCopy } from '../lib/lint.mjs'

const argv = process.argv.slice(2)
helpIf(argv, 'Usage: node bin/check.mjs <file or folder> [...] [--links]')
const a = parseArgs(argv, { known: ['links'], booleans: ['links'] })

function files(target) {
  const p = userPath(target)
  if (statSync(p).isDirectory()) return readdirSync(p).filter((f) => /\.(txt|md|json)$/i.test(f)).map((f) => path.join(p, f))
  return [p]
}

run(async () => {
  if (!a.positional.length) throw new Error('Which files? node bin/check.mjs <file or folder>')
  const list = a.positional.flatMap(files)
  let bad = 0
  for (const f of list) {
    const text = readFileSync(f, 'utf8')
    const { problems, warnings } = checkCopy(text)
    if (a.has('links')) {
      for (const url of new Set(text.match(/https?:\/\/[^\s<>"')]+/g) || [])) {
        const clean = url.replace(/[.,;:!?]+$/, '')
        const r = await fetch(clean, { method: 'GET', redirect: 'follow', headers: { 'user-agent': 'Mozilla/5.0 (link check)' } }).catch((e) => ({ ok: false, status: e.message }))
        if (!r.ok) problems.push(`link does not load (${r.status}): ${clean}`)
      }
    }
    for (const w of warnings) console.log(`warn  ${path.basename(f)}: ${w}`)
    for (const p of problems) console.log(`FAIL  ${path.basename(f)}: ${p}`)
    if (!problems.length) console.log(`ok    ${path.basename(f)}`)
    bad += problems.length
  }
  console.log(`\n${list.length} file(s) checked, ${bad} problem(s).`)
  if (bad) process.exitCode = 1
})
