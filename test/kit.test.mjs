// Run with: npm test   (node --test, no packages needed)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { expandHome, userPath } from '../lib/paths.mjs'
import { parseEnv, setLine, keyName, accountSuffix } from '../lib/env.mjs'
import { parseArgs } from '../lib/args.mjs'
import { checkCopy } from '../lib/lint.mjs'
import { rewriteLinks } from '../lib/links.mjs'
import { DEFAULTS } from '../lib/config.mjs'
import { parseWhen } from '../lib/time.mjs'
import { dueRows, validateRow } from '../lib/queue.mjs'
import { xLength, checkThread, splitThread } from '../lib/x.mjs'
import { nextStep, chunks, captionProblems } from '../lib/instagram.mjs'
import { chunkPlan, chunkRanges } from '../lib/tiktok.mjs'
import { uploadMeta, isoSeconds } from '../lib/youtube.mjs'
import { fbScheduleProblem } from '../lib/facebook.mjs'
import { ics, vevent } from '../lib/ics.mjs'
import { lineHits } from '../scripts/leak-lib.mjs'
import { addedLines } from '../scripts/leak-gate.mjs'

const cfg = (over = {}) => ({ ...DEFAULTS, ...over, lint: { ...DEFAULTS.lint, ...(over.lint || {}) }, links: { ...DEFAULTS.links, ...(over.links || {}) } })

test('Windows paths: ~ and %USERPROFILE% expand with backslashes', () => {
  const home = 'C:\\Users\\someone'
  const w = { home, p: path.win32 }
  assert.equal(expandHome('~', w), home)
  assert.equal(expandHome('~\\Videos\\clip.mp4', w), 'C:\\Users\\someone\\Videos\\clip.mp4')
  assert.equal(expandHome('~/Videos/clip.mp4', w), 'C:\\Users\\someone\\Videos\\clip.mp4')
  assert.equal(expandHome('%USERPROFILE%\\Desktop\\a.png', w), 'C:\\Users\\someone\\Desktop\\a.png')
  assert.equal(expandHome('"C:\\Users\\someone\\My Videos\\a b.mp4"', w), 'C:\\Users\\someone\\My Videos\\a b.mp4')
  assert.equal(userPath('clip.mp4', { ...w, cwd: 'D:\\work' }), 'D:\\work\\clip.mp4')
  assert.equal(userPath('E:\\x\\y.mp4', { ...w, cwd: 'D:\\work' }), 'E:\\x\\y.mp4')
})

test('macOS paths still work', () => {
  const m = { home: '/Users/someone', p: path.posix }
  assert.equal(expandHome('~/Movies/a.mp4', m), '/Users/someone/Movies/a.mp4')
  assert.equal(userPath('a.mp4', { ...m, cwd: '/tmp/w' }), '/tmp/w/a.mp4')
})

test('.env: CRLF, quotes, comments, export', () => {
  const env = parseEnv('# c\r\nA=1\r\nexport B="two words"\r\nC=\'q\'\r\nD=x # note\r\n\r\nE=\r\n')
  assert.deepEqual(env, { A: '1', B: 'two words', C: 'q', D: 'x', E: '' })
})

test('.env write-back keeps CRLF and replaces in place', () => {
  const t = 'A=1\r\nX_REFRESH_TOKEN=old\r\nB=2\r\n'
  assert.equal(setLine(t, 'X_REFRESH_TOKEN', 'new'), 'A=1\r\nX_REFRESH_TOKEN=new\r\nB=2\r\n')
  assert.equal(setLine('A=1\n', 'Z', '9'), 'A=1\nZ=9\n')
  assert.equal(setLine('', 'Z', '9'), 'Z=9\n')
})

test('account names become key suffixes', () => {
  assert.equal(keyName('YOUTUBE_REFRESH_TOKEN', ''), 'YOUTUBE_REFRESH_TOKEN')
  assert.equal(keyName('YOUTUBE_REFRESH_TOKEN', 'my brand'), 'YOUTUBE_REFRESH_TOKEN_MY_BRAND')
  assert.equal(accountSuffix('-x-'), 'X')
})

