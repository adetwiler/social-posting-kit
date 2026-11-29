# Social Posting Kit

Post to **YouTube, Facebook Pages, Instagram, X and TikTok** from the command line, and schedule
posts for later. Works on **Windows** and **macOS**. No extra packages to install, just Node.

What it does:

| Platform | What you can do |
|---|---|
| YouTube | Upload, schedule (YouTube holds it and publishes it), thumbnail, captions, playlists, edit title/description/tags, change privacy, list your videos |
| Facebook Page | Text, link, photo, several photos, video (vertical shows as a Reel), first comment, schedule a video (Facebook holds it) |
| Instagram | Reels, single images, carousels, image Stories |
| X | Single posts and threads, with images or a video |
| TikTok | Sends a video to your TikTok inbox. You add the caption and tap Post in the app |
| All | One queue for later posts, a scheduler that sends them, a copy check, a calendar file |

**Nothing posts by accident.** Every command is a dry run until you add `--fire`. Queued posts
start as drafts and only go out after you approve them.

---

## 1. Install Node (once)

You need Node 22 or newer.

**Windows:** open PowerShell (Start menu, type PowerShell) and run:

```powershell
winget install --id OpenJS.NodeJS.LTS -e
winget install --id Git.Git -e
```

Close PowerShell and open a new one (so it sees the new programs), then check:

```powershell
node --version
```

It should print v22 or higher. (No winget? Download the LTS installer from nodejs.org and
Git from git-scm.com.)

**macOS:** `brew install node git`, or the installer from nodejs.org.

## 2. Install ffmpeg (optional)

Only needed for the 4K check on YouTube uploads (off by default) and for making
Instagram-sized copies of videos.

- **Windows:** `winget install --id Gyan.FFmpeg -e`, then open a new PowerShell window. Check with `ffmpeg -version`.
- **macOS:** `brew install ffmpeg`

## 3. Get the kit

```powershell
cd $HOME
git clone https://github.com/adetwiler/social-posting-kit.git
cd social-posting-kit
npm install
```

(`npm install` has nothing to download. It just confirms Node is happy.)

Tip for Windows: keep the folder somewhere simple like `C:\Users\you\social-posting-kit`.
Avoid OneDrive folders, which can lock files while they sync.

## 4. Make your .env file (your keys)

```powershell
copy .env.example .env        # Windows
cp .env.example .env          # macOS
notepad .env                  # Windows: opens it to edit
```

`.env` holds your passwords and tokens. It never gets committed or shared. Fill in only the
platforms you use. Each platform has a step-by-step guide:

- YouTube: [docs/youtube.md](docs/youtube.md)
- Facebook Page and Instagram: [docs/meta.md](docs/meta.md)
- X: [docs/x.md](docs/x.md)
- TikTok: [docs/tiktok.md](docs/tiktok.md)

Each guide ends with a sign-in command (for example `node bin/youtube-auth.mjs`) that saves the
long-lived token into `.env` for you.

Optional: copy `config.example.json` to `config.json` to set your time zone and rules
(see [docs/config.md](docs/config.md)).

## 5. Check it

```powershell
node bin/doctor.mjs            # checks Node, ffmpeg, which keys are filled in
node bin/doctor.mjs --online   # signs in to each platform (read only, posts nothing)
```

## 6. Your first dry run

A dry run checks everything and prints what would happen, without posting:

```powershell
node bin/x-post.mjs "Testing my new posting setup"
node bin/youtube-upload.mjs C:\Users\you\Videos\clip.mp4 --title "My first upload"
```

Paths: you can drag a file from File Explorer into the PowerShell window to paste its path.
Quotes around paths with spaces are fine.

## 7. Your first real post

Add `--fire`:

```powershell
node bin/x-post.mjs "Testing my new posting setup" --fire
node bin/youtube-upload.mjs C:\Users\you\Videos\clip.mp4 --title "My first upload" --fire
```

