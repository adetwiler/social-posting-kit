# config.json

Optional. Copy `config.example.json` to `config.json` and change what you want. Anything you
leave out uses the default. `config.json` is not committed, so private words in it stay private.

| Setting | Default | What it does |
|---|---|---|
| `timeZone` | your computer's | Used when you type a time with no zone, like `2026-12-01 15:00`. Names look like `America/New_York`, `America/Los_Angeles`, `Europe/London` |
| `youtube.require4k` | `false` | Refuse uploads smaller than 4K (short side under 2160 px). Needs ffmpeg |
| `youtube.defaultPrivacy` | `unlisted` | Privacy when you do not pass `--privacy` |
| `youtube.defaultCategory` | `22` | 22 People & Blogs, 24 Entertainment, 27 Education, 20 Gaming, 10 Music |
| `youtube.refuseTitleInDescription` | `true` | Refuse a description whose first line is the title (it would show twice) |
| `lint.banDashes` | `true` | Refuse em dashes and en dashes in public copy |
| `lint.bannedWords` | `[]` | Words or phrases never allowed in public copy (a private name, an old brand). Not case sensitive |
| `lint.emoji` | `off` | `warn` prints a warning, `refuse` blocks the post |
| `links.rewrites` | `[]` | Replace raw links with your tracked short links, see below |
| `scheduler.minGapMinutes` | `15` | Minimum time between two posts on the same platform and account |
| `scheduler.maxAttempts` | `3` | Tries before a queued post is marked failed |
| `scheduler.maxLateHours` | `0` | If a post is more than this many hours late (computer was off), mark it missed instead of posting late. `0` always posts |
| `instagram.maxReelBytes` | `300000000` | Instagram's Reel size limit |

## Link rewrites

If you have short links that record clicks (for example `yoursite.com/yt` that logs the click
then redirects), a raw link posted by mistake records nothing. A rewrite rule makes the copy check
refuse the raw link until you use the tracked one, and the scheduler swaps it automatically:

```json
"links": {
  "rewrites": [
    { "match": "https://yoursite.com/shop", "replace": "https://yoursite.com/go/x-shop", "platforms": ["x"] },
    { "match": "https://yoursite.com/shop", "replace": "https://yoursite.com/go/fb-shop", "platforms": ["facebook", "instagram"] }
  ]
}
```

Leave out `platforms` to apply a rule everywhere.
