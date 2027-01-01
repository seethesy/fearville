# CI deployment and rollback

**Deploy** runs automatically after successful `CI` on the current main commit, so every merged PR goes to production with no manual approval. It validates that the real `check` and `integration` jobs passed (`check` also runs the repo map check) and that the `browser` job passed or was skipped because nothing the browser suite covers changed ([What gates a deploy](#what-gates-a-deploy)), rejects PR/fork/superseded runs, checks out that exact SHA and deploys staging. When staging passes all its checks, the same run deploys that SHA to production. If CI fails, nothing deploys. If staging fails, production is not touched.

The steps live in the reusable `.github/workflows/deploy-environment.yml`; `deploy.yml` decides what to deploy and calls it once for staging and once for production.

Only one Deploy run is active at a time (`deploy-pipeline` concurrency group), so environments move in merge order. A running deploy is never cancelled. If several merges land during a deploy, GitHub keeps only the newest waiting run, which contains all of their commits. Rollback shares the per-environment `deploy-staging`/`deploy-production` groups, so a deploy and a rollback of one environment never overlap.

A manual dispatch on main deploys one chosen environment with a tested main SHA (default: current main), for redeploys or to roll forward to a known SHA. It does not promote: a staging dispatch stays on staging. A production dispatch still requires the SHA to be healthy on staging, which means `/api/health` alone: it does not look at the browser smoke's result.

Docs-only merges deploy too. CI on `main` always runs `check` and `integration` (the docs-only skip applies to PRs only), and Deploy follows every green main commit. A docs-only deploy ships unchanged code with a new build ID.

## What gates a deploy

Three jobs of the commit's own CI run on `main`, checked by `successfulMainCI` in `scripts/deployment-policy.mjs`:

| Job           | A commit deploys when it                                        |
| ------------- | --------------------------------------------------------------- |
| `check`       | passed                                                          |
| `integration` | passed                                                          |
| `browser`     | passed, or was skipped because nothing the suite covers changed |

A pull request's browser run tests the branch as it was then; the run on `main` tests the merged code that ships. It uses the same path rules as a pull request (`scripts/ci-changes.mjs`), applied to everything since the last `main` commit whose CI passed. So when a commit's browser suite fails, or a newer merge cancels it, the next merge runs the suite too, even if that merge only changes docs: a red change never ships behind a green one.

A failed job, `browser` included, stops the commit's deploy, and the run's summary names the failing tests. The commit stays on `main` undeployed until its retry passes (below) or a fix merges.

A merge that runs the browser suite starts deploying about 6 to 8 minutes after the merge; any other merge about 3 minutes after.

## Automatic retry

A CI run that fails on `main` has its failed jobs re-run once by the **Flaky tests** workflow ([testing.md](testing.md#flaky-tests)). If they pass, that commit deploys like any green one. GitHub starts no `workflow_run` workflow for a run that a workflow's own token restarted, so Flaky tests dispatches Deploy itself, with `promote` on, when none has started. The `promote` input makes a staging dispatch do what a green merge does: staging, then production, and only for the newest main commit. If they fail again, nothing deploys and nothing is tried a third time. A run is not retried once a newer commit is on `main`: the two would share a concurrency group, and the retry would cancel the newer commit's CI.

The selected job uses its GitHub environment credentials, resolves the D1 binding, sets `BUILD_ID`/`SENTRY_RELEASE`, builds that environment, uploads private browser/Worker source maps to Sentry, removes browser maps from public assets, applies additive migrations, deploys, then runs `scripts/deploy-smoke.mjs`: health for this SHA, the home page and the scripts and styles it links (tried again for up to 25 seconds, because the edge can answer with the version before for a moment after a deploy), `/api/flags`, then sandbox creation/host resume and multiplayer create/join. While maintenance has paused new games (`maintenance.newGamesDisabled`), it instead checks that creating a table is refused with HTTP 400 and the paused-games message, so a hotfix can deploy during maintenance. Sandboxes intentionally reject live-player joins. Temporary smoke accounts and tables are removed even if a check fails. Production has no test sign-in; staging's App Review sign-in is off unless its two Worker secrets are set ([staging sign-in setup](staging-sign-in-setup.md#app-review-sign-in)).

Staging then gets a **browser smoke**, the last step before the same run promotes the commit: `scripts/deploy-browser-smoke.mjs` runs `tests/browser/deployed-smoke.spec.ts` in Chromium against `https://staging.fearville.app`. The home page must load without a console error; a temporary account hosts a table, a guest joins it by code in a second browser, the guest takes a seat and the table is closed. Each side must see the other within 10 seconds over the live connection: the spec blocks the table's HTTP reads and actions once that connection is open, so polling cannot stand in for it. While maintenance has paused new games it checks the refusal instead. The run has 90 seconds and one retry per test. The temporary account and any table left open are deleted whether it passes or not, and the step fails if a row of either remains.

A failed browser smoke fails the staging job, so production is not touched. The run summary names the test and the step it stopped at, and the `staging-browser-smoke` artifact holds screenshots and the console log. It holds no trace, because a trace contains session credentials and this repository is public. The smoke has no production mode. The same spec runs against the local Worker in the browser suite of every pull request that changes what a browser loads ([testing.md](testing.md#browser-smoke-suite)).

Sentry defaults to the projects `fearville-web` and `fearville-server`. Override `SENTRY_WEB_PROJECT`/`SENTRY_SERVER_PROJECT` as GitHub environment variables if needed. Store `SENTRY_AUTH_TOKEN` and `SENTRY_ORG` per environment. Browser crashes are reported to `fearville-web` under the deployed commit as release, so their stacks resolve through the maps uploaded here ([crash-reports.md](crash-reports.md)). `SENTRY_BROWSER_DSN` in `wrangler.jsonc` says where to, per environment. The Worker sends Sentry nothing: its errors stay in Workers Logs.

OAuth secrets are maintained directly in the selected Worker; deployments preserve them. Staging needs a distinct encryption key. Non-secret origin, environment and admin allowlist come from `wrangler.jsonc`.

## Production

Complete the durable-data transfer/callback/cutover prerequisites, then set the GitHub **repository variable** `PRODUCTION_CUTOVER_READY=true`. While it is set, automatic runs promote to production. Before production deploys, `scripts/verify-staging-candidate.mjs` requires staging to report this exact SHA as healthy. Production runs the same steps as staging except the browser smoke, in the same order: build, Sentry, additive migrations, `wrangler deploy`, health and sandbox smoke, then a final `/api/health` check. A failed migration stops the run before `wrangler deploy`, so the old Worker keeps serving; earlier migrations in that run stay applied, which is safe because migrations are additive. A failure after `wrangler deploy` leaves the new version live and marks the run failed with a rollback hint.

The GitHub `production` environment must have **no required reviewers**, or each automatic run waits for approval and holds the pipeline. No tag push deploys production.

Use `/api/health` to inspect build SHA, environment, D1 and the isolated infrastructure Durable Object. The health probe is a separate Durable Object from `GameTable`, which holds live tables ([realtime.md](realtime.md)).

Each deploy also updates `GameTable`: by Cloudflare's default, an active table adopts the new code within about five minutes, which can reset it and make clients reconnect ([realtime.md](realtime.md)). Batch risky merges outside game nights.

## Pausing automatic production deploys

- **Production only:** set the repository variable `PRODUCTION_AUTO_DEPLOY=false` (Settings > Secrets and variables > Actions > Variables). Staging keeps deploying on every merge; manual production dispatch and Rollback still work. Delete the variable or set it to `true` to resume; the next merge then promotes current main.
- **Everything:** disable the **Deploy** workflow (Actions > Deploy > ⋯ > Disable workflow). Nothing deploys, including manual dispatch, until it is enabled again. Rollback is a separate workflow and still works.
- **Hard stop for production:** unset `PRODUCTION_CUTOVER_READY`. This blocks every production deploy and rollback.

## Rollback

Run **Rollback** on main, choose staging or production, and optionally enter an existing Cloudflare version UUID; empty selects the previous version. Production keeps the cutover gate.

Because the next merge deploys again, a production rollback for a bad change goes: set `PRODUCTION_AUTO_DEPLOY=false`, run Rollback on production, merge a revert or fix PR (it deploys staging only), check staging, then remove the variable or dispatch Deploy for production. To roll forward to a known good SHA instead, dispatch **Deploy** with environment `production` and that SHA; it must be healthy on staging first. Rollback changes code/bindings, retains additive D1 migrations, and verifies health. Never roll back by deleting data or replaying down-migrations.

Wrangler's rollback command restores an existing version. A storage/binding deletion can make old versions incompatible, which is why migrations remain additive and old resource bindings are preserved. [Cloudflare rollback documentation](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/).

After initial staging deploy: run **Seed staging**, inspect synthetic data, deploy a second tested version, exercise **Rollback** on staging, and restore the intended current version. Staging sign-in setup is done only once both real provider sign-ins work.
