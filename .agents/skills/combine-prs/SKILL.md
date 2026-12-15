---
name: combine-prs
description: Combine several open Fearville PRs into one combined PR on current main - merge them in order, resolve conflicts, fix clashing D1 migrations, run npm run check and let CI run the full suite, and keep fixing until green. Use when asked to combine, stack or bundle open PRs so they merge (and deploy) once. Never merges, closes or pushes to the original PRs.
argument-hint: <PR numbers, or "all open PRs">
---

# Combine PRs

Combine these open PRs into one PR: $ARGUMENTS

Read [docs/agents-workflow.md](../../../docs/agents-workflow.md) first (Epics, Coding agent workflow §2 Branches and worktrees, §5 Pull requests, §6 PR outcomes) and the Rules and After pushing sections of [AGENTS.md](../../../AGENTS.md). Everything there applies, with these differences: the combined PR holds several issues and epics, and the CI attempt limit some skills use does **not** apply here (§5 below).

**A merge to `main` is a production release** ([docs/deploy-pipeline.md](../../../docs/deploy-pipeline.md)): merging the combined PR deploys every included PR, and runs their migrations, to staging and then production in one go. Never merge it yourself; it needs Art's explicit go-ahead.

Never push to, close or merge the original PRs; closing and merging is Art's call. Other agents (an implement-epic run, a rebase) may still be pushing to them. Don't run `npm test`, `npm run test:integration`, `npm run build` or `npm run test:browser` unless Art asks; CI runs the full suite on every push to a PR.

## 1. Pick the PRs

1. List the open PRs:
   ```sh
   gh api "repos/seethesy/fearville/pulls?state=open&per_page=100" --jq '.[] | "\(.number) \(.draft) \(.user.login) \(.base.ref) \(.head.ref) \(.head.sha[0:8]) \(.title)"'
   ```
   When Art named PRs, take exactly those.
2. For "all open PRs", **leave out** any PR that is waiting on something, and say why:
   - a draft, or a PR whose body, review or comments say it waits on something ("merge after #98", "do not merge yet", changes requested, a question to Art still open);
   - an issue in it that still has the `needs-decision` label or an unanswered Q in Linear;
   - Dependabot PRs and other combined PRs (they stay on their own unless Art asks);
   - a PR based on a branch other than `main` whose base PR is not in the set.
