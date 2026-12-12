# Repository Map

Where things live in Fearville. Read the row for your task, then only the
linked files. Behaviour and rationale live in the linked docs, not here.
`npm run check:map` verifies every path and link on this page.

## Start here

- Agent rules: [AGENTS.md](AGENTS.md). Humans: [README.md](README.md).
- Agent skills (create-issues, implement-epic, combine-prs, audits): `.agents/skills/`
  (`.claude/skills` links there); when to use which:
  [docs/agents-workflow.md](docs/agents-workflow.md).
- How the system fits together: [docs/architecture.md](docs/architecture.md).
- Commands and test selection: [docs/testing.md](docs/testing.md); local run:
  [docs/setup.md](docs/setup.md).

## System layout

| Path | Responsibility |
|---|---|
| `worker.ts` | Worker entry: special routes, Durable Object exports, vinext handler |
| `app/` | Pages (`page.tsx` per route), `app/robots.txt/` route, and global CSS entries (`globals.css`, `hub.css`, `rite.css`, `admin.css`; parts in `app/styles/`) |
| `app/api/` | HTTP APIs, one `route.ts` per endpoint |
| `components/` | React UI; `components/ui/` holds shadcn primitives |
| `hooks/` | Shared React hooks (table socket/actions, lifecycle, keep-awake) |
| `lib/` | Domain and server logic, one folder per domain below |
| `db/` | D1 accessor (`db/index.ts`) and Drizzle schema (`db/schema.ts`) |
| `drizzle/` | Numbered additive SQL migrations |
| `tests/` | `*.test.ts` unit (node:test), `*-integration.mjs` HTTP suites, `browser/` Playwright smoke suite (`playwright.config.ts`) |
| `scripts/` | Check/test runners, generators, deploy and staging tooling |
| `mobile/` | Capacitor iOS shell, native plugins, offline assets |
| `public/` | Static branding, fonts, illustrations, Rite art |
| `.github/workflows/` | CI, deploy, rollback, staging seed, load test, iOS shell validation, weekly dependency audit. Actions are pinned to commit hashes (tag in a comment) |
| `package.json`, `vite.config.ts` | Commands and dependencies; Worker build |
| `wrangler.jsonc`, `wrangler.local.json` | Own-account environments (FEAR-83); local D1 binding |
| `.openai/` | Earlier Sites hosting identity (unused; see [hosting history](docs/architecture.md#hosting-history)) |
| `docs/` | Project documentation (indexed below) |

## Feature index

| Feature | Entry points / source | Docs | Related | Tests |
|---|---|---|---|---|
| Live table and game engine | `app/table/page.tsx`, `app/table/page/`, `app/api/game/`, `app/api/session/`, `app/api/table/`, `lib/game/` | [game-engine](docs/game-engine.md), [features](docs/features.md), [realtime](docs/realtime.md) | `components/table-*.tsx`, `components/session-recap/`, `hooks/use-table-socket.ts` | `tests/engine.test.ts`, `tests/voting.test.ts`, `tests/integration.mjs` |
| Scripts: Horrors of Fearville, Holy Moon and Stars | `lib/game/hof.ts`, `lib/game/hms.ts`, `lib/game/hof-view.ts`, `lib/game/hms-view.ts` | [features](docs/features.md#horrors-of-fearville), [game-engine](docs/game-engine.md) | `lib/game/types/` (roles, night orders), `lib/game/hof/strength.ts` + `components/team-strength.tsx` (Storyteller strength bars), `lib/game/hof/presets.ts` + `components/role-presets.tsx` (role presets, FEAR-64) | `tests/hof.test.ts`, `tests/hms.test.ts`, `tests/strength.test.ts`, `tests/presets.test.ts`, `tests/presets-integration.mjs`, `tests/hof-integration.mjs` |
| Night Rite (team puzzles) | `lib/rite/`, `components/rite/`, `app/api/rite/`, `app/rite.css` | [night-rite](docs/night-rite.md), [night-rite-art](docs/night-rite-art.md), [v2 design](docs/design/night-rite-v2-design.md) | `lib/game/engine/execute.ts` (`riteAction`) | `tests/rite.test.ts`, `tests/rite-integration.mjs` |
| Puzzle Room (standalone puzzle arcade) | `app/puzzles/`, `app/api/puzzles/`, `components/puzzles/`, `app/api/admin/puzzles/` | [night-rite](docs/night-rite.md#standalone-play-and-tuning) | `lib/rite/generation-store.ts`, `lib/rite/generation-settings.ts` | `tests/rite-generation-*.test.ts` |
| Accounts and sign-in | `lib/accounts/`, `app/api/accounts/`, `app/account/`, `app/delete-account/` | [account-setup](docs/account-setup.md), [server-foundations](docs/server-foundations.md#account-sessions) | `components/account-panel.tsx` | `tests/accounts.test.ts`, `tests/account-deletion*.ts`, `tests/accounts-integration.mjs` |
| Social: friends, invites, profiles, stats, ranked, ratings, reports | `lib/social/`, `app/api/social/`, `app/api/reports/`, `app/friends/`, `app/profile/`, `app/stats/` | [social-system](docs/social-system.md) | `components/social/` | `tests/social.test.ts`, `tests/progression.test.ts`, `tests/moderation.test.ts`, `tests/social-integration.mjs` |
| Tutorials and help, What's new | `lib/tutorials/`, `components/tutorials/`, `app/api/tutorials/` | [features](docs/features.md#tutorials-and-help), [what's new](docs/features.md#whats-new), [tutorials-qa](docs/tutorials-qa.md) | `lib/tutorials/content/`, `lib/tutorials/whats-new-entries.ts` (release notes) | `tests/tutorials.test.ts`, `tests/tutorials-qa.test.ts`, `tests/whats-new.test.ts` |
| Rules, roles and glossary | `app/rules/`, `components/rules-reference.tsx`, `lib/game/glossary.ts`, `lib/game/role-tips.ts` | [features](docs/features.md#session-behavior) | `components/glossary-text.tsx`, `components/hub/rules-browser.tsx` | `tests/glossary.test.ts` |
| Trust economy, wallet, shop | `lib/trust/`, `app/wallet/`, `app/shop/`, `app/api/wallet/` | [trust-economy](docs/trust-economy.md) | `components/trust-balance.tsx`, `lib/trust/catalog.ts` (cosmetics) | `tests/trust-*.test.ts` |
| Admin console | `lib/admin/`, `components/admin/`, `app/api/admin/`, `app/admin.css` (shell shown from `app/layout.tsx`) | [admin-runbook](docs/admin-runbook.md) | `lib/accounts/service.ts` (admin view) | `tests/admin.test.ts`, `tests/admin-browse.test.ts`, `tests/admin-integration.mjs` |
| Remote switches | `lib/flags/`, `app/api/flags/`, `components/remote-switches.tsx`, `components/admin/switches.tsx` | [admin-runbook](docs/admin-runbook.md#remote-switches-fear-122), [server-foundations](docs/server-foundations.md#runtime-environment-and-remote-switches) | `lib/flags/game.ts` | `tests/flags.test.ts`, `tests/switches-integration.mjs` |
| Official UI text (wiki editing) | `lib/ui-text/`, `app/api/ui-text/`, `components/ui-text.tsx`, `components/text-context.tsx` | [ui-text](docs/ui-text.md), [audit](docs/content-review/ui-text-audit.md) | `components/admin/text-catalog.tsx`, `scripts/audit-ui-text.mjs` | `tests/ui-text-wiki.test.ts` |
| Feedback forms | `lib/feedback/`, `components/feedback/`, `app/api/feedback/` | [feedback-forms](docs/feedback-forms.md) | `components/admin/feedback.tsx` | `tests/feedback*.test.ts`, `tests/feedback-integration.mjs` |
| Hub shell, settings, navigation | `app/page.tsx`, `app/layout.tsx`, `app/not-found.tsx`, `components/hub/`, `app/hub.css` | [features](docs/features.md#account-hub-and-responsive-navigation) | — | `tests/hub-integration.mjs` |
| Staging and UI review fixtures | `lib/staging/`, `app/staging/`, `app/api/staging/`, `components/staging/` | [staging](docs/staging.md), [route-map](docs/ui-review/route-map.md) | `scripts/seed-staging.mjs`, `lib/staging/role-set.ts` (fixed test role sets) | `tests/staging-fixtures.test.ts`, `tests/staging-seed.test.ts` |
| iOS shell and native bridges | `mobile/`, `lib/native/`, `lib/mobile/`, `components/native-shell.tsx` | [mobile](docs/mobile.md), [mobile/README](mobile/README.md), [decision](docs/mobile-shell-decision.md) | `.github/workflows/mobile-ios.yml` | `tests/native-bridge.test.ts`, `tests/apple-association.test.ts`, `mobile/tests/` |
| Privacy and legal pages | `app/privacy/`, `app/terms/` | [privacy-data-inventory](docs/privacy-data-inventory.md) | — | Not identified |
| Health and environment probe | `app/api/health/`, `lib/runtime/` | [deploy-pipeline](docs/deploy-pipeline.md) | `lib/runtime/probe.ts` | `tests/health-integration.mjs`, `tests/runtime-config.test.ts` |
| Sound cues | `components/hub/audio.ts` | [sfx-events](docs/audio/sfx-events.md) (proposal) | — | Not identified |

## Shared capability index

| Capability | Canonical implementation | Documentation | Usage / reference |
|---|---|---|---|
| Table credentials (`authMember`, `auth`) | `lib/game/store.ts` | [server-foundations](docs/server-foundations.md#table-credentials) | `app/api/game/route.ts` |
| JSON and error responses, origin check, credential readers (`json`, `errorResponse`, `checkOrigin`, `hash`, `tokenOf`, `readCookie`) | `lib/http.ts` → `lib/http/` | [server-foundations](docs/server-foundations.md#http-helpers) | `app/api/game/route.ts` |
| Rate limiting (`limited`, `limitedBy`, `limitTableAction`) | `lib/http.ts` → `lib/http/rate-limit.ts`; table actions in `lib/game/store.ts` | [server-foundations](docs/server-foundations.md#rate-limiting) | `app/api/session/route.ts` |
| Account sessions (`accountAuth`) | `lib/accounts/service.ts` | [server-foundations](docs/server-foundations.md#account-sessions) | `app/api/wallet/route.ts` |
| Live table access (`table(code)`) | `lib/game/table-client.ts`, `lib/game/table-object/` | [realtime](docs/realtime.md), [architecture](docs/architecture.md) | `app/api/game/route.ts` |
| Per-player view (hidden-info filter) | `lib/game/view.ts`, `lib/game/visible-view.ts` | [game-engine](docs/game-engine.md#behavior-and-invariants) | `lib/game/table-object/sockets.ts`; leak test `tests/hidden-info-leak.test.ts` |
| D1 access and schema | `db/index.ts`, `db/schema.ts`, `drizzle/` | [server-foundations](docs/server-foundations.md#database-access), [deploy](docs/deploy.md) | `lib/social/friends.ts` |
| Runtime environment | `lib/runtime/config.ts` | [server-foundations](docs/server-foundations.md#runtime-environment-and-remote-switches) | `worker.ts` |
| Official text registry | `lib/ui-text/registry.ts` | [ui-text](docs/ui-text.md) | `components/ui-text.tsx` |
| UI primitives | `components/ui/` (shadcn; `components.json`) | Not documented (standard shadcn) | `components/table-dawn.tsx` |
| Bubble picker (player and role picks for any `select` Field; team colours for the Storyteller, `neutral` mode for players) | `components/bubble-picker.tsx`, `components/bubble-picker-model.ts`, `app/styles/bubble-picker.css` | [features](docs/features.md#horrors-of-fearville) | `app/table/page/fields.tsx`, `app/table/page/seats.tsx`; `tests/bubble-picker.test.ts`, `tests/browser/storyteller-bubbles.spec.ts` |
| Markdown and glossary text | `components/markdown-text.tsx`, `components/glossary-text.tsx` | — | `components/ui-text.tsx`, `components/role-text.tsx` |
| Class names helper (`cn`) | `lib/utils.ts` | — | `components/ui/` |

## Architecture and cross-feature workflows

| Concern / workflow | Documentation |
|---|---|
| System overview, data ownership, constraints | [docs/architecture.md](docs/architecture.md) |
| Live table backend, alarms, retention | [docs/realtime.md](docs/realtime.md) |
| Deploys, migrations, rollback | [docs/deploy.md](docs/deploy.md), [docs/deploy-pipeline.md](docs/deploy-pipeline.md), [docs/cloudflare-deploy.md](docs/cloudflare-deploy.md) |
| Staging environment and sign-in | [docs/staging.md](docs/staging.md), [docs/staging-sign-in-setup.md](docs/staging-sign-in-setup.md) |
| Load testing a staging table | [docs/table-load.md](docs/table-load.md) |
| Personal data collected | [docs/privacy-data-inventory.md](docs/privacy-data-inventory.md) |
| UI review checklist | [docs/ui-review/template.md](docs/ui-review/template.md) |
| Design references | [docs/design/README.md](docs/design/README.md) |

## Tooling and validation

- `npm run check`: typecheck, lint, unit tests and this map's validator.
- `npm run check:map`: only the map validator (`scripts/check-repo-map.mjs`):
  links and backticked paths in this file, AGENTS.md, README.md and `docs/`
  resolve, and every folder under `lib/`, `app/`, `app/api/` and
  `components/` appears on this page. CI runs it on every pull request.
- One unit file: `npm run test:unit -- tests/<name>.test.ts`. Integration
  suites and the browser smoke suite (`npm run test:browser`) run in CI
  ([docs/testing.md](docs/testing.md)).
- Generated files (do not hand-edit): `lib/rite/bank-data.ts`
  (`scripts/generate-rite-bank.mjs`), `lib/rite/art-assets.ts`
  (`scripts/import-rite-art.mjs`; [night-rite-art](docs/night-rite-art.md#regenerating-exports)),
  [docs/content-review/ui-text-audit.md](docs/content-review/ui-text-audit.md)
  (`scripts/audit-ui-text.mjs`).

## Module notes

Folder layouts behind the entry files above. Entry files re-export their
folder, so import from the entry.

- `lib/game/`
  - `engine.ts` (`execute`) → `engine/`: shared helpers, lifecycle, voting, ballots, phases, seats, setup, status and execution.
  - `view.ts` → `view/`: fields, host phase/seat controls, shared controls and player view. Never leak hidden info.
  - `hof.ts` (Horrors of Fearville, default script) → `hof/`: shared helpers, setup, night resolution, death/dawn/win handling, actions and votes (Succubus, Magistrate, Juror; FEAR-42). `hof-view.ts` → `hof-view/`: field helpers, night/death fields, script controls.
  - `hms.ts` (shared queued night engine) → `hms/`: helpers, tasks, choices, setup, night, suggestions, resolution/abilities, deaths, dawn and actions. `hms-view.ts` → `hms-view/`: field helpers, night fields, death and script controls.
  - `types.ts` → `types/`: role catalogs, setup/counts, night orders, state/factories.
  - `table-object.ts` (Durable Object) → `table-object/`: host class, typed context, storage/authentication, persistence, actions, socket handlers.
  - `store.ts`: table credentials (`authMember`, `auth`), table-action limit (`limitTableAction`), D1 reads/writes. `saved-state.ts`: older saved tables.
  - `lobby.ts`, `join.ts`, `membership.ts`, `sandbox.ts`: lobby, joining, seats, sandbox tables. `winner.ts`: game-end winner label and the sentence every screen shows. `scoped-update.ts`, `concurrency.ts`: concurrent writes.
- `lib/rite/`
  - `types.ts`: `DEFAULT_CONFIG` (opening night, `lockSeconds`, `windowSeconds` = puzzle window, threshold) and patterns.
  - `engine.ts` → `engine/`: setup/configuration, night dealing and turn order/handoff (`nextTurn`), lifecycle/deadlines, actions (`riteAction`).
  - `view.ts`: player view of a puzzle. Patterns: `board.ts` (Escape Fearville), `grid.ts` (The Sphinx's Riddles), `ritual.ts` (Ritual of Divination), `lab.ts` (Alchemist's Laboratory).
  - `grid.ts` → `grid/`: vocabulary, solver, difficulty, prose, clue makers, generation/validation. `bank.ts` reads generated `bank-data.ts`.
- `lib/http.ts` → `http/`: `response.ts` (`json`, `errorResponse`, `checkOrigin`; no imports), `credentials.ts` (`hash`, `tokenOf`, `readCookie`, `cookieName`; no imports), `rate-count.ts` (`countAttempt`; database passed in), `rate-limit.ts` (`limited`, `limitedBy`; imports `db/` only). Never import a `lib/<domain>/` folder here (`tests/http-imports.test.ts`).
- `lib/admin/service.ts` → `service/`: audit/transactions, text, accounts, lobby plans, commands.
- `lib/tutorials/content.ts` → `content/`: walkthroughs, help sections, Rite guides, host tour/sections, lookup.
- `components/rite/night-rite.tsx` → `night-rite/`: shell, setup, pattern controls, host vigil. `components/rite/art.tsx` → `art/`: one module per pattern.
- `components/session-recap.tsx` → `session-recap/`: shared formatting, finish popup, player details, history.
- CSS: `app/globals.css` holds the global rules itself (base UI, control room, social/phone layout, navigation, portraits/cosmetics, finishers, recaps, glossary, tutorials); `app/styles/globals/` holds older copies that nothing imports, so edit `app/globals.css`; `app/hub.css` imports `app/styles/hub/`; `app/rite.css` imports `app/styles/rite/`.
