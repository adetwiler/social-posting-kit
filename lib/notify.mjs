// notify.mjs - tell a person when a scheduled post goes out or fails.
//
// Always: a line in data/logs/posts.log.
// Optional: NOTIFY_WEBHOOK_URL in .env. A Discord channel webhook or a Slack incoming webhook
// both work (the message is sent as both `content` and `text`). Leave it empty to skip.
import { appendFileSync } from 'node:fs'
import { dataFile } from './paths.mjs'
import { key } from './env.mjs'

export function logLine(msg) {
  const line = `${new Date().toISOString()} ${msg}`
  console.log(line)
  try { appendFileSync(dataFile('logs', 'posts.log'), line + '\n') } catch { /* logging must never break a post */ }
}

export async function notify(msg) {
  logLine(msg)
  const url = key('NOTIFY_WEBHOOK_URL')
  if (!url) return
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content: msg.slice(0, 1900), text: msg }) })
    if (!r.ok) console.log(`(webhook answered ${r.status}; the post itself is unaffected)`)
  } catch (e) {
    console.log(`(webhook failed: ${e.message}; the post itself is unaffected)`)
  }
}
