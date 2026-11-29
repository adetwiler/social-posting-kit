#!/usr/bin/env node
// Sign in to TikTok once and save the refresh token to .env.
//
//   node bin/tiktok-auth.mjs [--account NAME]
//
// TikTok only sends you back to a web address you registered on your app (an https one, like
// your own website). So this works by copy and paste:
//   1. It prints a link. Open it, sign in as your TikTok account, approve.
//   2. TikTok sends your browser to your website with ?code=... on the end.
//      The page itself does not matter. Copy the WHOLE address from the address bar.
//   3. Paste it here. The code is good for a few minutes, so do it straight away.
//
// Needs in .env: TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET, TIKTOK_REDIRECT_URI (exactly as
// registered on the app, for example https://yoursite.com/). docs/tiktok.md has the clicks.
import crypto from 'node:crypto'
import { parseArgs, helpIf, run } from '../lib/args.mjs'
import { key, keyName, setKey } from '../lib/env.mjs'
import { ask } from '../lib/prompt.mjs'
import { SCOPES, exchangeCode, whoami } from '../lib/tiktok.mjs'

const argv = process.argv.slice(2)
helpIf(argv, 'Usage: node bin/tiktok-auth.mjs [--account NAME]')
const a = parseArgs(argv, { known: ['account'] })
const account = a.flag('account', '')

run(async () => {
  const clientKey = key('TIKTOK_CLIENT_KEY', null, { required: true, hint: 'Make a TikTok app first (docs/tiktok.md).' })
  key('TIKTOK_CLIENT_SECRET', null, { required: true })
  const redirect = key('TIKTOK_REDIRECT_URI', null, { required: true, hint: 'Set it to the redirect URI registered on your TikTok app.' })
  const state = crypto.randomBytes(12).toString('hex')
  const url = 'https://www.tiktok.com/v2/auth/authorize/?' + new URLSearchParams({ client_key: clientKey, scope: SCOPES.join(','), response_type: 'code', redirect_uri: redirect, state })
  console.log('\n1. Open this link, sign in to TikTok, and approve:\n')
  console.log(url)
  const pasted = await ask('\n2. Paste the whole address your browser landed on (or just the code), then press Enter:\n> ')
  let code = pasted
  if (/^https?:\/\//.test(pasted)) {
    const u = new URL(pasted)
    if (u.searchParams.get('state') && u.searchParams.get('state') !== state) throw new Error('That address is from an older sign-in attempt. Open the new link above and try again.')
    if (u.searchParams.get('error')) throw new Error(`TikTok said: ${u.searchParams.get('error')} ${u.searchParams.get('error_description') || ''}`)
    code = u.searchParams.get('code')
  }
  if (!code) throw new Error('No code found in what you pasted.')
  const tok = await exchangeCode(decodeURIComponent(code), redirect)
  const target = keyName('TIKTOK_REFRESH_TOKEN', account)
  setKey(target, tok.refresh_token)
  console.log(`\nSaved ${target} (good for about a year; it renews itself when used). Scopes: ${tok.scope}`)
  console.log(`Signed in as: ${await whoami(account)}`)
})
