# Release pipeline: test → dev → production

Every change passes three stages. Nothing reaches the live server unless the
exact same code passed the two stages before it.

```
feature branch ──PR──▶ develop ──(Railway "dev")──▶ PR develop → production ──(Railway "production")
   stage 1: test          stage 2: dev                      stage 3: production
```

| Stage | Where | What must pass | Enforced by |
|---|---|---|---|
| 1. Test | GitHub Actions, on every pull request and push | type check, unit, integration (real Postgres), production build, browser tests (Playwright), dependency audit, Docker build (`ci.yml`: jobs `test`, `docker`) | ruleset on `develop` (required checks), Railway "Wait for CI" |
| 2. Dev | Railway environment **dev**, deploys branch `develop`, own database with fictional demo data | the commit is deployed, migrations run on the dev database, the server reports that commit at `/api/health`, main pages answer (`dev-stage.yml`) → commit status `pipeline/dev` = success | the `pipeline/dev` status is required for production |
| 3. Production | Railway environment **production**, deploys branch `production` | pull request comes from `develop`, its commit carries `pipeline/dev` = success; after merge the merge result must have the same code (same tree) as that commit (`production-gate.yml`) | ruleset on `production` (required checks), Railway "Wait for CI" skips the deploy if the gate fails |

After each production deploy, `production-verify.yml` checks the live server
runs the new commit (status `pipeline/production`). It cannot undo a deploy:
if it is red, press **Rollback** on the previous deploy in Railway.

## Day-to-day flow

1. Work on a branch, open a pull request **into `develop`**. CI runs (stage 1).
2. Merge it when green. Railway deploys `develop` to the dev server; the
   "Dev stage" workflow smoke tests it and marks the commit.
3. Try the change on the dev server yourself (the orange band on every page
   says it is the test server).
4. Open a pull request **`develop` → `production`** and merge it when
   `production-gate` and `pipeline/dev` are green (pipeline/dev turns green a few minutes after the dev deploy).
   Use "Create a merge commit", not squash or rebase: those change the commit
   and the gate then refuses it.
5. Railway deploys `production`. "Production check" confirms the live server.

Hotfix: the same path, only faster. There is no way around dev, on purpose.

## When something is stuck

- **Dev deploy shows "skipped" in Railway / `pipeline/dev` never appears.** Railway's
  Wait for CI skips a deploy as soon as any Actions run on that commit fails, even
  a runner hiccup (for example "Docker pull failed" for the Postgres service).
  Re-run the failed job in GitHub, then in Railway (environment `dev`, service
  `drivedesk`) press **Redeploy** on the latest deployment, or merge the next
  change into `develop`. Then run "Dev stage" by hand (Actions → Dev stage →
  Run workflow) if it did not start on its own.
- **`pipeline/dev` is red.** The dev server did not report the new commit or a
  main page failed; the run log of "Dev stage" says which.
- No check may ever wait for the dev deploy: that check would run on the same
  commit and Railway would wait for it forever.

## Files

- `.github/workflows/ci.yml` stage 1; `dev-stage.yml` stage 2;
  `production-gate.yml` and `production-verify.yml` stage 3.
- `scripts/pipeline/smoke.sh` the smoke test, `scripts/pipeline/production-gate.sh` the gate
  (the gate always runs the version already on `production`, so a change cannot loosen its own gate).
- `deploy/stages.json` the dev and production addresses.
- `deploy/rulesets/*.json` the GitHub branch rules (Settings → Rules → Rulesets → New ruleset → Import a ruleset).
- `/api/health` returns `commit` (Railway's `RAILWAY_GIT_COMMIT_SHA`) and `stage` (`APP_STAGE`).

## One-time setup

GitHub:
1. Import `deploy/rulesets/develop.json` and `deploy/rulesets/production.json`.
2. Settings → General → Default branch → `develop`.

Railway (project with the current production environment):
1. Production service → Settings → Source → branch `production`; turn on **Wait for CI**.
2. Environments → New environment → name it exactly `dev` → Duplicate `production`.
3. In `dev`: service branch `develop`, **Wait for CI** on, Networking → Generate domain.
   Do not add the custom domain.
4. `dev` variables: `APP_STAGE=dev`, `DEMO_SEED=1`, `SEED_PASSWORD` (10+ characters,
   or the app refuses to start), new `SESSION_SECRET`, `ENCRYPTION_KEY`, `CRON_SECRET`
   (32+ characters each), `APP_DB_PASSWORD`, `PLATFORM_DB_PASSWORD`, `PLATFORM_ADMIN_PASSWORD`
   (the offline secret generator makes all six), `APP_URL` = the dev address, `PORT=3000`,
   `EMAIL_PROVIDER=console` (mail only goes to the log; a duplicated environment keeps
   `EMAIL_PROVIDER=resend` but not the sealed key, so the first send would fail).
   Keep `DATABASE_OWNER_URL` as duplicated (its `${{drivedesk-db.…}}` references point at dev's own database);
   do not set `DATABASE_URL`. Stripe only test keys or none. Never copy real school data to dev.
5. Put the dev address in `deploy/stages.json` (`dev_url`), and `https://app.drivolt.nl`
   in `production_url` once that is live.

Cost: the dev environment is a second app plus a second small Postgres, about
$3–5 a month of Railway usage on top of production. Turning on "Serverless"
(sleep when idle) for the dev app lowers that.
