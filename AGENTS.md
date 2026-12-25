# AGENTS.md

Guide for coding agents (Codex, Claude Code). Read this instead of README.md.
Spend tokens on code: CI tests and deploys, so don't explore beyond the files
a ticket names.

Work is tracked as Linear issues (`FEAR-123`). Before implementing one, read and
follow [docs/agents-workflow.md](docs/agents-workflow.md): branches, worktrees,
PRs and issue statuses.

## Architecture

Fearville is a companion app for an in-person social deduction game: a
Storyteller runs the table and 5–20 players (per-script cap) use phones. One server-authoritative
backend: a Cloudflare Worker (vinext, React server components) with D1
(`DB`, schema in `db/schema.ts`, migrations in `drizzle/`). Each live table is a
`GameTable` Durable Object (`lib/game/table-object/`) with a D1 compatibility
projection; clients hold a WebSocket (`/api/table/socket`), fall back to
polling `/api/game`, and post actions. The iOS Capacitor shell (`mobile/ios/`)
loads the hosted web UI; there is no Android shell yet. Details: [docs/architecture.md](docs/architecture.md).

## Finding context

[REPO_MAP.md](REPO_MAP.md) is the canonical map: features, shared
capabilities, docs and tests, plus folder layouts behind each entry file.

- For implementation or audit tasks, start from the map row for the task or
  the doc links the ticket supplies. Read only the feature, shared-module and
  architecture docs that apply. Don't load all of `docs/`.
- Verify doc claims against current code, types and tests; code wins. Record a
  conflict in the doc rather than changing code to match it.
- Reuse the shared implementations listed in the map
  ([docs/server-foundations.md](docs/server-foundations.md)) instead of
  writing new auth, response, rate-limit or flag code.
- Find consumers with a search for the export name; imports miss runtime
  wiring such as Durable Object calls and `isHof(g)` branches.
- For frontend work, read the rows of
  [docs/design-standards.md](docs/design-standards.md) that apply before the
  feature's own files (see [Rules](#rules)).

### Keeping docs current

Update docs in the same change as the behaviour they describe.

| Change                                                                                        | Update                                                                                                  |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| New, removed or moved folder, route or API                                                    | `REPO_MAP.md` row and affected links (`npm run check:map` fails until the folder appears)               |
| Changed game rule or player-facing behaviour                                                  | [docs/features.md](docs/features.md) or the feature's doc                                               |
| New or changed visual convention, shared UI component, navigation pattern or design exclusion | [docs/design-standards.md](docs/design-standards.md)                                                    |
| Changed shared helper contract                                                                | [docs/server-foundations.md](docs/server-foundations.md); consumer docs only if their behaviour changes |
| New architecture constraint, binding or data owner                                            | [docs/architecture.md](docs/architecture.md)                                                            |
| Internal refactor with no path or contract change                                             | Usually none                                                                                            |

## Commands

