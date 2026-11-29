# Steps only a person can do

No script (and no AI agent) can do these: each needs a browser login, a phone, a legal or
review form, or a tap in an app. An agent should stop and ask the human at each one.

| When | Step | Why no script can | How to confirm |
|---|---|---|---|
| Setup, YouTube | Create the Google Cloud project, enable YouTube Data API v3, set up the consent screen, add yourself as a test user, **publish the app**, create a Desktop OAuth client ([youtube.md](youtube.md) steps 1 to 5) | Google Cloud console only; needs your Google login | `YOUTUBE_CLIENT_ID` and `_SECRET` are in `.env` |
| Setup, YouTube | Run `node bin/youtube-auth.mjs`, open the link, pick the account **and the channel**, click past "Google hasn't verified this app" (Advanced, Go to app) | The consent click is yours by design | It prints the channel name; `node bin/youtube-manage.mjs whoami` |
| Setup, YouTube | Verify the channel by phone at youtube.com/verify | Needs your phone | `youtube-manage thumbnail` stops returning 403 |
| If uploads lock private | Send YouTube's API audit form for your Google project | A review by YouTube staff | New uploads can be made public |
| After a Short is public | Link a related long video to the Short (Studio, the Short, Related video) | Not in the API | The Short shows the related-video link under it |
| Setup, Facebook | Create the Meta app, add the page permissions to the use case, fill Privacy Policy and data deletion URLs, **switch the app Live** ([meta.md](meta.md) steps 1 to 3) | developers.facebook.com only; needs your Facebook login | Use case reads "Ready for testing"; app toggle shows Live |
| Setup, Facebook | Generate a user token in the Graph API Explorer and paste it into `node bin/facebook-auth.mjs --paste` ([meta.md](meta.md) steps 4 and 5) | The consent pop-up is yours | `node bin/facebook-auth.mjs --check` lists `pages_manage_posts` and "expires never" |
| Setup, Instagram | Switch the Instagram account to professional and link it to the Page | In the Instagram app or Page settings | `facebook-auth --paste` reports the linked @account |
| Any post with a poll, music or collaborator | Add it in the Instagram or Facebook app | Not in the API | You can see it on the post |
| Personal Facebook profile | Copy and paste the post yourself (or use the profile's own scheduler) | No API can post to a personal profile | It shows in your profile's Scheduled list |
| Setup, X | Sign up for API access, set the app to Read and write, add the callback `http://127.0.0.1:8722/callback`, copy the OAuth 2.0 keys ([x.md](x.md)) | developer.x.com only; X's plans and prices are your call | `X_CLIENT_ID` and `_SECRET` are in `.env` |
| Setup, X | Sign in to X **as the posting account** in the browser, then `node bin/x-auth.mjs --expect yourhandle` | The approve click is yours | It prints `Signed in as @yourhandle`; `node bin/x-post.mjs --whoami` |
| Setup, TikTok | Create the app, add Login Kit and Content Posting API, register the https redirect, verify your website if asked, switch to Sandbox, add yourself as a target user ([tiktok.md](tiktok.md)) | developers.tiktok.com only; website verification needs DNS or file access | `TIKTOK_*` keys in `.env` |
| Setup, TikTok | Run `node bin/tiktok-auth.mjs`, approve, paste the address your browser lands on within a few minutes | TikTok only returns to your registered https site | It prints your TikTok display name |
| **Every** TikTok post | Open TikTok on your phone, open the draft from the inbox, paste the caption, tap Post | Inbox mode by design; posting directly needs TikTok's Direct Post audit | The video is on your profile; `node bin/verify.mjs tiktok <publishId>` says `SEND_TO_USER_INBOX` before you post |
| **Every** queued post | Read it, then `node bin/queue.mjs approve <id>` | The human decides what goes out | `node bin/queue.mjs list` shows it as `approved` |
| Once per computer | Install the timer (`scheduling\windows-task.ps1`, or `node scheduling/macos-launchd.mjs install`) and keep the computer on and awake when posts are due | Your machine, your call | `windows-task.ps1 -Status` shows a recent last run with result 0 |
| Facebook password change | Repeat the Explorer token and `facebook-auth --paste` | Changing the password ends the token | `facebook-auth --check` |
| About a year after TikTok sign-in, or after any "invalid_grant" | Run that platform's `*-auth.mjs` again | Long-lived tokens still end | `node bin/doctor.mjs --online` |
