# Hosting and deploys

Fearville builds for Art's own Cloudflare account `wrangler.jsonc` defines the `fearville-staging` Worker at staging.fearville.app and the `fearville-production` Worker at fearville.app, each with its own D1 database (`DB`) and a `GameTable` Durable Object per table ([realtime.md](realtime.md)). Deploys run only in GitHub Actions. Every merge to `main` whose CI passes, the browser suite included when the merge changes something it covers, deploys staging and then, with no manual approval, production, while the `PRODUCTION_CUTOVER_READY` repository variable is set ([deploy-pipeline.md](deploy-pipeline.md)). Google/Apple secrets are set directly on each Worker; see [account-setup.md](account-setup.md).

Art's own Cloudflare account with a GameTable Durable Object per table, a staging server at staging.fearville.app, and deploys that run only in GitHub Actions: staging, then production, on every merge to `main`. A merge is a production release.

## Rules

Own-account build configuration and durable-data transfer are documented in [cloudflare-deploy.md](cloudflare-deploy.md). Preserve branch protection (required `check` and `integration`). The production environment has no required reviewers: green CI on `main` (`check`, `integration`, and `browser` unless it had nothing to test) is the release gate ([what gates a deploy](deploy-pipeline.md#what-gates-a-deploy)). A UI change starts deploying about 6 to 8 minutes after the merge, any other about 3. To pause production releases or roll back, see [deploy-pipeline.md](deploy-pipeline.md#pausing-automatic-production-deploys).

- Agents and local machines never deploy. Deploys run in CI only.
- Build and deploy only with `CLOUDFLARE_ENV` / `--env` set to `staging` or `production`. The top-level `wrangler.jsonc` vars mark the default build as `ENVIRONMENT=local`, which enables the staging tools; a deployed Worker with a missing or unknown `ENVIRONMENT` refuses them.
- Migrations in `drizzle/` are **additive only** (new tables, new nullable columns). A destructive change needs two deploys: first stop reading/writing the old field, then remove it in a later release.
- Table view and API fields are additive too, because phones keep pages from before a deploy open. To rename or remove a field, or change its type, stop using it in one release and keep sending it as it was; drop it in a later one. For the table views `tests/view-fields.test.ts` holds this ([testing.md](testing.md#view-fields)).
- `npm run build` produces `dist/`; don't commit it.
- A release with changes players will notice adds a What's new entry at the top of `lib/tutorials/whats-new-entries.ts` in the same PR (date and a few plain-language points; see [features.md](features.md#whats-new)). Players see an unread dot on Help after the deploy.

## Creating a migration

Wrangler applies the files in `drizzle/` in file-name order and records each
applied file by name, so a migration's number decides when it runs and its name
must never change once it has reached staging or production. Never rename or
edit an applied SQL file.

- Never create or number a migration file by hand. Let Drizzle number it from
  `drizzle/meta/_journal.json` (last entry's `idx` + 1, zero-padded to four
  digits):
  - Schema change: edit `db/schema.ts`, then `npm run db:generate -- --name <short_name>`.
  - SQL the schema can't express (triggers, CHECKs, data rows):
    `npm run db:generate -- --custom --name <short_name>`, then write the SQL
    into the empty file it creates.
- Commit the SQL file together with its journal entry and `drizzle/meta/<n>_snapshot.json`.
  Every SQL file has exactly one journal entry; `npm run db:generate` on an
  unchanged schema must report "No schema changes".
- If another branch merged a migration with the same number first, delete your
  SQL file, journal entry and snapshot, rebase, and generate again.
- `0014_*` and `0016_*` each appear twice and `0017`–`0018` are unused.
  Those files stay as they are; the journal lists them in file-name order.
  `npm run check:migrations` (part of `npm run check` and CI) fails when any
  other number is used by two files.
- The same command reads the SQL and fails on `DROP TABLE`, `DROP COLUMN`,
  `ALTER TABLE ... RENAME` of a table or a column, `DELETE FROM`, a table
  rebuild (a `__new_` table renamed over the old one, which is how the
  generator changes a column) and `ADD COLUMN ... NOT NULL` without a
  `DEFAULT`. Trigger bodies and `UPDATE` are not judged.
- A deliberate destructive step, the second deploy of the rule above, starts
  its file with the line `-- destructive: <reason>`. The check then passes and
  prints the file, its statements and the reason for the reviewer.
