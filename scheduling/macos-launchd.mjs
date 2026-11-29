#!/usr/bin/env node
// macos-launchd.mjs - run the scheduler every 5 minutes on a Mac, with launchd.
//
//   node scheduling/macos-launchd.mjs install [--minutes 5]
//   node scheduling/macos-launchd.mjs status
//   node scheduling/macos-launchd.mjs uninstall
//
// It writes ~/Library/LaunchAgents/com.social-posting-kit.scheduler.plist that runs THIS node
// (by its full path, so it works even when your shell's PATH is different) on bin/scheduler.mjs --fire.
// Output goes to data/logs/scheduler.log.
//
// If the log says "Operation not permitted": macOS blocks background jobs from reading Desktop,
// Documents and Downloads. Keep the kit somewhere else (for example ~/social-posting-kit), or give
// node Full Disk Access in System Settings, Privacy & Security.
import { writeFileSync, existsSync, unlinkSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import { ROOT } from '../lib/paths.mjs'
import { parseArgs } from '../lib/args.mjs'

if (process.platform !== 'darwin') { console.error('This is for macOS. On Windows use scheduling\\windows-task.ps1; on Linux see scheduling/README.md (cron).'); process.exit(1) }
const a = parseArgs(process.argv.slice(2), { known: ['minutes'] })
const cmd = a.positional[0] || 'status'
const LABEL = 'com.social-posting-kit.scheduler'
const PLIST = path.join(os.homedir(), 'Library', 'LaunchAgents', `${LABEL}.plist`)
const LOG = path.join(ROOT, 'data', 'logs', 'scheduler.log')
const uid = os.userInfo().uid
const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const launchctl = (...args) => { try { return execFileSync('launchctl', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) } catch (e) { return e.stdout || e.stderr || '' } }

if (cmd === 'install') {
  const minutes = Math.max(1, Number(a.flag('minutes', 5)))
  mkdirSync(path.dirname(LOG), { recursive: true })
  mkdirSync(path.dirname(PLIST), { recursive: true })
  writeFileSync(PLIST, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key><array>
    <string>${xml(process.execPath)}</string>
    <string>${xml(path.join(ROOT, 'bin', 'scheduler.mjs'))}</string>
    <string>--fire</string>
  </array>
  <key>WorkingDirectory</key><string>${xml(ROOT)}</string>
  <key>StartInterval</key><integer>${minutes * 60}</integer>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>${xml(LOG)}</string>
  <key>StandardErrorPath</key><string>${xml(LOG)}</string>
</dict></plist>
`)
  launchctl('bootout', `gui/${uid}/${LABEL}`)
  launchctl('bootstrap', `gui/${uid}`, PLIST)
  console.log(`Installed: every ${minutes} minutes.\n  plist ${PLIST}\n  node  ${process.execPath}\n  log   ${LOG}`)
} else if (cmd === 'uninstall') {
  launchctl('bootout', `gui/${uid}/${LABEL}`)
  if (existsSync(PLIST)) unlinkSync(PLIST)
  console.log('Removed. Nothing will post on a timer now.')
} else {
  const out = launchctl('print', `gui/${uid}/${LABEL}`)
  if (!existsSync(PLIST)) console.log('Not installed.')
  else console.log((out.match(/(state|last exit code|runs) = .*/g) || ['installed, not loaded']).join('\n') + `\nlog: ${LOG}`)
}
