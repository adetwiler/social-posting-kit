// node test/check-syntax.mjs - run `node --check` on every .mjs file in the kit.
import { readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { ROOT } from '../lib/paths.mjs'

const files = []
for (const dir of ['bin', 'lib', 'scheduling', 'scripts', 'test']) for (const f of readdirSync(path.join(ROOT, dir))) if (f.endsWith('.mjs')) files.push(path.join(ROOT, dir, f))
let bad = 0
for (const f of files) {
  const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' })
  if (r.status !== 0) { bad++; console.log(`FAIL ${path.relative(ROOT, f)}\n${r.stderr}`) }
}
console.log(`${files.length} file(s) checked, ${bad} failed.`)
process.exitCode = bad ? 1 : 0
