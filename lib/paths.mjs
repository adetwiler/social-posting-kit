// paths.mjs - every path in the kit goes through here, so the same code works on Windows and macOS.
//
// Rules:
//   - The repo root is found from this file's own location, never from the current folder,
//     so a command works no matter where you run it from.
//   - Your data (queues, logs, upload history) lives in <repo>/data unless SOCIAL_KIT_DATA says
//     otherwise. It is gitignored.
//   - A path you type may start with "~" (macOS style) or "%USERPROFILE%" (Windows style).
//     Both are expanded to your home folder.
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import os from 'node:os'
import { mkdirSync } from 'node:fs'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/**
 * Expand "~", "~/x", "~\\x" and "%USERPROFILE%\\x" to the home folder. Everything else is left alone.
 * `p` is the path module to use (path.win32 or path.posix), so tests can check Windows behavior on a Mac.
 */
export function expandHome(input, { home = os.homedir(), p = path } = {}) {
  if (input == null) return input
  let s = String(input).trim()
  // strip quotes people paste from Explorer's "Copy as path"
  if (/^".*"$/.test(s) || /^'.*'$/.test(s)) s = s.slice(1, -1)
  if (s === '~') return home
  if (/^~[\\/]/.test(s)) return p.join(home, s.slice(2))
  if (/^%USERPROFILE%/i.test(s)) return p.join(home, s.replace(/^%USERPROFILE%[\\/]?/i, ''))
  return s
}

/** A user-supplied path made absolute (relative paths are relative to where you ran the command). */
export function userPath(input, opts = {}) {
  const p = opts.p ?? path
  const s = expandHome(input, opts)
  if (s == null || s === '') return s
  return p.resolve(opts.cwd ?? process.cwd(), s)
}

export function dataDir() {
  const d = process.env.SOCIAL_KIT_DATA ? userPath(process.env.SOCIAL_KIT_DATA) : path.join(ROOT, 'data')
  mkdirSync(d, { recursive: true })
  return d
}

export const dataFile = (...parts) => {
  const f = path.join(dataDir(), ...parts)
  mkdirSync(path.dirname(f), { recursive: true })
  return f
}
