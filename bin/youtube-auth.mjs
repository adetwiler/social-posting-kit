#!/usr/bin/env node
// Sign in to YouTube once per channel and save the refresh token to .env.
//
//   node bin/youtube-auth.mjs                  your main channel -> YOUTUBE_REFRESH_TOKEN
//   node bin/youtube-auth.mjs --account BRAND  a second channel  -> YOUTUBE_REFRESH_TOKEN_BRAND
//   node bin/youtube-auth.mjs --read-only      only read access (no uploads)
//
// Before this works you need YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET in .env
// (docs/youtube.md walks through making them; it takes about ten minutes).
//
// If your channel is a "brand account", Google shows a channel picker after you pick your
// Google account. Pick the CHANNEL there, or the token will belong to the wrong one.
import { parseArgs, helpIf, run } from '../lib/args.mjs'
import { key, keyName, setKey } from '../lib/env.mjs'
import { runLoopback } from '../lib/oauth-server.mjs'
import { SCOPES_READ, SCOPES_WRITE, youtube, channelName } from '../lib/youtube.mjs'

const argv = process.argv.slice(2)
helpIf(argv, 'Usage: node bin/youtube-auth.mjs [--account NAME] [--read-only]')
const a = parseArgs(argv, { known: ['account', 'read-only'], booleans: ['read-only'] })
const account = a.flag('account', '')

run(async () => {
  const clientId = key('YOUTUBE_CLIENT_ID', null, { required: true, hint: 'Make an OAuth client first (docs/youtube.md).' })
  const clientSecret = key('YOUTUBE_CLIENT_SECRET', null, { required: true })
  const scopes = a.has('read-only') ? SCOPES_READ : [...SCOPES_READ, ...SCOPES_WRITE]
  const target = keyName('YOUTUBE_REFRESH_TOKEN', account)
  console.log(`Signing in a YouTube channel. The token will be saved as ${target}.`)
  await runLoopback({
    port: 0,
    authUrl: (redirect) => 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
      client_id: clientId, redirect_uri: redirect, response_type: 'code', scope: scopes.join(' '), access_type: 'offline', prompt: 'consent',
    }),
    onCode: async (params, redirect) => {
      const tok = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({
        code: params.get('code'), client_id: clientId, client_secret: clientSecret, redirect_uri: redirect, grant_type: 'authorization_code' }) }).then((r) => r.json())
      if (!tok.refresh_token) throw new Error(`Google did not return a refresh token: ${JSON.stringify(tok)}. Remove the app at myaccount.google.com/permissions and run this again.`)
      setKey(target, tok.refresh_token)
      return `Saved ${target}.`
    },
  })
  const name = await channelName(await youtube(account))
  console.log(`\nDone. Signed in as the channel "${name}". Token saved as ${target}.`)
})
