# Combining PRs in Fearville

A merge to `main` runs migrations and releases the combined change through staging to production. Say so in the PR and handoff. Never deploy or merge.

- Follow `docs/agents-workflow.md` for the synchronized agent base. Use `claude-combine-<first>-<last>` or `codex-combine-<first>-<last>` without issue keys. Preserve each original `Fixes`, `Part of` and `Related to` line with its meaning intact.
- Check `worker.ts` and `wrangler.jsonc` for both branches' headers, bindings, variables and handlers. Keep all applicable `REPO_MAP.md` rows and current rules. Regenerate outputs marked GENERATED through their documented generators. For dependency collisions keep both package changes, reconcile from the target lockfile or newer compatible upgrade, run `npm install --package-lock-only --no-audit --no-fund` and verify `npm ci`.

## Renumber clashing migrations

Read `docs/deploy.md`. D1 tracks migration file names. Keep every existing target migration fixed. Preserve additive changes only.

1. Keep the first new migration at its number when available. Move later colliding or out-of-order unpublished `drizzle/NNNN_<name>.sql` files to the next free number using `git mv` without editing the SQL.
2. Reconcile the corresponding `drizzle/meta/_journal.json` entries and snapshots. Keep one entry per migration, increasing timestamps, correct tags and indices, stable snapshot IDs and each snapshot's preceding ID. Preserve documented historical exceptions. Regenerate missing metadata following the deployment guide.
3. Update old filenames and tags under tests, docs, scripts and lib. Run `npm run check:migrations`. On a reconciled schema, `npm run db:generate` should produce no new migration. Investigate differences with `db/schema.ts` before proceeding. Never commit duplicate generated SQL.

## Review and validation

Run `npm run check` before committing. Use `Combine: <summary>` for additional integration fixes. Follow local test restrictions in `AGENTS.md`. For a shallow cloud push, use `git -c push.negotiate=true push -u origin <branch>`.

Use `Combine PRs <numbers>: <theme>` without tracker keys in the title. List each migration with its production effect and original post-deploy checks. Put any required cloud attribution first. Monitor the latest head after formatter pushes. Check the repo map, check, integration, browser and other applicable CI jobs. Verify conditional skips against the workflow. Use job summaries and failed log excerpts only. Report retries and baseline failures. Leave the originals and their branches intact.
