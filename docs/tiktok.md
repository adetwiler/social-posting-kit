# TikTok setup

The kit sends videos to your TikTok **inbox** as drafts. You open the TikTok app, write the
caption, and tap Post. (Posting directly needs TikTok's "Direct Post" audit. Inbox uploads do not.)

About 20 minutes, once. You need a website you control, because TikTok only sends sign-ins back
to an https address you register.

## 1. Make a TikTok app

1. Go to developers.tiktok.com, sign in, **Manage apps**, **Connect an app** (or Create app).
2. Fill in the basics (name, icon, category, description, your website, terms and privacy URLs).
   TikTok may ask you to verify that you own the website, with a DNS TXT record or a file.
3. **Add products**: **Login Kit** and **Content Posting API**.
4. Login Kit: under Redirect URI, add your website address, for example `https://yoursite.com/`.
5. Content Posting API: leave **Direct Post** off.
6. **Scopes**: make sure `user.info.basic` and `video.upload` are there.
7. Switch the app to **Sandbox**, and under Sandbox settings add your TikTok account as a
   **target user**. In Sandbox you can use it on your own account with no app review.
8. Copy the **Client key** and **Client secret** into `.env`, and the redirect URI exactly as you
   typed it:

```
TIKTOK_CLIENT_KEY=...
TIKTOK_CLIENT_SECRET=...
TIKTOK_REDIRECT_URI=https://yoursite.com/
```

## 2. Sign in

```powershell
node bin/tiktok-auth.mjs
```

1. Open the link it prints, sign in as your TikTok account, approve.
2. Your browser lands on your website with `?code=...` on the end. What the page shows does not
   matter. Copy the **whole address** from the address bar.
3. Paste it into the terminal and press Enter. Do it straight away; the code only lasts a few minutes.

It saves `TIKTOK_REFRESH_TOKEN` in `.env` (good for a year, and it renews itself when used).

Check: `node bin/tiktok-send.mjs --whoami`

## Sending

```powershell
node bin/tiktok-send.mjs clip.mp4 --caption "your caption" --fire
```

Then open TikTok on your phone. The draft is in your inbox notifications. The caption is printed
in the terminal and in `data/logs/posts.log` (and sent to your webhook, if you set one) so you
can paste it.

At most 5 drafts can wait in the inbox in 24 hours.
