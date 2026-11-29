# Facebook Page and Instagram setup

One Meta app covers both. About 20 minutes, once. **The order matters**: doing a later step
before an earlier one silently gives you a token with no posting permission.

Before you start:

- You need a Facebook **Page** (not just a personal profile) and you must be an admin of it.
  No API can post to a personal profile. Meta removed that in 2018.
- For Instagram: the Instagram account must be a **professional** account (Business or Creator)
  and **linked to that Page**. In the Instagram app: Settings, Account type and tools, switch to
  professional. Then link it to the Page in the Page's settings (Linked accounts) or in Meta
  Business Suite.

## 1. Make the Meta app

1. developers.facebook.com/apps, **Create app**.
2. Pick the use case **"Manage everything on your Page"**. (Other use cases, such as Messenger,
   cannot ask for page-posting permissions at all.) For Instagram, also add the Instagram use case
   for publishing content (the one that uses Facebook Login, not "Instagram Login").
3. Finish creating it. **App settings, Basic**: copy the **App ID** and **App secret** into `.env`:

```
FACEBOOK_APP_ID=...
FACEBOOK_APP_SECRET=...
```

## 2. Add the permissions to the use case

**Use cases**, your Page use case, **Customize**, and add:

- `pages_manage_posts`
- `pages_read_engagement`
- `pages_manage_engagement` and `pages_read_user_content` (these two let the Page post the
  first comment on its own post; without them the post works and the comment fails)
- `pages_show_list` and `business_management` (usually already there)
- for Instagram, in the Instagram use case: `instagram_basic` and `instagram_content_publish`

Wait until it reads **"Ready for testing"**. That is the finished state.

**Ignore any App Review prompt.** App Review is only for serving other people's accounts.
Posting to a Page you admin never needs it. If you are being asked for screen recordings and
policy essays, you are in the wrong flow: back out.

## 3. Make the app Live (or your posts are invisible)

An app in **Development** mode posts look perfect to you, the Page admin, but every other person
sees "This content isn't available".

1. **App settings, Basic**: fill in a **Privacy Policy URL** and a **User data deletion** URL
   (a page on your website is fine).
2. Flip the toggle at the top from Development to **Live**.

Your own Page keeps working in Live mode, still with no App Review. A post made while the app was
in Development may stay hidden after the flip: delete it and post it again.

## 4. Get a token in the Graph API Explorer

1. developers.facebook.com/tools/explorer
2. Top right: pick **your app**. Under "User or Page", pick **Get User Access Token**.
3. Under Permissions, add the ones from step 2. (The Explorer only offers what the use case
   already has, so step 2 comes first.)
4. **Generate Access Token**. In the pop-up, tick your Page (and Instagram account) and approve.
5. Copy the long token from the Access Token box.

## 5. Save it

```powershell
node bin/facebook-auth.mjs --paste
```

Paste the token when asked (it is not shown on screen) and press Enter. The script turns it into
a Page token that does not expire, checks it has `pages_manage_posts`, finds the linked Instagram
account, and saves `FACEBOOK_PAGE_ID`, `FACEBOOK_PAGE_TOKEN` and `INSTAGRAM_USER_ID` into `.env`.

More than one Page: add `--page "Page name"`. A second Page: also add `--account NAME`.

Check:

```powershell
node bin/facebook-auth.mjs --check     what the token can do (scopes, expiry)
node bin/doctor.mjs --online           signs in to both, posts nothing
```

## Traps

- **The Page you want is not in the list.** Facebook remembers your first answer and skips the
  page picker next time. Remove the app (Facebook, Settings and privacy, Settings, Business
  integrations, find the app, Remove), then generate a new Explorer token and tick the Page.
- **New permissions do not show up on a re-approval.** Same cause: Facebook keeps the old grant.
  Same fix: remove the app under Business integrations and approve again.
- **"Use the Login dialog with a configuration ID" guides** (an older method, with a
  `http://localhost` redirect) no longer work: Facebook now refuses `http://localhost` redirect
  URIs. The Explorer route above replaces it.
- **Every developer dashboard link needs the app id in it** (`/apps/<APP_ID>/...`). A link
  without it lands on the app picker, which looks like a permissions problem and is not one.

## How posting works

- **Facebook:** `node bin/facebook-post.mjs ...`. Every Facebook video is shown as a Reel now, and
  a vertical one looks right. Put links in `--comment` (the first comment) rather than the post.
  `--schedule` with a video hands it to Facebook to publish later (20 minutes to 28 days ahead),
  so your computer can be off.
- **Instagram:** `node bin/instagram-post.mjs reel|image|carousel|story ...`. Instagram cannot
  schedule through the API, so use the queue and keep the scheduler running.
  - Reels: send a 1080x1920 copy under 300 MB (`node bin/instagram-encode.mjs master.mp4` makes one).
  - Images must be JPEG. A local image is uploaded to your Page as a hidden temporary photo so
    Instagram can fetch it. Nothing appears on the Page.
  - Instagram allows a limited number of API posts per 24 hours.
    `node bin/instagram-post.mjs --whoami` shows how many you have used.
  - Poll stickers, music and collaborators are not in the API. Add those in the app.

## If the token stops working

Page tokens made this way normally never expire, but they do stop if you change your Facebook
password, remove the app, or lose admin on the Page. Repeat steps 4 and 5.
