#!/usr/bin/env node
// Get a Facebook PAGE token (and the linked Instagram account id) and save them to .env.
//
// The easy way (no app settings to fiddle with), recommended:
//   1. Open developers.facebook.com/tools/explorer
//   2. Pick your app (top right), then "Get User Access Token"
//   3. Tick: pages_show_list, pages_manage_posts, pages_read_engagement, pages_manage_engagement,
//      pages_read_user_content, business_management, and for Instagram: instagram_basic, instagram_content_publish
//   4. Click Generate Access Token, approve, copy the token
//   5. Run:  node bin/facebook-auth.mjs --paste
//      and paste it when asked (it is not shown on screen).
//
// The script swaps that short-lived token for a long-lived one, then for the PAGE token (which
// does not expire), finds the Instagram account linked to the page, and saves:
//   FACEBOOK_PAGE_ID, FACEBOOK_PAGE_TOKEN, INSTAGRAM_USER_ID (with _ACCOUNT on the end if you pass --account)
//
// Options:
//   --page "Page name"   which page, if your Facebook account runs more than one
//   --account NAME       save under a name, for a second page
//   --check              no changes: show what the saved token can do
//
// Needs FACEBOOK_APP_ID and FACEBOOK_APP_SECRET in .env (docs/meta.md).
import { readFileSync } from 'node:fs'
import { parseArgs, helpIf, run } from '../lib/args.mjs'
import { key, keyName, setKey } from '../lib/env.mjs'
import { ask } from '../lib/prompt.mjs'
import { graphGet, GRAPH_VERSION } from '../lib/facebook.mjs'

const argv = process.argv.slice(2)
helpIf(argv, readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'))
const a = parseArgs(argv, { known: ['paste', 'page', 'account', 'check', 'token'], booleans: ['paste', 'check'] })
const account = a.flag('account', '')
const NEEDED = ['pages_show_list', 'pages_manage_posts']
const IG_NEEDED = ['instagram_basic', 'instagram_content_publish']

async function scopesOf(token, appId, appSecret) {
  const d = await graphGet('debug_token', { input_token: token, access_token: `${appId}|${appSecret}` })
  return { type: d.data?.type, valid: d.data?.is_valid, scopes: d.data?.scopes || [], expires: d.data?.expires_at }
}

run(async () => {
  const appId = key('FACEBOOK_APP_ID', null, { required: true, hint: 'Make a Meta app first (docs/meta.md).' })
  const appSecret = key('FACEBOOK_APP_SECRET', null, { required: true })

  if (a.has('check')) {
    const token = key('FACEBOOK_PAGE_TOKEN', account, { required: true })
    const s = await scopesOf(token, appId, appSecret)
    console.log(`type ${s.type}, valid ${s.valid}, expires ${s.expires === 0 ? 'never' : new Date(s.expires * 1000).toISOString()}`)
    console.log(`scopes: ${s.scopes.join(', ') || '(none)'}`)
    for (const n of [...NEEDED, ...IG_NEEDED]) if (!s.scopes.includes(n)) console.log(`missing: ${n}${IG_NEEDED.includes(n) ? ' (only needed for Instagram)' : ''}`)
    return
  }

  const userToken = a.flag('token') || (a.has('paste') ? await ask('Paste the USER token from the Graph API Explorer, then press Enter: ', { hidden: true }) : null)
  if (!userToken) throw new Error('Run with --paste (see --help for the four clicks that get you a token).')
  if (userToken.length < 40) throw new Error(`That is only ${userToken.length} characters, which is not a token.`)

  const who = await scopesOf(userToken, appId, appSecret)
  if (!who.valid) throw new Error('That token is not valid (expired or from another app). Generate a fresh one.')
  if (who.type !== 'USER') throw new Error(`That is a ${who.type} token. In the Explorer, choose "Get User Access Token" before generating.`)
  const missing = NEEDED.filter((n) => !who.scopes.includes(n))
  if (missing.length) throw new Error(`The token is missing ${missing.join(', ')}. Tick them in the Explorer and generate again.`)

  const noComment = ['pages_manage_engagement', 'pages_read_user_content'].filter((n) => !who.scopes.includes(n))
  if (noComment.length) console.log(`Note: without ${noComment.join(' and ')} posts work but the first comment (--comment) will fail.`)
  const long = await graphGet('oauth/access_token', { grant_type: 'fb_exchange_token', client_id: appId, client_secret: appSecret, fb_exchange_token: userToken })
  const pages = (await graphGet('me/accounts', { access_token: long.access_token, fields: 'id,name,access_token' })).data || []
  if (!pages.length) throw new Error('This Facebook account does not manage any pages (or the page was not ticked on the consent screen).')
  const want = a.flag('page')
  const page = want ? pages.find((p) => p.name.toLowerCase().includes(want.toLowerCase())) : pages.length === 1 ? pages[0] : null
  if (!page) {
    console.log('Pages this account manages:')
    for (const p of pages) console.log(`  ${p.name}`)
    throw new Error(want ? `No page matches "${want}".` : 'More than one page. Run again with --page "Page name".')
  }
  const ps = await scopesOf(page.access_token, appId, appSecret)
  setKey(keyName('FACEBOOK_PAGE_ID', account), page.id)
  setKey(keyName('FACEBOOK_PAGE_TOKEN', account), page.access_token)
  console.log(`\nSaved the page token for "${page.name}" (expires: ${ps.expires === 0 ? 'never' : new Date(ps.expires * 1000).toISOString()}).`)

  const igInfo = await graphGet(page.id, { fields: 'instagram_business_account{id,username}', access_token: page.access_token }).catch(() => ({}))
  const igAcct = igInfo.instagram_business_account
  if (igAcct?.id) {
    setKey(keyName('INSTAGRAM_USER_ID', account), igAcct.id)
    console.log(`Saved the linked Instagram account @${igAcct.username || igAcct.id}.`)
    const igMissing = IG_NEEDED.filter((n) => !who.scopes.includes(n))
    if (igMissing.length) console.log(`Note: to post to Instagram, tick ${igMissing.join(', ')} too and run this again.`)
  } else {
    console.log('No Instagram account is linked to this page. Link it in the Instagram app (Settings, Account Center) or in Meta Business Suite, then run this again.')
  }
  console.log(`(Graph API ${GRAPH_VERSION}. Test it: node bin/doctor.mjs --online)`)
})
