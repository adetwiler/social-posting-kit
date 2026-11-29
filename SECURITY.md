# Security

## Your keys

- Every key and token lives in `.env` in the repo root. `.env` is in `.gitignore`. Never commit
  it, never paste it into an issue, a chat, or a screenshot, and never copy it to a second
  computer that also runs the kit (X and TikTok replace their tokens on use, so two copies lock
  each other out).
- The sign-in helpers only listen on `127.0.0.1`, so nothing outside your computer can reach them.
- If a key leaks: revoke it on the platform first (Google Cloud credentials, Meta app secret and
  page token, X app keys, TikTok client secret), then make a new one and run that platform's
  `bin/*-auth.mjs` again.
- Remove the kit's access any time: Google account permissions, Facebook Settings and Business
  integrations, X Connected apps, TikTok Manage app permissions.

## Contributing without leaking

This repo has a commit gate and a release check (`scripts/leak-gate.mjs`, `scripts/release-check.mjs`)
that refuse em dashes, token-shaped strings, absolute home paths, email addresses and every term in
your own `.githooks/denylist.local` (gitignored). Turn the gate on with:

```
node scripts/install-hooks.mjs
```

## Reporting a problem

Please use GitHub's private vulnerability reporting on this repository (Security tab, Report a
vulnerability) rather than a public issue.
