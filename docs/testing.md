# Testing

Agents run `npm run check` and targeted unit files only. CI (`.github/workflows/ci.yml`) runs the full suite on every PR.

```sh
npm run check                              # typecheck + lint + unit tests (fast; run this)
npm run test:unit -- tests/rite.test.ts    # one unit test file
npm run test:integration                   # build, migrate local D1, run every HTTP suite
npm run test:integration -- rite social    # only suites whose name matches
npm run test:browser                       # build, migrate local D1, run the Playwright smoke suite
npm test                                   # unit + integration
```

`npm run test:integration` builds the worker, applies migrations to a fresh temporary local D1 database, starts the compiled worker on a free port and runs each suite with `CT_TEST_URL`. Every failure returns non-zero; there is no known-failure allowlist. Failing suites print their first 30 lines and full logs go to `work/integration-logs/`. The server shuts down and temporary data is removed afterward. Fixtures cover concurrent actions, privacy, authorization, timers, reconnect, accounts and social records. Fast-check logs are saved in `work/check-logs/`.

## Browser smoke suite (FEAR-7)

`npm run test:browser` (`scripts/run-browser.mjs`) starts the compiled worker the same way as the integration runner (shared `scripts/local-worker.mjs`, which also serves `dist/client` so pages hydrate) and runs Playwright with Chromium only over `tests/browser/` (`playwright.config.ts`). It covers three flows through the `/api/staging` fixtures, with no real sign-in: a second browser joins a lobby and appears for the Storyteller without a reload; the `recap` fixture's game-end popup shows the Storyteller rating and the after-game feedback prompt; one legal Escape Fearville slide on the `rite-board` fixture changes the board. FEAR-77 adds the pages outside a game, each checked at phone (390×844) and desktop width with no sideways scrolling: each Puzzle Room puzzle starts, comes into view and takes one legal move (`puzzles.spec.ts`; the Sphinx street shows its edge cue; the first start's scroll into view is a `test.fixme` until FEAR-32's reveal waits for the render); Home's Play Fearville modes and Create a lobby, the Horrors rules page's curses and Plus-only marks, and the themed not-found page (`hub.spec.ts`); Help's Storyteller and player tours, a replay and What's new clearing its unread dot (`hub-help.spec.ts`). FEAR-74 covers the lobby at both widths: a guest joins with a code and name, claims a seat (its tap target at least 44 px tall), changes seat and leaves it, and sees only device settings (`lobby-guest.spec.ts`); a seated guest sees the closed-lobby notice (`lobby-closed.spec.ts`); the Storyteller switches between Standard and Plus, and the `lobby-oversized` fixture (12 seats in Standard, as saved before the 10-player cap) is told to switch to Plus (`lobby-script.spec.ts`); a preset shuffled onto seats leaves every setup pick empty and Deal names what is missing until each is chosen (`lobby-deal.spec.ts`). Guest specs create ordinary lobbies with `createLobby` (support.ts), which waits once for the next minute if the create limit is used up. Standalone puzzles are rate-limited to 20 a minute per client and lobby creation to 5, so avoid `--repeat-each` on these specs. Tests wait for elements, never for network idle, because the table keeps a socket open and polls. Pass `--no-build` to reuse `dist/`; other arguments go to `playwright test`.

Install Chromium once with `npx playwright install chromium`. Where that download is blocked, set `PW_CHROMIUM_EXECUTABLE` to a local Chrome or Chromium binary (local runs only). Failure evidence goes to `work/browser-logs/`: traces, screenshots and videos, the HTML report and the worker's `server.log`.

CI runs it only on pull requests that change `app/`, `components/` or `hooks/`, as 6 parallel shards (FEAR-73): `browser-build` builds `dist/` once and uploads it, six `browser shard i/6` jobs each start their own Worker with a fresh local D1 and run `playwright test --shard=i/6` (one worker per shard, because fixture tables have fixed codes), and the `browser` job merges the shards' blob reports into one HTML report (`browser-report` artifact) and fails if the build or any shard failed. `browser` is the check to require. A failing shard uploads its evidence as `browser-logs-shard-<i>`. Re-run one shard locally with `npm run test:browser -- --shard=2/6`; with `CI` set the suite writes a blob report to `work/browser-logs/blob/` instead of the HTML report.

For API verification on Windows, build first and run `node scripts/local-api-test-server.mjs`. This serves the compiled worker directly at `http://127.0.0.1:3001`, avoiding development proxy restarts. Set `CT_TEST_URL` to that URL when running HTTP suites (`$env:CT_TEST_URL='http://127.0.0.1:3001'` in PowerShell). The fixture database stays local. Use the normal development server for browser checks.

## Validation history

- FEAR-4 verification: 130 unit tests, TypeScript, app/domain oxlint, production build, and all 13 HTTP suites passed. Native unsigned simulator CI passed on the refactor branch. Browser checks at 400px and 1280px covered inline definitions, keyboard opening, Escape/focus restoration, outside/reclick dismissal, avatar settings, and retained death-effect previews. Screenshots are in `artifacts/fear4/`. The separate native reference copies and their parity checks were retired in FEAR-97; mobile shells now load the same web definitions.

- Role assignment and rejoin updates: all 42 unit tests passed, including random setup validation across 5–18 players. Session integration checks passed for preview consistency, manual edits, same-device rejoin, cross-browser recovery, preserved Storyteller permissions, and impersonation rejection. Mobile browser automation verified both users returning after browser closure, both recovery forms, and the Storyteller’s random/manual controls at 320px width. Physical iPhone/Safari checks remain outstanding.
- 18 engine tests, 7 account cryptography tests, and 6 social result-derivation tests passed.
- Multi-client API integration tests (session, accounts, social) passed against the local D1-backed server.
- TypeScript checking, app/domain lint, and the production build passed.
- `npm run lint` covers `app lib components db tests hooks scripts worker.ts`; `scripts/check.mjs` reads the same path list from the `lint` script in `package.json`. The shadcn primitives in `components/ui` are excluded in `.oxlintrc.json`.

