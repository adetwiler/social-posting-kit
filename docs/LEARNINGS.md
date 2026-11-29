# Learnings

Each one was learned by getting it wrong once. Format: **symptom**, then why, then the fix.
Most are already handled by the kit; they are here so you recognize them.

## Everywhere

- **"It said posted" but nobody can see it.** An exit code means the platform accepted the
  request, not that the post is live and visible. Fix: `node bin/verify.mjs <queue-id>` reads it
  back from the platform. Then look at it logged out (or from another account).
- **A long-running process gets 401 with a key that works in a fresh terminal.** The process read
  `.env` when it started and still holds the old value. Fix: restart it (stop `--watch` and start
  it again; the timer version starts fresh every run). Test the key with `node bin/doctor.mjs --online`
  before deciding it is dead.
- **Copy staged days ago reads wrong on the day.** "Coming tomorrow" was true when written. Fix:
  re-read every queued post before you approve it, for tense and dates.
- **A burst of posts gets flagged as spam.** New accounts especially. The scheduler sends one post
  per platform per run, 15 minutes apart (`scheduler.minGapMinutes`).
- **A typo in a safety flag posts for real.** (`--dryrun` instead of `--dry-run`.) The kit refuses
  any flag it does not know, and nothing posts without `--fire` anyway.

## YouTube

- **A scheduled video went public immediately.** `publishAt` is ignored unless privacy is
  `private`. The kit forces private whenever you give `--publish-at`.
- **Editing the description wiped the title and tags.** The update call replaces the whole part
  you send. The kit reads the current values and sends everything back. If you (or a tool like
  vidIQ) edit titles in Studio, those edits are what the kit keeps.
- **A video lost its embed setting after a privacy change.** Same cause, same fix (read first).
- **The title shows twice.** The description's first line repeated the title, and every mirror
  (Facebook, Instagram) copies it. The kit refuses that.
- **Thumbnail on a Short did not stick.** Set it after YouTube finishes processing. The kit waits.
- **Thumbnail 403.** Custom thumbnails need a phone-verified channel (youtube.com/verify).
- **"invalid_grant" a week after setup.** The Google app was still in Testing, which expires
  sign-ins after 7 days. Publish the app (docs/youtube.md step 4), then sign in again.
- **Uploads come out locked private.** The Google project has not passed YouTube's API audit.
  See docs/youtube.md.
- **Quota exceeded.** Every project gets 10,000 units a day and uploads are the expensive call.
  It resets at midnight Pacific time. Fix: fewer uploads per day, or ask Google for more quota.
- **A Short's description link gets no clicks.** Links in Shorts descriptions and comments are not
  clickable. Judge a Short on views, not clicks. To send Shorts viewers somewhere, link a related
  long video in Studio (a manual step, docs/MANUAL-STEPS.md).
- **The mirror planner skips a video you just uploaded.** YouTube reports no length until it
  finishes processing, so it cannot tell it is a Short yet. `mirror-plan` lists it as "still
  processing". Run it again in a few minutes.
- **A 1080p upload looks soft next to other channels.** YouTube gives 4K uploads a better encoder
  even when watched at 1080p. Render a native 4K master if you can (never upscale). Turn on
  `youtube.require4k` to enforce it.

## Facebook

- **Posts look fine to you but say "This content isn't available" to everyone else.** The Meta
  app is in Development mode. Make it Live (docs/meta.md step 3) and repost anything made before.
- **Token works, post fails with a permissions error.** A page token can exist without
  `pages_manage_posts`. `node bin/facebook-auth.mjs --check` shows what it has.
- **Post works, first comment fails.** Missing `pages_manage_engagement` / `pages_read_user_content`.
  The kit records the post as done (so it is never posted twice) and tells you to add the comment
  by hand.
- **New permissions or a new Page never appear.** Re-approving keeps the old grant. Remove the app
  under Facebook Settings, Business integrations, then approve again.
- **Big video upload fails with 413 or an empty reply.** Videos must go up in chunks; the kit does.
- **Error code 368 after a batch.** Spam limit, hit at about 20 uploads in 20 minutes on a new Page.
  Wait a few hours; space batches out.
- **"Schedule time" refused.** Facebook only takes 20 minutes to 28 days ahead. Post sooner ones
  now; schedule far ones later.
- **Links in the post body get less reach.** Put the link in the first comment (`--comment`).
  A vertical video is shown as a Reel, and the Page can comment on its own Reel.
- **A YouTube link post reaches far fewer people than the video itself.** Upload the video
  natively instead of linking it.

## Instagram

- **"Video Transcoding Error" on a big Reel.** One upload request over about 40 seconds is dropped.
  The kit uploads in 16 MB pieces.
- **The last piece "failed" but the Reel posted anyway.** The reply to the final piece can time
  out after every byte arrived. The kit checks the container's status instead of trusting that reply.
- **A Reel broke after a retry.** A second upload into the same container breaks it. The kit never
  uploads into a container that is already FINISHED; it only publishes.
- **Too big.** 300 MB maximum. Send a 1080x1920 copy (`bin/instagram-encode.mjs`), never the 4K master.
- **Images refused.** Instagram fetches images from a public URL and wants JPEG. The kit hosts a
  local JPEG as a hidden temporary Page photo.
- **No scheduling.** The API has none. The queue plus a running scheduler is the scheduling.

## X

- **Account locked out the day after a test.** X replaces the refresh token every time it is used,
  and the old one dies. Anything that refreshes must save the new one. The kit does. Never test a
  token with a hand-made request, and never run two copies of the kit on one X account.
- **Every post with an image fails with 401, text posts work.** Getting a second token kills the
  first. The kit gets one token per post and shares it with the upload.
- **Image upload 403.** The sign-in was made without `media.write`. Run `bin/x-auth.mjs` again.
- **A post "too long" that looks short enough.** X counts every link as 23 characters. So does the kit.
- **Links in the body are shown to fewer people.** Put the link in a reply (the second post of a
  thread). Judge such a post by the first post's reach; the link will get few clicks by design.

## TikTok

- **"The chunk size is invalid".** A file up to 64 MB must be sent as one chunk the size of the file.
- **Upload says done, nothing on TikTok.** Inbox mode puts a draft in your TikTok inbox; you post it
  from the app. That is the design, not a failure.
- **Five drafts and then refused.** At most 5 drafts can wait in the inbox per 24 hours.
- **The sign-in code "expired".** It lasts a few minutes. Paste the address straight away.