test('args: a typo in a safety flag is refused, not ignored', () => {
  assert.throws(() => parseArgs(['--dryrun'], { known: ['dry-run'], exitOnError: false }), /Unknown option --dryrun/)
  const a = parseArgs(['f.mp4', '--title', 'Hi', '--fire', '--playlist', 'A', '--playlist', 'B'], { known: ['title', 'fire', 'playlist'], booleans: ['fire'] })
  assert.equal(a.flag('title'), 'Hi'); assert.ok(a.has('fire')); assert.deepEqual(a.all('playlist'), ['A', 'B']); assert.deepEqual(a.positional, ['f.mp4'])
})

test('copy check: dashes, banned words, emoji setting', () => {
  assert.equal(checkCopy('plain words, fine.', { cfg: cfg() }).problems.length, 0)
  assert.match(checkCopy('one \u2014 two', { cfg: cfg() }).problems[0], /dash/)
  assert.equal(checkCopy('one \u2014 two', { cfg: cfg({ lint: { banDashes: false } }) }).problems.length, 0)
  assert.match(checkCopy('hello Secret Name', { cfg: cfg({ lint: { bannedWords: ['secret name'] } }) }).problems[0], /banned/)
  assert.equal(checkCopy('hi 🎉', { cfg: cfg({ lint: { emoji: 'warn' } }) }).warnings.length, 1)
})

test('link rewrites apply per platform', () => {
  const c = cfg({ links: { rewrites: [{ match: 'https://site.test/shop', replace: 'https://site.test/go/shop', platforms: ['x'] }] } })
  assert.equal(rewriteLinks('buy at https://site.test/shop.', 'x', c).text, 'buy at https://site.test/go/shop.')
  assert.equal(rewriteLinks('buy at https://site.test/shop', 'facebook', c).changes.length, 0)
})

test('times: local wall clock in a named zone, across daylight saving', () => {
  assert.equal(parseWhen('2026-12-01 15:00', { tz: 'America/New_York' }).toISOString(), '2026-12-01T20:00:00.000Z')
  assert.equal(parseWhen('2026-07-01 15:00', { tz: 'America/New_York' }).toISOString(), '2026-07-01T19:00:00.000Z')
  assert.equal(parseWhen('2026-07-01T15:00:00Z').toISOString(), '2026-07-01T15:00:00.000Z')
  assert.throws(() => parseWhen('next tuesday'), /Not a time/)
})

test('queue: only approved and due rows, one per platform per run, spaced by the gap', () => {
  const now = Date.parse('2026-12-01T12:00:00Z')
  const rows = [
    { id: 'a', platform: 'x', status: 'approved', when: '2026-12-01T11:00:00Z' },
    { id: 'b', platform: 'x', status: 'approved', when: '2026-12-01T11:30:00Z' },
    { id: 'c', platform: 'facebook', status: 'draft', when: '2026-12-01T11:00:00Z' },
    { id: 'd', platform: 'facebook', status: 'approved', when: '2026-12-01T13:00:00Z' },
    { id: 'e', platform: 'instagram', status: 'approved', when: '2026-12-01T11:00:00Z' },
    { id: 'p', platform: 'instagram', status: 'posted', when: '2026-12-01T10:00:00Z', postedAt: '2026-12-01T11:55:00Z' },
  ]
  const plan = dueRows(rows, { now, minGapMinutes: 15 })
  assert.deepEqual(plan.map((p) => `${p.row.id}:${p.action}`), ['a:post', 'e:wait-gap', 'b:wait-gap'])
  const late = dueRows([{ id: 'z', platform: 'x', status: 'approved', when: '2026-11-30T00:00:00Z' }], { now, maxLateHours: 6 })
  assert.equal(late[0].action, 'miss')
})

test('queue rows are validated', () => {
  const base = { id: 'r1', status: 'draft', when: '2026-12-01T00:00:00Z' }
  assert.throws(() => validateRow({ ...base, platform: 'myspace', post: {} }), /unknown platform/)
  assert.throws(() => validateRow({ ...base, platform: 'x', post: { posts: [] } }), /X row/)
  assert.ok(validateRow({ ...base, platform: 'x', post: { posts: ['hi'] } }))
})

test('X: links count as 23, threads split on ---', () => {
  assert.equal(xLength('see https://example.com/a/very/long/path/that/goes/on'), 4 + 23)
  assert.throws(() => checkThread(['x'.repeat(281)]), /Too long/)
  assert.deepEqual(splitThread('one\r\n---\r\ntwo\n---\n\nthree\n'), ['one', 'two', 'three'])
})

