# Running the scheduler on a timer

The scheduler only posts rows you have **approved**. Running it on a timer just means you do not
have to remember to run it. Pick ONE of these.

## Windows (Task Scheduler)

Open PowerShell in the kit folder and run:

```powershell
powershell -ExecutionPolicy Bypass -File scheduling\windows-task.ps1
```

- Run it from a normal PowerShell window and the task runs while you are signed in to Windows.
- Run it from PowerShell opened with **Run as administrator** and it also runs when you are
  signed out, with no window popping up.

Check on it, run it now, or remove it:

```powershell
powershell -ExecutionPolicy Bypass -File scheduling\windows-task.ps1 -Status
powershell -ExecutionPolicy Bypass -File scheduling\windows-task.ps1 -RunNow
powershell -ExecutionPolicy Bypass -File scheduling\windows-task.ps1 -Uninstall
```

What happened is written to `data\logs\scheduler.log`. You can also see the task in the
Task Scheduler app, under the name "SocialPostingKit Scheduler".

The computer has to be on (and awake) for queued posts to go out. YouTube uploads with
`--publish-at` and Facebook videos with `--schedule` are held by YouTube and Facebook
themselves, so those go out even if your computer is off.

## macOS (launchd)

```bash
node scheduling/macos-launchd.mjs install
node scheduling/macos-launchd.mjs status
node scheduling/macos-launchd.mjs uninstall
```

## Linux (cron)

`crontab -e`, then add one line (use your real paths; `which node` prints the node path):

```
*/5 * * * * cd /home/you/social-posting-kit && /usr/bin/node bin/scheduler.mjs --fire >> data/logs/scheduler.log 2>&1
```

## No timer at all

Leave a terminal window open with:

```
node bin/scheduler.mjs --fire --watch
```

It checks every 5 minutes until you close the window or press Ctrl+C.