YouTube uploads are **unlisted** by default, so you can watch it before anyone else sees it.
Then make it public:

```powershell
node bin/youtube-manage.mjs privacy VIDEO_ID --privacy public --fire
```

## Every command

Add `--help` to any of them for all the options.

| Command | What it does |
|---|---|
| `node bin/youtube-upload.mjs <video> --title "..."` | Upload. `--publish-at "2026-12-01 15:00"` schedules it inside YouTube |
| `node bin/youtube-manage.mjs privacy / schedule / thumbnail / edit / playlist / playlists / list / whoami` | Change or read videos already on the channel |
| `node bin/facebook-post.mjs --message "..." [--photo f] [--video f] [--link u] [--comment "..."]` | Post to your Page. `--schedule "..."` with a video hands it to Facebook to publish later |
| `node bin/instagram-post.mjs reel\|image\|carousel\|story <files> --caption "..."` | Post to Instagram |
| `node bin/instagram-encode.mjs <video>` | Make a 1080x1920 copy under 300 MB for Instagram |
| `node bin/x-post.mjs "post" ["reply" ...] [--media f]` | Post or thread on X. `--file thread.txt` with `---` between posts |
| `node bin/tiktok-send.mjs <video>` | Send to your TikTok inbox |
| `node bin/queue.mjs add / list / approve / drop / restore / retry / move` | The queue of later posts |
| `node bin/scheduler.mjs [--fire] [--watch]` | Send approved posts whose time has come |
| `node bin/mirror-plan.mjs [--add]` | Queue Facebook and Instagram copies of your YouTube Shorts at the same times |
| `node bin/calendar.mjs` | Write your schedule as a `.ics` file for Google Calendar or Outlook |
| `node bin/check.mjs <files>` | Run the copy check on text files |
| `node bin/verify.mjs <queue-id>` | Read a post back from the platform to prove it is live |
| `node bin/doctor.mjs [--online]` | Is everything set up |
| The `*-auth.mjs` commands | Sign in to a platform once and save the token |

Several accounts on one platform: add `_NAME` to the keys in `.env` (for example
`YOUTUBE_REFRESH_TOKEN_BRAND`) and pass `--account BRAND` to any command.

## Scheduling posts for later