3. **Check who is still working on each branch.** A PR whose branch an agent is still pushing to (an implement-epic run in progress, a rebase promised in the body such as "I'll rebase this after #98", commits in the last few minutes) can still be combined, but record the head SHA you merged and say in the PR body that later pushes to that branch are not included. When you can't tell whether a PR is waiting on something, ask Art about that PR, by number, and go on with the clear ones.
4. **An epic PR goes in whole.** An epic is one branch and one PR ([Epics](../../../docs/agents-workflow.md#epics-one-branch-one-pr-required)): merge its head as it is, never part of it, and never split its commits across the combined PR.
5. **Order**: a PR that another PR is built on goes first (fetch both heads as in §2; `git merge-base --is-ancestor pr/<a> pr/<b>` succeeds). Then follow any merge order the PR bodies state ("merge this before #99"). Then put PRs that add migrations in the order of their migration numbers, and the rest by PR number. Put the PRs most likely to conflict with each other next to each other, so each conflict is resolved once.
6. Collect each PR's Linear lines from its body exactly as written (`Fixes FEAR-n`, `Part of FEAR-n`, `Related to FEAR-n`). Copy only those: an issue an original PR delivers only partly stays `Part of`.

## 2. Build the branch

Start from the latest `origin/main` (in a local worktree, the persistent `claude` or `codex` base fast-forwarded as [§2 Branches and worktrees](../../../docs/agents-workflow.md#2-branches-and-worktrees) says). Name the branch `claude-combine-<first PR>-<last PR>` (Codex: `codex-combine-…`). Use a hyphen, not a slash, after the prefix. A combined PR is not an issue or epic branch, so no issue key goes in the name.

For each PR, in order, merge a copy of its head:
```sh
git fetch origin "pull/<n>/head:refs/remotes/pr/<n>"
git merge --no-ff pr/<n> -m "Merge PR #<n>: <title>"
```
In a shallow clone, fetch with enough depth to reach the merge base (`--depth=200`, or `git fetch --deepen=200 origin main`), or Git reports unrelated histories.

Never rebase, squash or cherry-pick the PRs; merge them, so GitHub can mark each original as merged when the combined PR merges with a merge commit.

**Conflicts**: read both sides and keep what each PR meant to do. Never take one side wholesale (`-X ours`, `-X theirs`, `--ours`, `--theirs`) on source, tests or docs. Note every conflicted file and how you resolved it for the PR body. Then `git add <files>` and `git commit --no-edit`.
- `package.json`: keep both sides' dependency and script changes. When both sides changed dependencies, take `main`'s `package-lock.json` (or the side with the newer upgrade), then `npm install --package-lock-only --no-audit --no-fund` and check that `npm ci` succeeds.
- `worker.ts`, `wrangler.jsonc` and other shared entry points: keep both sides' wiring (headers, bindings, vars, handlers) and check that the order still does what each PR described.
- `REPO_MAP.md` and `docs/`: keep both sides' rows and rules, rewritten in place, never as "previously" notes, and with no issue keys or PR numbers. `npm run check:map` and `npm run check:refs` must pass.
- Tests changed on both sides: keep both sides' cases; a test helper whose signature changed on one side must still serve the other side's new tests.
- Generated files (`GENERATED` header, for example `lib/rite/bank-data.ts`): take either side, then regenerate once all PRs are merged; never hand-edit.
- Migrations and `drizzle/meta/`: see §3.

A merge can also be clean and still broken: one PR's code can call something another PR renamed, or a test can assume the old behaviour another PR changed. `npm run check` (§4) finds most of these; fix them in one commit after the merges, subject `Combine: <what>`, and list them in the PR body.

## 3. Migrations

Fearville's D1 migrations are SQL files in `drizzle/` (`NNNN_<name>.sql`). `wrangler d1 migrations apply` records applied migrations **by file name** and applies the rest in file-name order; the unit and integration tests apply every `drizzle/*.sql` in the same order. `drizzle/meta/_journal.json` and the snapshots are Drizzle's record for `npm run db:generate`; [docs/deploy.md](../../../docs/deploy.md) says how new migrations are numbered.

1. **Never rename or edit a migration that is already on `main`**: production has applied it by that name, and a new name would run it again.
2. A clash is two PRs adding the same number, or a PR adding a number at or below one another PR (or `main`) already uses. Keep the PR merged first at its number. Move each later clashing migration to the next free number with `git mv`; its SQL does not change. Do the same when a later migration depends on an earlier one (it alters a table the other creates) and file-name order would run it first.
3. When a PR states it still owes a journal entry or snapshot (for example "I'll add the journal entry after #98 merges"), add it in the combined branch: run `npm run db:generate` after all merges. On an unchanged schema it must report no changes and write no file; if it writes a migration, the PRs' SQL and `db/schema.ts` disagree, so fix the cause rather than committing a generated migration.
4. In `_journal.json`, keep one entry per migration file, in number order, with `when` increasing. Keep each snapshot's `id`; its `prevId` is the id of the snapshot before it.
5. Grep `tests/`, `docs/`, `scripts/` and `lib/` for each moved file's old name and tag, and update every hit.
6. Every migration stays additive (AGENTS.md Rules). List each one in the PR body with what it does, since merging runs them on production.

## 4. Check, push, open the PR

1. `npm run check` must pass on the combined tree. Fix failures in a `Combine:` commit (§2).
2. Push once (`git push -u origin <branch>`; in a shallow cloud clone add `-c push.negotiate=true`) and open the PR ready for review, targeting `main`. Title: `Combine PRs #a, #b, …: <short theme>`, with no issue keys in the title. Body (cloud sessions put their attribution lines first):
   ```markdown
   Fixes FEAR-123
   Part of FEAR-n
   …

   ## Summary
   One PR holding #a, #b, …, merged onto `main` (<short sha>) in this order. Each original PR keeps its own acceptance criteria, tests and manual checks; nothing changed beyond the merge fixes below.

   | Order | PR | Head merged | Issues |
   |---|---|---|---|
   | 1 | #91 <short title> | `752b0bf` | FEAR-123, FEAR-n |

   **Not included:** #nn (<why it waits>).

   ## Merge fixes
   - **Migrations:** <old → new numbers, journal and snapshots, files updated>
   - **<file>:** <what each side kept>

   ## Release
   - Migrations this merge runs on staging and production: <list, each with what it does>.
   - Manual checks the original PRs leave for after deploy: <list, by PR>.

   ## Tests
   - `npm run check` passed on the combined branch.
   - CI (`check`, `integration`, `browser` when it runs): <run link and result>.

   ## Follow-ups
   - Merge with "Create a merge commit" so GitHub marks #a, #b, … as merged; close any of them that still shows open.
   - A later push to an original PR's branch is not in this PR; re-combine or merge it separately.
   ```
3. Every push to the PR runs the full CI suite (`check` and `integration`, required; `browser` when UI files change). Subscribe to the PR's activity in a cloud thread to hear when it ends. CI may push a formatting commit to the branch: pull it before you push again.

## 5. Fix until green

1. On a failure, read it compactly (AGENTS.md After pushing): the run's job summary, then the failed job's log (`gh run view <run-id> --log-failed`, or `gh api repos/seethesy/fearville/actions/jobs/<job id>/logs | tail -200` where only `gh api` works).
2. Fix every failure in one commit where you can, run `npm run check`, push once, and wait for CI again.
3. Repeat until `check` and `integration` pass on the PR's latest commit. **There is no attempt limit for a combined PR**: keep fixing. A test that failed and passed on its retry is flaky, not failing; name it in the PR body.
4. A test that also fails on `main`'s latest CI run, or that an original PR already reports as failing on `main`, is not caused by the combination: say so in the PR body with the run link, and fix it here only when the fix is clear and small.
5. Stop and ask Art only when a fix needs a product decision, or would change what one of the original PRs meant to deliver.

## 6. Report

When CI is green, send Art: the PR link; the PRs included, in order, with the head SHA merged and their issues; the PRs left out and why; migrations renumbered and conflicts fixed; the CI run link; the migrations and manual checks the merge brings to production; and the original PRs to close after the merge (a merge commit marks them as merged). Say plainly that merging deploys everything to production.

Never close the original PRs yourself, even when the combined PR is open and green; ask Art. After Art merges the combined PR, the original branches can be deleted: every commit in them is in `main`.