- `npm run check`: formats the files you changed, then lint (which reports type errors) + the unit tests your change can affect + repo map check + tracker reference check + color check + migration check. **Run this before committing**, and commit the files its `format` line names.
- While working, run only the test files for the code you are changing: `npm run test:unit -- tests/rite.test.ts`. CI runs everything else on the pull request: the full type check (`npm run typecheck`), every unit test, the integration suites, the table object tests, the component tests and the browser suite.
- `npm run check -- --full` runs every fast-tier unit test instead of only the affected ones; you rarely need it. Tests whose name ends with `[slow]` are the slow tier. **Don't run** the slow tier (`npm run test:unit -- --slow` or `--all`) unless the issue names one of its files or the user asks ([docs/testing.md](docs/testing.md#unit-tests)).
- `npm run test:components -- role-picker`: one component's tests in a real browser, in a few seconds and with no app running. Run a component's file (`tests/components/`) when you change that component, not the whole tier; `npm run check` does not run them. Where Playwright's own Chromium is missing, set `PW_CHROMIUM_EXECUTABLE` ([docs/testing.md](docs/testing.md#component-tests)).
- `npm run test:table-object -- alarm`: one file of the live table object's tests (`tests/table-object/`), inside the Workers runtime. Run the file that covers what you change in `lib/game/table-object/`; `npm run check` does not run them ([docs/testing.md](docs/testing.md#table-object-tests)).
- `npm run check:map`: repo map paths, links and folder coverage only (fast; run after doc-only changes).
- `npm run check:refs`: no Linear keys in tracked files (fast; run after doc-only changes).
- `npm run check:colors`: every color in `app/`, `components/` and `hooks/` is a token from `app/styles/tokens.css` (fast; pass file paths to check only those).
- `npm run check:migrations`: no two files in `drizzle/` share a number, and none drops, renames, rebuilds or deletes (fast; run after adding a migration). The second release of a removal marks its file with a first line `-- destructive: <reason>` ([docs/deploy.md](docs/deploy.md#creating-a-migration)).
- **Don't run** `npm test`, `npm run test:integration`, `npm run test:browser`, `npm run build` or the dev server unless the issue or the user asks. CI does it.
- Don't run `npm run format` on the whole repo. `npm run check` formats the files you changed.

## Rules

- One Git branch per Linear issue, named and based as [docs/agents-workflow.md](docs/agents-workflow.md#2-branches-and-worktrees) says. A batch (issues whose titles share a `batch-<slug>` prefix) and an epic (Linear project) are the exceptions: one branch and one PR for all their issues ([Batches, epics and labels](docs/agents-workflow.md#batches-epics-and-labels)). Open a PR; don't commit to `main`.
- **Never deploy, never run mobile builds (`xcodebuild`, Gradle), never edit secret values or credential files.** Non-secret `.env.example` documentation may be updated for a ticket.
- **A merge to `main` is a production release.** CI deploys every green main commit to staging, then production, with no manual approval ([docs/deploy-pipeline.md](docs/deploy-pipeline.md)). Merge only what is ready for players.
- Migrations are additive only (new tables, nullable columns). A destructive change needs two releases; see [docs/deploy.md](docs/deploy.md).
- API and view-model changes are additive: add optional fields; never rename or remove a field in the same release. `tests/view-fields.test.ts` fails when a table view loses a field, changes its type or gains one; add a new field to its snapshot with `node --experimental-strip-types scripts/generate-view-fields.mjs` ([docs/testing.md](docs/testing.md#view-fields)).
- **Hidden information** (roles, alignments, night actions, notes, private messages, tokens) never goes into another player's view, push payloads, logs, or error reports. `lib/game/view.ts` builds each player's view.
- **Frontend code follows [docs/design-standards.md](docs/design-standards.md).** Before writing or changing anything a player, Storyteller or guest sees (pages and CSS under `app/`, `components/`, UI hooks in `hooks/`), read the rows that apply and follow them: tokens and classes to use, components to reuse, navigation, states, accessibility and the explicit exclusions.
- Rate-limit new write endpoints with `limited()` from `lib/http.ts`.
- Generated files carry a `GENERATED` header. Regenerate them; never hand-edit.
- Keep changes scoped to the ticket. Tickets list likely files; start there. A new role, card, dialog or calculation gets its own function or component, and taking out the part a ticket extends belongs to that ticket.
- **Functions stay under 60 branches and 400 lines** in `app/`, `components/`, `hooks/` and `lib/`; lint fails on a larger one and names it. A function already past a limit has its own number in `.oxlintrc.json` (`overrides`, one entry per file). When yours reaches the limit, take a part out. Raise a file's number only when taking a part out would make the code worse, with the reason in the comment beside it, and never raise the shared limit or cover a folder. The pull request that makes such a function smaller lowers its number, or removes the entry once the function is under the shared limit.
- **No tracker keys or history in the tree.** Code, comments, tests, docs, skills and config never name Linear issues or projects (`FEAR-123`, `P-FEAR-123`), epic or batch names (the `epic-*` and `batch-*` title prefixes), PR numbers, or decision records, and never narrate history ("added in", "formerly", "since the X change", dated change notes). Say what the code does and why, as it stands now. Tracker links go only in Linear, commit messages and PR bodies. `npm run check:refs` (part of `npm run check` and CI) fails on any key except the `FEAR-123` placeholder. User-facing What's new entries are content, not history, and stay.

## After pushing

Read CI results compactly: `gh pr checks <pr>`, then for a failure
`gh run view <run-id> --log-failed` or the run's job summary. Don't open full logs.

## Do not read

These are generated, binary, vendored or build output. Don't open or search them:
`node_modules/`, `dist/`, `.next/`, `.vinext/`, `.wrangler/`, `outputs/`, `work/`,
`package-lock.json`, `*.tsbuildinfo`, `lib/rite/bank-data.ts` (generated, ~50 KB;
`node --experimental-strip-types scripts/generate-rite-bank.mjs`),
`drizzle/meta/`, `docs/design/*.png`,
`docs/design/*.svg`, `artifacts/`, `Claude outputs/`, `public/*.png`, `public/fonts/`.

Screenshots in `artifacts/` and `Claude outputs/` are local-only and ignored by
Git. Preserve local copies before pulling the housekeeping change; the original
authoring checkout retains them. Do not commit generated screenshots again.