1. Add a post to the queue. It starts as a draft:

   ```powershell
   node bin/queue.mjs add x --when "2026-12-01 09:00" --text "Morning post"
   node bin/queue.mjs add instagram --when "2026-12-01 18:00" --kind reel --file clip-ig1080.mp4 --caption "..."
   ```

   Times without a time zone are read in the `timeZone` from `config.json` (or your
   computer's zone if you have no config).

2. Read it, then approve it:

   ```powershell
   node bin/queue.mjs list
   node bin/queue.mjs approve x-202612011500-ab12
   ```

3. Run the scheduler on a timer so approved posts go out on time. On Windows:

   ```powershell
   powershell -ExecutionPolicy Bypass -File scheduling\windows-task.ps1
   ```

   Mac and other options: [scheduling/README.md](scheduling/README.md). Or just leave
   `node bin/scheduler.mjs --fire --watch` running in a window.

The queue is the file `data/queue.json`. Nothing is ever deleted from it: dropped posts stay
there and `queue restore` brings them back. Shape of a row: [docs/queue.md](docs/queue.md).

**Your computer must be on for queued posts.** Two kinds of post do not need it:
YouTube uploads with `--publish-at`, and Facebook videos with `--schedule`. Those are held by
YouTube and Facebook and go out on their own.

## What the safety checks do

- **Dry run by default.** Nothing leaves without `--fire`.
- **Drafts.** Queued posts wait for `queue approve`.
- **Copy check** on every post: no em or en dashes, none of your banned words, optional emoji
  rule, and your link rewrite rules. Turn rules on or off in `config.json`.
- **YouTube:** a schedule always uses private-until-then (the only way YouTube schedules);
  edits keep every field you did not change; a description that repeats the title is refused;
  the 4K rule is there if you want it (`youtube.require4k`).
- **Never twice.** A post is marked done the moment the platform answers. Instagram saves its
  progress after every step and picks up where it stopped. A thread that only half posted is
  marked failed and never resent blind.
- **Spacing.** One new post per platform per run, at least 15 minutes apart, because bursts get
  flagged as spam on Facebook and Instagram.
- **Tokens that change themselves** (X and TikTok) are saved back to `.env` right away.

## Troubleshooting

**"node is not recognized"** Open a new PowerShell window after installing Node. Still
nothing? Restart the computer, or reinstall Node from nodejs.org and tick "Add to PATH".

**"running scripts is disabled on this system"** Use the exact command shown, which includes
`-ExecutionPolicy Bypass`. You do not need to change any system setting.

**Windows Firewall asks about Node during a sign-in** It only listens on your own computer
(127.0.0.1). Allow or Cancel both work.

**"Missing ... in your .env file"** The key is empty or misspelled. Compare with `.env.example`.
Make sure the file is called `.env` and not `.env.txt` (in File Explorer, View, tick "File name
extensions" to see the real name).

**YouTube: "invalid_grant"** The refresh token stopped working. The usual reason is that the
Google app is still in Testing, which expires tokens after 7 days. See docs/youtube.md, step 4.
Then run `node bin/youtube-auth.mjs` again.

**YouTube: uploads are stuck "private (locked)"** Google locks uploads from API projects that
have not passed YouTube's API audit. See docs/youtube.md, "Uploads locked private".

**YouTube: "thumbnail failed (403)"** Verify the channel by phone at youtube.com/verify.

**X: 401 or "invalid_request" on refresh** The saved token was used somewhere else, or is old.
Run `node bin/x-auth.mjs` again. Only run one copy of the kit per X account, because X gives a
new token each time and only the newest one works.

**Facebook: "(#200) permissions"** The token is missing a permission. `node bin/facebook-auth.mjs --check`
shows what it has. Make a new one in the Graph API Explorer with the boxes ticked.

**Facebook: code 368** Too many uploads too quickly. Wait a few hours; post fewer at once.

**Instagram: "Video Transcoding Error" or stuck processing** Make a fresh copy with
`node bin/instagram-encode.mjs`, then post the `-ig1080.mp4` file.

**TikTok: "spam_risk_too_many_pending_share"** Five drafts are already waiting in your TikTok
inbox. Post or delete them in the app.

**The scheduled task never posts** Check `data\logs\scheduler.log`, then
`powershell -ExecutionPolicy Bypass -File scheduling\windows-task.ps1 -Status`. A row only goes
out if `node bin/queue.mjs list` shows it as `approved`.

**See the full error** Set `SOCIAL_KIT_DEBUG=1` (PowerShell: `$env:SOCIAL_KIT_DEBUG=1`) and run again.

## More docs

- [AGENTS.md](AGENTS.md): the short version, for an AI agent setting this up or posting for you.
- [docs/MANUAL-STEPS.md](docs/MANUAL-STEPS.md): every step only a person can do, and how to confirm it.
- [docs/LEARNINGS.md](docs/LEARNINGS.md): what went wrong before, why, and the fix.

## Security

Keys stay in `.env`, which is never committed. Read [SECURITY.md](SECURITY.md) before
you share your screen or a log, and for what to do if a key leaks.

## License

MIT, see [LICENSE](LICENSE).

## For developers

- Before contributing: `node scripts/install-hooks.mjs` turns on the leak gate for your clone, and
  `npm run release-check` scans the whole tree and history.
- Plain Node ES modules, no dependencies. `npm test` runs the unit tests (including Windows
  path handling); `npm run check-syntax` runs `node --check` on every file.
- `lib/` holds one module per platform plus shared helpers; `bin/` holds the commands.
- Line endings: the repo stores LF; `.ps1` files are checked out as CRLF. The `.env` reader
  accepts both.
