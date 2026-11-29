# AGENTS.md

Command-line posting to YouTube, Facebook Pages, Instagram, X and TikTok, plus one queue and a
scheduler. Plain Node 22+, no dependencies, Windows and macOS. Human docs: [README.md](README.md).

## Hard rules
- Every posting command is a DRY RUN. Add `--fire` only after the human approved the EXACT post
  (text, file, time, account). Show them the dry-run output first. Queue rows start `draft`;
  only the human approves (`node bin/queue.mjs approve <id>`).
- Never commit, print, paste or log `.env`, tokens or `config.json`. Never hand-test a refresh
  token with curl: X and TikTok rotate them and a stray refresh locks the account.
- After posting, verify on the platform: `node bin/verify.mjs <queue-id>` (or `<platform> <id>`).
  An exit code of 0 is not proof.
- Shorts and Reels: native vertical video (YouTube 2160x3840 or 1080x1920; Instagram the
  `-ig1080.mp4` copy). Never post a YouTube link where the video can be uploaded natively.
- Links go in the first comment (Facebook `--comment`) or the reply (X second post), not the body.
- No em or en dashes in copy (the kit refuses them). Do not turn rules off in `config.json` without asking.
- Steps marked human in [docs/MANUAL-STEPS.md](docs/MANUAL-STEPS.md) need the human. Stop and ask.

## Setup, in order
1. Node 22+: `node --version`. Windows: `winget install --id OpenJS.NodeJS.LTS -e` (new terminal after). Mac: `brew install node`.
2. `npm install` (installs nothing; confirms Node), then `npm test`.
3. ffmpeg (Instagram copies, 4K check): Windows `winget install --id Gyan.FFmpeg -e`; Mac `brew install ffmpeg`.
4. `copy .env.example .env` (Mac: `cp`). Optional: `config.example.json` -> `config.json` and set `timeZone`.
5. Per platform, human does the console steps, then run the helper:
   YouTube [docs/youtube.md](docs/youtube.md) `node bin/youtube-auth.mjs` ·
   Facebook+Instagram [docs/meta.md](docs/meta.md) `node bin/facebook-auth.mjs --paste` ·
   X [docs/x.md](docs/x.md) `node bin/x-auth.mjs --expect <handle>` ·
   TikTok [docs/tiktok.md](docs/tiktok.md) `node bin/tiktok-auth.mjs`
6. Confirm: `node bin/doctor.mjs --online`, then one dry run per platform from the map below.

## Task -> command (all dry until `--fire`; `--help` on any for options)
| Task | Command |
|---|---|
| Upload + schedule a Short (YouTube holds it) | `node bin/youtube-upload.mjs short.mp4 --title "..." --desc-file d.txt --publish-at "2026-12-01 15:00"` |
| Make the Instagram copy | `node bin/instagram-encode.mjs short.mp4` (writes `short-ig1080.mp4`) |
| Queue FB + IG copies of scheduled Shorts | `node bin/mirror-plan.mjs` then `--add`, then human approves |
| FB video that Facebook publishes later | `node bin/facebook-post.mjs --video v.mp4 --message "..." --schedule "2026-12-01 15:00"` |
| FB / IG / X / TikTok later | `node bin/queue.mjs add <platform> --when "..." ...` (see `--help`) |
| X post or thread now | `node bin/x-post.mjs "post" "reply with link"` |
| TikTok (inbox draft; human posts it in the app) | `node bin/tiktok-send.mjs clip.mp4 --caption "..."` |
| What is queued / posted | `node bin/queue.mjs list [--all]` |
| Verify / read back | `node bin/verify.mjs <queue-id>` · `node bin/youtube-manage.mjs list` |
| Fix a live YouTube video | `node bin/youtube-manage.mjs privacy/schedule/thumbnail/edit/playlist <id> ...` |
| Copy check | `node bin/check.mjs file.txt` |
| Scheduler once / watch | `node bin/scheduler.mjs --fire` · `node bin/scheduler.mjs --fire --watch` |
| Scheduler on / off (Windows) | `powershell -ExecutionPolicy Bypass -File scheduling\windows-task.ps1 [-Status] [-Uninstall]` |
| Scheduler on / off (Mac) | `node scheduling/macos-launchd.mjs install, status or uninstall` |

## Where things live
- Keys: `.env` (see `.env.example`). Rules and time zone: `config.json` ([docs/config.md](docs/config.md)).
- Queue `data/queue.json` (rows are never deleted; `drop`/`restore`), shape in [docs/queue.md](docs/queue.md).
- Leak gate: run `node scripts/install-hooks.mjs` once per clone; `npm run release-check` before any publish.
- Logs `data/logs/posts.log` and `data/logs/scheduler.log`. Upload history `data/youtube-uploads.jsonl`.
- Another account: add keys with a `_NAME` suffix (`YOUTUBE_REFRESH_TOKEN_NAME`), run the auth helper with
  `--account NAME`, pass `--account NAME` everywhere. New platform: a module in `lib/`, a case in
  `lib/post.mjs` (`checkRow` + `postRow`), `lib/queue.mjs` `PLATFORMS`, a reader in `bin/verify.mjs`, tests.

## Common failures
- `Missing X in your .env`: key empty or file saved as `.env.txt`. `invalid_grant` (YouTube): Google app
  still in Testing (7-day tokens); publish it, re-run `youtube-auth`. X 401 on refresh: token used elsewhere; re-run `x-auth`.
- YouTube quota exceeded: 10,000 units/day, resets midnight Pacific. Uploads locked private: API audit (docs/youtube.md).
- `mirror-plan` says "still processing": YouTube has no length yet; re-run in minutes. Instagram still processing: re-run
  the same command or let the scheduler continue; it resumes, never reposts.
- Windows: quote paths with spaces; `~\` and `%USERPROFILE%\` expand; `.ps1` needs `-ExecutionPolicy Bypass`.
- Debug: `SOCIAL_KIT_DEBUG=1`. Everything else: [docs/LEARNINGS.md](docs/LEARNINGS.md).
