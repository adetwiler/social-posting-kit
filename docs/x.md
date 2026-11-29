# X (Twitter) setup

About 10 minutes, once.

## 1. Make an X app

1. Go to developer.x.com and sign in with the X account you will post from. Sign up for API
   access. X changes its API plans and prices often, so read what the current plan allows for
   posting before you rely on it.
2. In the developer portal, open your **Project** and its **App**.
3. **User authentication settings**, **Set up** (or Edit):
   - App permissions: **Read and write**
   - Type of App: **Web App, Automated App or Bot**
   - Callback URI / Redirect URL: `http://127.0.0.1:8722/callback` (exactly this)
   - Website URL: any real https address (your website)
   - Save.
4. **Keys and tokens**, under **OAuth 2.0 Client ID and Client Secret**: copy both into `.env`.
   (Not the "API Key and Secret" further up. Those are a different, older kind.)

```
X_CLIENT_ID=...
X_CLIENT_SECRET=...
```

## 2. Sign in

In your browser, be signed in to X as the account you want to post from. Then:

```powershell
node bin/x-auth.mjs --expect yourhandle
```

Open the link, approve. `--expect` makes it refuse to save if you approved while signed in as a
different account. It saves `X_REFRESH_TOKEN` in `.env`.

A second account: `node bin/x-auth.mjs --account BRAND --expect brandhandle`, then pass
`--account BRAND` when posting.

Check: `node bin/x-post.mjs --whoami`

## Good to know

- X gives you a NEW refresh token every time the old one is used, and the old one stops working.
  The kit saves the new one to `.env` straight away. So do not copy your `.env` to a second
  computer and run both: whichever runs second will be locked out. Sign in separately on each.
- Every link counts as 23 characters, whatever its real length. The kit counts the same way.
- Links in the post body get less reach. Put the link in a reply: `node bin/x-post.mjs "the post" "link: https://..."`
  posts a thread of two.
- Up to 4 images, or 1 video, on the first post with `--media`.
