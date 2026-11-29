#!/usr/bin/env node
// Sign in to X once per account and save the refresh token to .env.
//
//   node bin/x-auth.mjs                       -> X_REFRESH_TOKEN
//   node bin/x-auth.mjs --account BRAND       -> X_REFRESH_TOKEN_BRAND
//   node bin/x-auth.mjs --expect yourhandle   refuse to save if you approved as someone else
//
// Before this works (docs/x.md has the clicks):
//   X developer portal -> your app -> User authentication settings
//     App permissions: Read and write
//     Type of App:     Web App, Automated App or Bot
//     Callback URI:    http://127.0.0.1:8722/callback      (must match exactly)
//   Then put X_CLIENT_ID and X_CLIENT_SECRET (the OAuth 2.0 ones) in .env.
//
// Be signed in to X in your browser as the account you want BEFORE opening the link.
import crypto from 'node:crypto'
import { parseArgs, helpIf, run } from '../lib/args.mjs'
import { key, keyName, setKey } from '../lib/env.mjs'
import { runLoopback } from '../lib/oauth-server.mjs'
import { SCOPES, basicAuth } from '../lib/x.mjs'

const argv = process.argv.slice(2)
helpIf(argv, 'Usage: node bin/x-auth.mjs [--account NAME] [--expect handle]')
const a = parseArgs(argv, { known: ['account', 'expect'] })
const account = a.flag('account', '')
const expect = (a.flag('expect') || '').replace(/^@/, '').toLowerCase()
const PORT = 8722

run(async () => {
  const clientId = key('X_CLIENT_ID', null, { required: true, hint: 'Make an X app first (docs/x.md).' })
  const target = keyName('X_REFRESH_TOKEN', account)
  const verifier = crypto.randomBytes(48).toString('base64url')
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url')
  const state = crypto.randomBytes(16).toString('hex')
  console.log(`Signing in an X account. The token will be saved as ${target}.`)
  console.log('Make sure your browser is signed in to X as the RIGHT account first.')
  await runLoopback({
    port: PORT,
    authUrl: (redirect) => 'https://x.com/i/oauth2/authorize?' + new URLSearchParams({
      response_type: 'code', client_id: clientId, redirect_uri: redirect, scope: SCOPES.join(' '), state, code_challenge: challenge, code_challenge_method: 'S256',
    }),
    onCode: async (params, redirect) => {
      if (params.get('state') !== state) throw new Error('state did not match; run the command again')
      const res = await fetch('https://api.x.com/2/oauth2/token', {
        method: 'POST', headers: { Authorization: basicAuth(), 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'authorization_code', code: params.get('code'), redirect_uri: redirect, code_verifier: verifier }),
      })
      const tok = await res.json()
      if (!res.ok || !tok.refresh_token) throw new Error(`X did not return a token: ${JSON.stringify(tok).slice(0, 300)}`)
      const me = await fetch('https://api.x.com/2/users/me', { headers: { Authorization: `Bearer ${tok.access_token}` } }).then((r) => r.json()).catch(() => ({}))
      const handle = me?.data?.username || 'unknown'
      if (expect && handle.toLowerCase() !== expect) throw new Error(`You approved as @${handle}, but --expect said @${expect}. Nothing was saved. Switch accounts in the browser and run again.`)
      setKey(target, tok.refresh_token)
      console.log(`\nSigned in as @${handle}. Saved ${target}.`)
      return `Signed in as @${handle}.`
    },
  })
})
