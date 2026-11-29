#!/usr/bin/env node
// The scheduler: sends every APPROVED queue row whose time has come. Dry run unless --fire.
//
//   node bin/scheduler.mjs                  dry run: shows what it would post right now
//   node bin/scheduler.mjs --fire           posts what is due, once, then exits (what a timer runs)
//   node bin/scheduler.mjs --fire --watch   keeps running, checks every 5 minutes (leave a window open)
//   node bin/scheduler.mjs --watch --every 2   check every 2 minutes
//
// Run it on a timer so you do not have to remember (scheduling/README.md):
//   Windows: powershell -ExecutionPolicy Bypass -File scheduling\windows-task.ps1
//   macOS:   node scheduling/macos-launchd.mjs install
//
// Safety:
//   - Only `approved` rows are sent. Drafts never are.
//   - One new post per platform and account per run, and scheduler.minGapMinutes between posts,
//     because bursts get flagged as spam.
//   - A row that fails is retried on the next runs, up to scheduler.maxAttempts, then marked failed.
//   - A row is marked posted the moment the platform answers, so it is never sent twice.
//     The one gap: if the computer dies between the platform posting and the file being saved,
//     check the platform before using `queue retry`.
//   - Two runs at once (a timer and a --watch) cannot overlap: the second one skips.
import { parseArgs, helpIf, run } from '../lib/args.mjs'
import { config } from '../lib/config.mjs'
import { readQueue, writeQueue, dueRows, withLock } from '../lib/queue.mjs'
import { postRow, checkRow } from '../lib/post.mjs'
import { notify, logLine } from '../lib/notify.mjs'
import { fmt } from '../lib/time.mjs'

const argv = process.argv.slice(2)
helpIf(argv, 'Usage: node bin/scheduler.mjs [--fire] [--watch] [--every MINUTES]')
const a = parseArgs(argv, { known: ['fire', 'watch', 'every', 'dry-run'], booleans: ['fire', 'watch', 'dry-run'] })
const FIRE = a.has('fire') && !a.has('dry-run')

async function once() {
  const cfg = config().scheduler
  return withLock(async () => {
    const q = readQueue()
    const plan = dueRows(q, { maxLateHours: cfg.maxLateHours, minGapMinutes: cfg.minGapMinutes })
    if (!plan.length) {
      const next = q.filter((r) => r.status === 'approved').sort((x, y) => new Date(x.when) - new Date(y.when))[0]
      console.log(`Nothing due. ${next ? `Next: ${next.id} (${next.platform}) at ${fmt(next.when)}.` : 'No approved posts waiting.'}`)
      const drafts = q.filter((r) => r.status === 'draft').length
      if (drafts) console.log(`${drafts} draft(s) are waiting for you to approve them (node bin/queue.mjs list).`)
      return
    }
    const save = () => writeQueue(q)
    for (const { row, action } of plan) {
      if (action === 'wait-gap') { console.log(`${row.id}: due, waiting for the gap between posts`); continue }
      if (action === 'miss') {
        if (FIRE) { row.status = 'missed'; row.missedAt = new Date().toISOString(); save(); await notify(`MISSED ${row.platform} ${row.id}: more than ${cfg.maxLateHours}h late, not posted. Restore it to try again.`) }
        else console.log(`${row.id}: would be marked missed (too late)`)
        continue
      }
      if (!FIRE) {
        try { console.log(`would post ${row.platform} ${row.id} (due ${fmt(row.when)}): ${checkRow(row)}`) }
        catch (e) { console.log(`${row.id} would FAIL its checks: ${e.message}`) }
        continue
      }
      logLine(`posting ${row.platform} ${row.id}`)
      try {
        const result = await postRow(row, { save, log: (m) => logLine(`  ${row.id}: ${m}`) })
        row.status = 'posted'
        row.postedAt = new Date().toISOString()
        row.result = result
        delete row.lastError
        save()
        await notify(`POSTED ${row.platform}${row.account ? ' ' + row.account : ''} ${row.id} ${result.url || result.id || ''}${result.note ? `\n${result.note}` : ''}`)
      } catch (e) {
        if (e.retryLater) { save(); logLine(`  ${row.id}: ${e.message}`); continue }
        row.attempts = (row.attempts || 0) + 1
        row.lastError = String(e.message).slice(0, 500)
        if (e.partial?.length) { row.status = 'failed'; row.result = { partialIds: e.partial } } // part of a thread went out: never resend blind
        else if (e.code === 'COPY_REFUSED' || e.code === 'MISSING_KEY' || row.attempts >= cfg.maxAttempts) row.status = 'failed'
        save()
        await notify(`${row.status === 'failed' ? 'FAILED' : 'will retry'} ${row.platform} ${row.id} (attempt ${row.attempts}): ${row.lastError}`)
      }
    }
    if (!FIRE) console.log('\nDry run: nothing posted. Add --fire to post.')
  })
}

run(async () => {
  if (!a.has('watch')) { await once(); return }
  const every = Math.max(1, Number(a.flag('every', 5)))
  console.log(`Watching the queue every ${every} minute(s)${FIRE ? '' : ' (dry run)'}. Leave this window open. Ctrl+C to stop.`)
  for (;;) {
    try { await once() } catch (e) { logLine(`scheduler error: ${e.message}`) }
    await new Promise((r) => setTimeout(r, every * 60e3))
  }
})
