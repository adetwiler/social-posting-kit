// env.mjs - reads your keys from the .env file in the repo root, and writes back the ones that
// change on their own (X and TikTok hand you a NEW refresh token when you use the old one; if the
// new one is not saved, the account stops working the next day).
//
// No extra packages. Works with Windows (CRLF) and macOS (LF) line endings, and keeps whichever
// one your file already uses when it writes a value back.
//
// Account names: most keys can have an account suffix, so one kit can post to several accounts.
//   key('YOUTUBE_REFRESH_TOKEN', 'BRAND')  reads YOUTUBE_REFRESH_TOKEN_BRAND,
//   and falls back to plain YOUTUBE_REFRESH_TOKEN when the suffixed one is not set.
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs'
import path from 'node:path'
import { ROOT } from './paths.mjs'

export const ENV_FILE = process.env.SOCIAL_KIT_ENV ? path.resolve(process.env.SOCIAL_KIT_ENV) : path.join(ROOT, '.env')

/** Parse .env text into an object. Handles CRLF, comments, `export`, and quoted values. */
export function parseEnv(text) {
  const out = {}
  for (const raw of String(text).replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const m = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/)
    if (!m) continue
    let v = m[2].trim()
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
    else v = v.replace(/\s+#.*$/, '') // inline comment on an unquoted value
    out[m[1]] = v
  }
  return out
}

let cache = null
function load() {
  if (cache) return cache
  cache = existsSync(ENV_FILE) ? parseEnv(readFileSync(ENV_FILE, 'utf8')) : {}
  return cache
}

/** Normalize an account label: "My Channel" -> "MY_CHANNEL". Empty means "the default account". */
export const accountSuffix = (account) => String(account ?? '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '')

/** The variable name for a key and an optional account. */
export const keyName = (base, account) => (accountSuffix(account) ? `${base}_${accountSuffix(account)}` : base)

/**
 * Read one key. Real environment variables win over the file, so a scheduler or CI can inject them.
 * With an account, the suffixed key is tried first, then the plain one.
 */
export function key(base, account, { required = false, hint = '' } = {}) {
  const env = load()
  const names = accountSuffix(account) ? [keyName(base, account), base] : [base]
  for (const n of names) {
    const v = process.env[n] ?? env[n]
    if (v != null && String(v).trim() !== '') return String(v).trim()
  }
  if (required) {
    const err = new Error(`Missing ${names[0]} in your .env file (${ENV_FILE}).${hint ? ' ' + hint : ''} See .env.example.`)
    err.code = 'MISSING_KEY'
    throw err
  }
  return null
}

/** Replace or add NAME=value in the text, keeping the file's line ending. Pure, for tests. */
export function setLine(text, name, value) {
  const eol = /\r\n/.test(text) ? '\r\n' : '\n'
  const lines = text === '' ? [] : text.split(/\r?\n/)
  const line = `${name}=${value}`
  const i = lines.findIndex((l) => l.replace(/^\s*export\s+/, '').match(new RegExp(`^\\s*${name}\\s*=`)))
  if (i >= 0) lines[i] = line
  else {
    while (lines.length && lines[lines.length - 1] === '') lines.pop()
    lines.push(line, '')
  }
  return lines.join(eol)
}

/**
 * Save NAME=value into .env. Written to a temp file and renamed, so a crash never leaves half a
 * file. On Windows the rename can be refused while an editor or antivirus holds the file open,
 * so it falls back to a direct write rather than losing a rotated token.
 */
export function setKey(name, value) {
  const before = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, 'utf8') : ''
  const after = setLine(before, name, value)
  const tmp = `${ENV_FILE}.tmp-${process.pid}`
  try {
    writeFileSync(tmp, after, { mode: 0o600 })
    renameSync(tmp, ENV_FILE)
  } catch {
    writeFileSync(ENV_FILE, after, { mode: 0o600 })
  }
  cache = null
  if (process.env[name] != null) process.env[name] = value
}

/** For tests: forget the cached file. */
export const resetEnvCache = () => { cache = null }
