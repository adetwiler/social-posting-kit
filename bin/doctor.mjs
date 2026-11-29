#!/usr/bin/env node
// Is everything set up? Checks your Node version, ffmpeg, your .env, and (with --online) signs in
// to each platform you have keys for, using free read-only calls. Posts nothing.
//
//   node bin/doctor.mjs
//   node bin/doctor.mjs --online
//   node bin/doctor.mjs --online --account NAME
import { existsSync } from 'node:fs'
import { parseArgs, helpIf, run } from '../lib/args.mjs'
import { ENV_FILE, key } from '../lib/env.mjs'
import { CONFIG_FILE, config } from '../lib/config.mjs'
import { dataDir } from '../lib/paths.mjs'
import { haveTool, INSTALL_HINT } from '../lib/media.mjs'

const argv = process.argv.slice(2)
helpIf(argv, 'Usage: node bin/doctor.mjs [--online] [--account NAME]')
const a = parseArgs(argv, { known: ['online', 'account'], booleans: ['online'] })
const account = a.flag('account', '')
const ok = (m) => console.log(`  ok    ${m}`)
const no = (m) => console.log(`  --    ${m}`)
const bad = (m) => { console.log(`  FAIL  ${m}`); process.exitCode = 1 }

const PLATFORMS = {
  YouTube: { keys: ['YOUTUBE_CLIENT_ID', 'YOUTUBE_CLIENT_SECRET', 'YOUTUBE_REFRESH_TOKEN'], test: async () => { const y = await import('../lib/youtube.mjs'); const c = await y.youtube(account); return `${await y.channelName(c)}${c.canWrite ? '' : ' (READ-ONLY token: uploads will be refused)'}` } },
  X: { keys: ['X_CLIENT_ID', 'X_CLIENT_SECRET', 'X_REFRESH_TOKEN'], test: async () => '@' + await (await import('../lib/x.mjs')).whoami(account) },
  Facebook: { keys: ['FACEBOOK_APP_ID', 'FACEBOOK_APP_SECRET', 'FACEBOOK_PAGE_ID', 'FACEBOOK_PAGE_TOKEN'], test: async () => (await import('../lib/facebook.mjs')).whichPage(account) },
  Instagram: { keys: ['INSTAGRAM_USER_ID', 'FACEBOOK_PAGE_TOKEN'], test: async () => { const ig = await import('../lib/instagram.mjs'); const q = await ig.quota(account); return `@${await ig.whoami(account)} (${q.used}/${q.total} posts in the last 24h)` } },
  TikTok: { keys: ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET', 'TIKTOK_REFRESH_TOKEN'], test: async () => (await import('../lib/tiktok.mjs')).whoami(account) },
}

run(async () => {
  console.log('Computer')
  const major = Number(process.versions.node.split('.')[0])
  major >= 22 ? ok(`Node ${process.versions.node}`) : bad(`Node ${process.versions.node} is too old. Install Node 22 or newer (README step 1).`)
  ok(`${process.platform} ${process.arch}`)
  haveTool('ffmpeg') && haveTool('ffprobe') ? ok('ffmpeg and ffprobe found') : no(`ffmpeg not found (only needed for the 4K check and Instagram copies). ${INSTALL_HINT}`)
  console.log('\nFiles')
  existsSync(ENV_FILE) ? ok(`.env found (${ENV_FILE})`) : bad(`no .env yet. Copy .env.example to .env and fill it in (README step 4).`)
  existsSync(CONFIG_FILE) ? ok('config.json found') : no('no config.json (defaults are used; copy config.example.json to change them)')
  try { config(); ok(`time zone ${config().timeZone}`) } catch (e) { bad(e.message) }
  ok(`data folder ${dataDir()}`)
  console.log(`\nPlatforms${account ? ` (account ${account})` : ''}`)
  for (const [name, p] of Object.entries(PLATFORMS)) {
    const missing = p.keys.filter((k) => !key(k, account))
    if (missing.length === p.keys.length) { no(`${name}: not set up`); continue }
    if (missing.length) { bad(`${name}: missing ${missing.join(', ')}`); continue }
    if (!a.has('online')) { ok(`${name}: keys present (add --online to test them)`); continue }
    try { ok(`${name}: signed in as ${await p.test()}`) } catch (e) { bad(`${name}: ${e.message}`) }
  }
})
