# The queue file

`data/queue.json` is a list of rows. `node bin/queue.mjs add ...` writes them for you, but you
can also write many at once in a file and run `node bin/queue.mjs import rows.json`.
Imported rows always come in as drafts unless the row says `"status": "approved"`.

## A row

```json
{
  "id": "monday-x",
  "platform": "x",
  "account": "",
  "when": "2026-12-01 09:00",
  "post": { "posts": ["First post", "A reply with the link https://yoursite.com"] }
}
```

- `id`: letters, numbers, dot, dash, underscore. Must be unique.
- `platform`: `youtube`, `facebook`, `instagram`, `x` or `tiktok`.
- `account`: empty for the default account, or the NAME you used in `.env` (`_NAME` keys).
- `when`: a time. Without a zone it is read in `config.json`'s `timeZone`.
- `post`: depends on the platform:

| platform | post fields |
|---|---|
| `x` | `posts` (list of strings, one per post in the thread), `media` (list of file paths, first post) |
| `facebook` | `message`, and optionally `link`, `photos` (list), `video`, `comment` |
| `instagram` | `kind` (`reel`, `image`, `carousel`, `story`), `files` (list), `caption` |
| `tiktok` | `file`, `caption` (printed for you to paste) |
| `youtube` | `file`, `title`, `description`, `privacy`, `publishAt`, `tags` (list), `playlists` (list), `thumbnail`, `captions`, `category` |

Windows paths in JSON need doubled backslashes (`"C:\\Users\\you\\clip.mp4"`), or use forward
slashes (`"C:/Users/you/clip.mp4"`), which Windows also accepts.

## What the scheduler adds to a row

`status`, `attempts`, `lastError`, `postedAt`, `result` (the platform's id and link), `history`
(every status change with its time), and for Instagram `state` (its progress, so an interrupted
post continues instead of starting again).
