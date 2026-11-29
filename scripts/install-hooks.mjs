#!/usr/bin/env node
// install-hooks.mjs - turn on the commit leak gate for this clone (works on Windows and macOS).
//   node scripts/install-hooks.mjs
import { execFileSync } from 'node:child_process'
import { existsSync, copyFileSync, chmodSync } from 'node:fs'
import path from 'node:path'
import { ROOT, DENYLIST } from './leak-lib.mjs'

execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { cwd: ROOT })
try { chmodSync(path.join(ROOT, '.githooks', 'pre-commit'), 0o755) } catch { /* Windows ignores modes */ }
console.log('core.hooksPath -> .githooks (the leak gate runs on every commit)')
if (!existsSync(DENYLIST)) {
  copyFileSync(path.join(ROOT, '.githooks', 'denylist.example'), DENYLIST)
  console.log('Created .githooks/denylist.local from the example. Edit it: replace the sample lines with your real private terms.')
}