test('Instagram: never upload twice, publish once FINISHED', () => {
  assert.equal(nextStep({}, null), 'create')
  assert.equal(nextStep({ containerId: 'c' }, 'IN_PROGRESS'), 'upload')
  assert.equal(nextStep({ containerId: 'c', uploadedAt: 't' }, 'IN_PROGRESS'), 'wait')
  assert.equal(nextStep({ containerId: 'c' }, 'FINISHED'), 'publish')
  assert.equal(nextStep({ containerId: 'c', uploadedAt: 't' }, 'PUBLISHED'), 'recover-published')
  assert.equal(nextStep({ mediaId: 'm' }, 'FINISHED'), 'done')
  assert.deepEqual(chunks(40e6), [[0, 16e6], [16e6, 32e6], [32e6, 40e6]])
  assert.equal(captionProblems('#a '.repeat(31)).length, 1)
})

test('TikTok: small files go as one whole chunk', () => {
  assert.deepEqual(chunkPlan(12 * 1048576), { chunkSize: 12 * 1048576, count: 1 })
  const big = 100 * 1048576
  const plan = chunkPlan(big)
  const r = chunkRanges(big, plan)
  assert.equal(r[r.length - 1][1], big - 1)
})

test('YouTube: a schedule forces private', () => {
  const m = uploadMeta({ title: 't', privacy: 'public', publishAt: '2030-01-01T00:00:00.000Z' })
  assert.equal(m.status.privacyStatus, 'private'); assert.equal(m.status.publishAt, '2030-01-01T00:00:00.000Z')
  assert.equal(isoSeconds('PT1M5S'), 65)
})

test('Facebook schedule window', () => {
  const now = Date.parse('2026-12-01T00:00:00Z')
  assert.match(fbScheduleProblem('2026-12-01T00:05:00Z', now), /20 minutes/)
  assert.equal(fbScheduleProblem('2026-12-02T00:00:00Z', now), null)
  assert.match(fbScheduleProblem('2027-02-01T00:00:00Z', now), /28 days/)
})

test('calendar file uses CRLF and folds long lines', () => {
  const out = ics([vevent({ uid: 'u@k', title: 'x'.repeat(200), start: '2026-12-01T15:00:00Z' })])
  assert.ok(out.includes('\r\n'))
  assert.ok(out.split('\r\n').every((l) => Buffer.byteLength(l) <= 75))
  assert.match(out, /DTSTART:20261201T150000Z/)
})

// Leak samples are assembled at runtime so this file passes the very gate it tests.
test('leak rules: real leaks caught, placeholders and API paths pass', () => {
  const deny = { re: /secretbrand/i }
  assert.deepEqual(lineHits('posted by SecretBrand', deny), ['private term from denylist.local'])
  assert.ok(lineHits('a \u2014 b', deny).includes('em or en dash'))
  assert.ok(lineHits('path /' + 'Users/jane/x', deny).includes('absolute home path'))
  assert.ok(lineHits('C:\\' + 'Users\\jane\\x', deny).includes('absolute home path'))
  assert.equal(lineHits("C:\\Users\\you\\clip.mp4 and /Users/someone and fetch('https://api.x.com/2/users/me')", deny).length, 0)
  assert.ok(lineHits('key=sk-' + 'a1'.repeat(15), deny).includes('token-shaped string'))
  assert.ok(lineHits('jane' + '@' + 'example.org', deny).includes('email address'))
  assert.equal(lineHits('Co-Authored-By: Claude <noreply@anthropic.com>', deny).length, 0)
  assert.equal(lineHits('commit 4b825dc642cb6eb9a060e54bf8d69288fbee4904', deny).length, 0)
})

test('commit gate reads only added lines, with their numbers', () => {
  const diff = '+++ b/a.txt\n@@ -0,0 +3,2 @@\n+one\n+two\n+++ b/b.txt\n@@ -1 +1 @@\n-old\n+new'
  assert.deepEqual(addedLines(diff), [{ file: 'a.txt', line: 3, text: 'one' }, { file: 'a.txt', line: 4, text: 'two' }, { file: 'b.txt', line: 1, text: 'new' }])
})
