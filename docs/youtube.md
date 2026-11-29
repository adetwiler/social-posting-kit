# YouTube setup

About 15 minutes, once. You make a Google Cloud "OAuth client" (it identifies this kit to
Google), then sign in each channel once.

## 1. Make a Google Cloud project

1. Go to console.cloud.google.com and sign in with the Google account that owns the channel.
2. Top bar, project picker, **New project**. Name it anything (for example "posting kit"). Create.
3. Make sure the new project is selected in the top bar.

## 2. Turn on the YouTube API

1. Left menu, **APIs & Services**, **Library**.
2. Search "YouTube Data API v3", open it, click **Enable**.

## 3. Set up the consent screen

Google calls this the "Google Auth Platform" or "OAuth consent screen".

1. Left menu, **APIs & Services**, **OAuth consent screen** (or **Google Auth Platform**). Click **Get started**.
2. App name: anything. Support email: yours. Audience: **External**. Contact email: yours. Create.
3. **Audience** page: under Test users, **Add users**, and add the Google account that owns the channel.

## 4. Stop tokens from expiring every 7 days

While the app is in **Testing**, Google expires sign-ins after 7 days and you would have to sign
in again every week.

1. **Audience** page, **Publish app**, confirm.
2. It says "In production" and "needs verification". You do not need verification for your own
   use. When you sign in you will see "Google hasn't verified this app": click **Advanced**, then
   **Go to (your app name)**. That is expected for your own app.

## 5. Make the OAuth client

1. **Clients** (or **Credentials**, **Create credentials**, **OAuth client ID**).
2. Application type: **Desktop app**. Name: anything. Create.
3. Copy the **Client ID** and **Client secret** into `.env`:

```
YOUTUBE_CLIENT_ID=...apps.googleusercontent.com
YOUTUBE_CLIENT_SECRET=...
```

## 6. Sign in the channel

```powershell
node bin/youtube-auth.mjs
```

It prints a link. Open it, pick your Google account, then **pick the channel** if Google shows a
channel list (brand account channels are listed separately). Approve. The terminal says which
channel it signed in, and saves `YOUTUBE_REFRESH_TOKEN` in `.env`.

A second channel: `node bin/youtube-auth.mjs --account BRAND`, then use `--account BRAND` on
any YouTube command.

Check: `node bin/youtube-manage.mjs whoami`

## Uploads locked private

Google restricts videos uploaded through the API from projects that have not been audited: they
can end up locked as private. If that happens to you:

- Fill in YouTube's API audit form (search "YouTube API Services audit and quota extension form").
  Describe it honestly: a personal tool to upload and schedule your own channel's videos.
- Until it is approved, upload in YouTube Studio and use the kit for everything else
  (privacy, schedule, thumbnails, playlists, edits, mirroring to other platforms).

## Limits worth knowing

- Your project gets 10,000 quota units a day. Uploads are the expensive call, so a few uploads
  a day is fine; hundreds are not.
- Custom thumbnails need a phone-verified channel (youtube.com/verify).
- Titles: 100 characters. Descriptions: 5,000. Neither may contain `<` or `>`.
- Scheduled videos: YouTube requires them to be private until the publish time. The kit does that
  for you. Set the time with `--publish-at "2026-12-01 15:00"`.
- `--synthetic` sets YouTube's "altered or synthetic content" label. YouTube's help pages explain
  when it is required. Cloning your own voice for your own voiceover is listed there as not needing it.
