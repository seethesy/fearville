# Hosting and deploys

Fearville builds for Art's own Cloudflare account `wrangler.jsonc` defines the `fearville-staging` Worker at staging.fearville.app (FEAR-105) and the `fearville-production` Worker at fearville.app, each with its own D1 database (`DB`) and a `GameTable` Durable Object per table ([realtime.md](realtime.md)). Deploys run only in GitHub Actions (FEAR-107). Every merge to `main` whose CI passes deploys staging and then, with no manual approval, production, while the `PRODUCTION_CUTOVER_READY` repository variable is set ([deploy-pipeline.md](deploy-pipeline.md)). Google/Apple secrets are set directly on each Worker; see [account-setup.md](account-setup.md).

Art's own Cloudflare account with a GameTable Durable Object per table (epic FEAR-78), a staging server at staging.fearville.app (FEAR-105), and deploys that run only in GitHub Actions: staging, then production, on every merge to `main` (FEAR-107). A merge is a production release.

## Rules

Own-account build configuration and durable-data transfer are documented in [cloudflare-deploy.md](cloudflare-deploy.md), supplied by FEAR-83. Preserve branch protection (required `check` and `integration`). The production environment has no required reviewers: green CI on `main` is the release gate. To pause production releases or roll back, see [deploy-pipeline.md](deploy-pipeline.md#pausing-automatic-production-deploys).

- Agents and local machines never deploy. Deploys run in CI only.
- Build and deploy only with `CLOUDFLARE_ENV` / `--env` set to `staging` or `production`. The top-level `wrangler.jsonc` vars mark the default build as `ENVIRONMENT=local`, which enables the staging tools; a deployed Worker with a missing or unknown `ENVIRONMENT` refuses them (FEAR-12).
- Migrations in `drizzle/` are **additive only** (new tables, new nullable columns). A destructive change needs two deploys: first stop reading/writing the old field, then remove it in a later release.
- `npm run build` produces `dist/`; don't commit it.
