Read `docs/CODEX_START_HERE.md` before making changes.

## Verify the premise against the real system before acting on it, not after

Incidents across EarnSigma have come from **unverified assumptions about the
running system**, not from careless edits. Check the belief against the real
thing *before* you act on it. Verifying afterwards catches the damage; it does
not prevent it.

The traps here are different from the backend's — do not port `creator_optimizer`
habits over without checking. All facts below were read from the live systems on
2026-08-21; re-verify rather than trusting them as they age.

### Deployment config is not in this repo

This app deploys to **Vercel** (project `earnsignal-web`, team "Rudolf's
projects"), serving `app.earnsigma.com`, `www.earnsigma.com` and `earnsigma.com`.

There is **no `vercel.json` and no `.vercel/project.json`**. Build command,
install command, Node version, framework preset and environment variables exist
*only* in the Vercel dashboard. Nothing you change in this repo alters them.

This is the mirror image of the backend, where `render.yaml` **is** authoritative
and a push rewrites live service config. Same lesson, opposite direction: know
which one you are in before claiming a config change will take effect.

### CI and production use the same Node major

Both are on Node 24 (`node-version` in `.github/workflows`; Vercel's dashboard setting, read 2026-08-21).
There is no `engines` field and no `.nvmrc`, so a change on either side has to be made on the other by hand.

### Dependencies are already reproducible — do not "fix" them

`package-lock.json` is tracked and CI uses `npm ci`, so the `^` ranges in
`package.json` do not float at install time. The backend's pin-everything lesson
came from `requirements.txt` having floor constraints and no lockfile. **That
problem does not exist here.** Pinning `package.json` would be cargo-culting.

### Cross-repo guards run in the backend's CI

This repo cannot read the private backend, so `creator_optimizer`'s "Frontend Contract Sync" job checks the
generated API types, the source manifest and the sample report against the web branch of the same name, or `main`.
Run locally, `source-manifest:generate:check` still skips when the backend is not a sibling checkout or named by
`CREATOR_OPTIMIZER_REPO`.

### Before you

- **claim a deploy-config change will take effect** → there is no `vercel.json`;
  check the Vercel dashboard or API. In `creator_optimizer` the opposite holds.
- **claim CI proves the build works** → it proves the code builds on the same Node major, not that Vercel's settings do.
- **touch `src/lib/api/generated/schema.ts`** → it is generated. Regenerate with
  `npm run api:generate` against the backend's OpenAPI; do not hand-edit. This repo is public, so the generator
  leaves out the backend's descriptions.
- **trust a green `:check` script** → confirm it did not take its skip path.

**The blind spot is deploy time.** Anything that only breaks during build or
deploy — a different Node major, a dashboard-only setting, a skipped guard —
cannot be caught by running the suite locally. Watch the deploy after pushing and
read the result back.
