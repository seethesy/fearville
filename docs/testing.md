# Testing

Agents run `npm run check` before committing and targeted unit files while working ([AGENTS.md](../AGENTS.md#commands)). CI (`.github/workflows/ci.yml`) runs everything on every PR, and again on `main` before a commit deploys ([deploy-pipeline.md](deploy-pipeline.md#what-gates-a-deploy)).

```sh
npm run check                              # format changed files, lint with type errors, affected unit tests (run this)
npm run check -- --full                    # the same with every fast-tier unit test
npm run check -- --no-format               # the same without rewriting any file
npm run check -- --ci                      # what CI runs: no formatting, plus tsc, both unit tiers and the coverage floors
npm run test:unit -- tests/rite.test.ts    # one unit test file, both tiers
npm run test:unit                          # every fast-tier unit test
npm run test:unit -- --changed             # the fast-tier files this change can affect
npm run test:unit -- --slow                # the slow tier alone
npm run test:unit -- --all                 # both tiers
npm run test:coverage                      # the fast tier, then its coverage of the rules code
npm run test:model                         # 2,000 generated games against the rules engine, or a replay of one
npm run test:mutation -- lib/rite/lab.ts   # changes one file of the rules in small ways: does a test notice?
npm run typecheck                          # the full type check (tsc)
npm run test:integration                   # build, migrate local D1, run every HTTP suite
npm run test:integration -- rite social    # only suites whose name matches
npm run test:integration -- --lanes=1      # one server, suites one at a time
npm run test:components -- role-picker     # one component's tests in a real browser
npm run test:components                    # every component test
npm run test:table-object -- alarm         # one file of the table object's tests
npm run test:table-object                  # every table object test
npm run test:browser                       # build, migrate local D1, run the Playwright smoke suite
npm test                                   # unit + integration
```

## Which tier for what

| To test                                                                                | Tier                                                                         | Runs in                                        |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------- |
| A rule, a calculation or a server module: anything in `lib/`                           | Unit (`tests/*.test.ts`, `node:test`)                                        | `check`; the affected files in `npm run check` |
| One component's states, taps and keys, with its data passed in                         | Component (`tests/components/*.test.tsx`, Vitest in Chromium)                | `browser`                                      |
| The live table's object from inside: alarms, eviction, sockets, limits and its D1 copy | Table object (`tests/table-object/*.test.ts`, Vitest in the Workers runtime) | `integration`                                  |
| HTTP routes, permissions, D1 and what several clients see                              | Integration (`tests/*-integration.ts`)                                       | `integration`                                  |
| A screen, a flow across pages, a live table on two phones, layout                      | Browser suite (`tests/browser/*.spec.ts`, Playwright)                        | `browser`                                      |

Use the cheapest tier that can fail for the reason you care about. New unit tests use `node:test`, not Vitest.

## Integration suites

`npm run test:integration` builds the worker once, applies migrations to one fresh temporary local D1 database and runs the suites in parallel lanes (3 by default, `--lanes=N` to change, never more than the suites selected). Each lane serves the compiled worker on its own free port from its own copy of that migrated database, so no suite touches another lane's data; each suite gets its lane's `CT_TEST_URL` and `CT_D1_URL`, plus `CT_D1_MIGRATED`, an untouched migrated database to copy (the D1 transfer suite uses it instead of migrating twice). `CT_D1_URL` is the lane server's SQL endpoint (`SQL_PORT` in `scripts/local-api-test-server.mjs`): a suite that needs fixture rows or reads the database calls `d1(sql)` from `tests/local-d1.ts`, which runs the statements inside that server and returns one `{ results }` per statement. A POST to `/scheduled` on the same endpoint runs the Worker's cron handler once, with `?later=<ms>` as if that much time had gone by for it and the live tables it looks at (`runCleanup` in `tests/local-d1.ts`). A suite never opens its lane's database files itself (no `wrangler d1 execute` on them): a second process on the same SQLite file collides with the server's own writes, and either side then fails with `SQLITE_BUSY` (a failed fixture, a 503 or a dropped connection in an unrelated request). Without `CT_D1_URL` (a suite run by hand against a development server) `d1` falls back to `wrangler d1 execute` on `CT_D1_PERSIST`, default `.wrangler/state`. A free lane takes the longest remaining suite ([Suite times](#suite-times)). Every failure returns non-zero; there is no known-failure allowlist. Failing suites print their first 30 lines and the lane they ran in; full logs, and the server log of each lane that had a failure (`server-laneN.log`), go to `work/integration-logs/`. The local server reads each small request body to the end before the Worker sees it: the local runtime closes a connection when the Worker answers (a rejected credential, a rate limit) with the body unread, and the client's next request on that connection fails with `ECONNRESET`. A suite whose handles come from random hex draws them with `cleanHex` from `tests/clean-handles.ts`, which redraws until the offensive-words filter accepts every handle built from the value. A suite that reads another connection's view right after acting waits for that view (`when` in the Online Play suites) rather than reading the latest frame. Suites wait for server timers by polling with a deadline (`tests/wait-for.ts`), never by sleeping for the timer's full length; `closeNightChoices` there closes a table's night-choice window at once, by editing the lapsed deadline into the local database, since the Worker has no way to shorten a timer. Creating tables is limited to 5 a minute per address: a suite that opens more gives each table its own `cf-connecting-ip`. The server shuts down and temporary data is removed afterward. Fixtures cover concurrent actions, privacy, authorization, timers, reconnect, accounts and social records.

### Writing an integration case

A suite is a file `tests/<name>-integration.ts` (`.mjs` works too): the runner finds it by its name, and nothing lists the suites. It is a `node:test` file that imports with relative paths and their extension (`./api.ts`, not `@/`), as unit tests do.

- **One case for each behaviour**, named for what the app does. A case that makes its own table is a `test()`. When cases share a table, the suite is one `test()` and each case is a step of it, run in order: `const step = steps(t)` from `tests/cases.ts`, then `await step('a retried vote counts once', async () => {...})`. A step returns what later steps need, and a failed step ends the test, because the later ones build on its table.
- **Types come from the app.** `tests/api.ts` has `Command` for what a request sends, `Reply<Path, Sent>` for what a route answers, `GameView` and `RiteAnswer` for views, and `Frame` for what a table socket receives. A suite that reads a view or sends an action uses them, so a renamed field fails lint before CI runs the suite. `Json` is for data the app has no type for, such as admin lists and database rows.
- **Shared helpers:** `tests/host-fixture.ts` (a Storyteller account for tables), `claim-seats.ts`, `start-picks.ts`, `wait-for.ts` (waits for a condition; a suite never sleeps for a fixed time to let the table catch up), `local-d1.ts` (SQL), `local-switches.ts` (turns a remote switch through the admin console, so the server reads it at once), and `online-harness.ts` with `online-table.ts` for a suite that runs its own Worker with table sockets.

A failure names its suite and case, then gives the assertion's message and the line in the suite (`scripts/integration-reporter.mjs`); a suite that passes prints one line:

```text
FAIL feedback-integration: Feedback › a guest sends feedback
```

### Suite times

`scripts/integration-times.json` holds each suite's seconds, measured in CI; they only set the order in which suites start. A suite missing from it counts as the median one, so a new suite needs no entry. The runner ends with each lane's total and warns when one took more than 30% longer than the mean. In CI, a run that passes also prints every suite's seconds as one line of JSON (`integration times: {...}`). When the totals drift apart, record the times of a recent run from its `integration` job log:

```sh
gh api repos/seethesy/fearville/actions/jobs/<job id>/logs | node scripts/integration-times.mjs
```

## The local check

`npm run check` (`scripts/check.mjs`) prints one line per step, and the output of a step that failed; full logs go to `work/check-logs/`.

- **Format.** `scripts/format-changed.mjs` runs `oxfmt` over the files that differ from where the branch left `origin/main` (committed, staged, unstaged and new ones), rewrites them in place and names those it changed, so they go into the commit. `scripts/changed-files.mjs` decides which files count: existing `ts`, `tsx`, `js`, `mjs`, `cjs`, `jsx`, `json` and `css` files, except `package-lock.json`, `drizzle/meta/` and files with a `GENERATED` header; Markdown is never formatted. CI's `prepare` job takes its list from the same module, installs only `oxfmt`, as locked in `package-lock.json` (`scripts/install-packages.mjs`), and stays as the safety net: when it still finds something to format, it pushes a commit and starts CI again. Without `origin/main` the step looks at uncommitted files only and says so.
- **Types.** Lint reports TypeScript errors in every file it covers ([Lint](#lint)). `npm run typecheck` (`tsc`) also covers `components/ui` and the root config files lint leaves out; CI's `check` job runs it, the local check does not.
- **Unit tests.** Only the ones the change can affect ([Unit tests](#unit-tests)).

## Unit tests

A test whose name ends with `[slow]` is in the slow tier; every other one is in the fast tier. CI's `check` job runs both tiers on every pull request and on `main`; the local check never runs the slow tier. Agents don't run it either, unless an issue names one of its files or the user asks. Naming a file runs all of it, both tiers. A test outside the slow tier that takes longer than 10 seconds fails the run (`scripts/quiet-reporter.mjs`): make it faster, or add `[slow]` to the end of its name.

The changed-only mode (`scripts/select-unit.mjs`) follows the imports of every unit test file and runs the files that changed or that reach a changed file, and prints how many it picked. Files that tests read from disk (committed reports, stylesheets, component sources, `drizzle/`) are listed in its `READS` table; a test that starts reading another file adds it there, and `tests/select-unit.test.ts` fails when a quoted path is missing. A change that neither the imports nor the table can place (`package.json`, a config file, the test runner itself), or a clone without `origin/main`, runs the whole fast tier, and the line says why. A test the selection misses still runs in CI.

### View fields

`tests/view-fields.txt` lists every field the player's and the Storyteller's table views send, each as a path with the types of its value (`players[].alive: boolean`), never a value. `tests/view-fields.test.ts` builds the views of a fixed set of tables (`tests/view-fields.ts`) and compares: a field that is gone or changed its type breaks the additive rule ([deploy.md](deploy.md#rules)), and a new one is not listed yet. The list changes in two ways:

- **A new field.** Run `node --experimental-strip-types scripts/generate-view-fields.mjs` and commit the added lines. The command only adds.
- **A field dropped, or given another type, a release after the code stopped using it.** Change its line by hand, so the review sees it.

A field that shows only in some states is listed only if one of the tables reaches that state. When a view gains such a field, extend `tests/view-fields.ts` until the command finds it.

### Coverage floors

CI's `check` job collects coverage while it runs the unit tests and holds the game engine (`lib/game/`) and the Night Rite (`lib/rite/`) to a line and a branch floor each. Below a floor the job fails and names the folder, the value and the floor. The job summary shows the percentages and the files no unit test loads. `npm run test:coverage` prints the same summary locally; `npm run check` collects no coverage.

- The floors and what is left out, with the reason, are in `scripts/coverage-floors.json`. Files that hold only types are left out too.
- A file no unit test loads counts as 0% covered, so a new module without tests lowers its folder's numbers. Node reports nothing about such a file, so its branches are counted from the source (`scripts/unit-coverage.mjs`).
- When a floor stops a change, add tests for the new code. After adding tests that lift a value, raise its floor to one point below the new value. A floor goes down only when well-tested code is removed.
- Recording takes a test that only computes up to four times as long. So the slow tier and a few long sweeps (`UNMEASURED` in `scripts/unit-coverage.mjs`) run beside the others without it, and in such a run a fast-tier test has 40 seconds instead of 10. What only those tests reach counts as not covered.

### Generated games

`tests/engine-model.ts` makes up games with [fast-check](https://fast-check.dev) and plays them from the lobby to a game end the way the table object does: each command runs on a copy of the game, after the clock's own changes, and counts only when it succeeds. A game follows the natural course (deal, night choices, night tasks, deaths, votes) and is interrupted at random: controls used with odd values, chats, notes, houses, undo and rewind, jumps of the clock, and commands no app would send. After every command it checks that

- a command fails only with a `UserError`, and a refused one leaves the game as it was;
- every view renders and carries the table's version, and no player's view holds another player's role, alignment, night choice, notes or private messages, outside the reveals `tests/leak-checks.ts` lists;
- no two players share a seat;
- the Storyteller can always move the game on, and it ends once.

`tests/engine-model.test.ts` plays the same few games per script on every run, and plants a leak and a crash to prove that both are found. `npm run test:model` plays 500 games per script with a new seed; Nightly tests (`.github/workflows/nightly-tests.yml`) does so every night, also on a commit an earlier night played, and by manual start, never on a pull request.

A failure names the broken promise, lists the commands that lead to it (the shortest list fast-check found) and gives the command that replays it, for example:

```sh
npm run test:model -- --script horrors --seed 1 --moves 15 --seats 8 --path 0:0:0:0
```

The seed and the path only fit the code they were found on: a change to the model, or to how many random ids the engine draws, makes them play another game. So turn a failure into a named test with its own commands, next to the tests of the rule it breaks, before fixing it. A fix that would change a game rule is a decision of its own: file it with the replay command.

### Mutation tests

Coverage says that a line ran, not that a test would notice if it were wrong. [Stryker](https://stryker-mutator.io) changes the rules code in small ways, one at a time (a condition flipped, a call removed, a `+` turned into a `-`), and runs the unit tests that reach the change. The Mutation tests workflow (`.github/workflows/mutation-tests.yml`) does so for `lib/game/engine/`, `lib/game/hms/`, `lib/game/hof/` and `lib/rite/` once a week on `main` and by manual start. Four Night Rite files that search for puzzles are parts of their own, because Stryker makes such a search, and every test that needs a puzzle, many times slower. It is a report: no score fails it, and neither the check nor a pull request runs it.

How to read the job summary:

- **Missed** is a change that tests ran and none noticed: a candidate for a new assertion, in the test that already covers that rule. Some make no difference to the game (a shortcut that only saves time) and need nothing. The summary lists the 30 that look easiest to catch, with file, line and the change.
- **No test runs it** is code without a test, as in the coverage report.
- **Score** is caught changes as a share of caught and missed ones. A change that makes the tests hang counts as caught; one that keeps a test file from loading counts as neither.
- **Not tried yet** is what the time limit left over. A result is kept and reused until that code or a test file that reaches it changes (not when only a helper of theirs does), so each run goes on where the last one stopped. The first complete picture takes a few runs.

Each part's artifact (`mutation-engine` and so on) holds the whole report as a page, `index.html`, which shows every change in its place in the code.

`npm run test:mutation -- <file>` does the same for one file, for example to see that a new assertion catches a change; a second run only repeats what the changed tests can affect. `scripts/run-mutation.mjs` decides what takes part. Left out are changes that only empty a text, the slow tier, tests that read the text of the code (Stryker has rewritten it), a few broad sweeps and, when a whole folder is changed, any test file that takes over ten seconds in the run (the summary names both).

## Component tests

`npm run test:components` runs Vitest in browser mode: each file in `tests/components/` renders real components in headless Chromium at phone size (390×844) through `vitest-browser-react`, with the app's stylesheets and no build, Worker or database. Name a part of a file name to run that file alone. `tests/components/vitest.config.ts` takes its constants and Tailwind from `vite.config.ts`, so a component sees what it sees in the app.

- `setup.ts` loads the styles and turns motion off, so a test meets a component past its animations. A component with a stylesheet of its own adds it there.
- `tables.ts` builds table views from the staging fixtures with the real engine, in Node, because `lib/game/view.ts` runs only on the server. A test reads them with `inject('tables')`, and the log of a finished AI game with `inject('aiGame')`.
- A component that saves takes its request function from `TableActions` (`hooks/use-table-actions.ts`), so a test passes its own and answers it.
- Find elements by role and name as the browser suite does, and wait with `await expect.element(...)`, which keeps looking for 3 seconds. A test that needs a route, a socket or a second player belongs in another tier.

`npm run check` does not run these tests; run the file of a component when you change that component. CI's `component tests` job runs all of them on pull requests that change the interface, and `browser` fails when it fails. `PW_CHROMIUM_EXECUTABLE` works as it does for the browser suite.

## Table object tests

`npm run test:table-object` runs Vitest inside the Workers runtime through `@cloudflare/vitest-pool-workers`: the tests share one isolate with the real `GameTable` object and a local D1 database, with no build and no HTTP server. Name a part of a file name to run that file alone. `tests/table-object/vitest.config.ts` reads `wrangler.local.json` and adds the `GAME_TABLE` binding, and `setup.ts` applies every migration in `drizzle/` to each file's own empty database.

- `openTable` (`table.ts`) opens a table from a staging fixture, with credentials for the Storyteller and two seats; `openVote` opens one whose vote nobody has answered; `connect` opens a connection to it.
- A test never waits for a clock. It moves the date (`vi.useFakeTimers({ toFake: ['Date'], now })`) and runs the alarm at once (`runDurableObjectAlarm`).
- A table nobody is connected to is deleted when its time is up, so a test that moves the date further than that connects a seat first (`left.test.ts`).
- `table.stored()` reads what the object wrote to its own storage and `table.copy()` what D1 holds. Only `saved-copy.test.ts` depends on the D1 copy, so a broken D1 write fails that file and no other.
- `abortAllDurableObjects()` puts every object out of memory, as an eviction does.

What only a client can see (a route's answer, two phones in step) stays in the integration suites. `npm run check` does not run these tests; CI runs them in the `integration` job after the suites.

The pool must match two other versions: `@cloudflare/vitest-pool-workers` 0.16.6 is the release built on the pinned `wrangler`, so the tests run on the same runtime as the local server and the integration suites, and it needs Vitest 4.1. Newer releases are published as `@cloudflare/vitest-plugin`; move to it when `wrangler` is updated.

## Browser smoke suite

`npm run test:browser` (`scripts/run-browser.mjs`) starts the compiled worker the same way as the integration runner (shared `scripts/local-worker.mjs`, which also serves `dist/client` so pages hydrate) and runs Playwright over `tests/browser/` (`playwright.config.ts`), in Chromium unless `--project` names another project. It covers three flows through the `/api/staging` fixtures, with no real sign-in: a second browser joins a lobby and appears for the Storyteller without a reload; the `recap` fixture's game-end popup shows the Storyteller rating and the after-game feedback prompt; one legal Escape Fearville slide on the `rite-board` fixture changes the board. It also covers the pages outside a game, each checked at phone (390×844) and desktop width with no sideways scrolling: each Puzzle Room puzzle starts, comes into view and takes one legal move (`puzzles.spec.ts`); Crack the Case solved by dragging, by taps and by keys alone (`puzzle-case.spec.ts`); the Puzzle Room's choosing screen, Play into a puzzle, Back and the browser's back, and the Solved card (`puzzle-room-screens.spec.ts`); the guest's Play page on one screen, a code that takes a seat, sign-in and what a refused code says (`home-guest.spec.ts`); the sign-in and Connect buttons inside the iOS app at phone width, over a stand-in bridge: a closed window, a failure, a retry and the signed-in state with no navigation (`app-sign-in.spec.ts`); the signed-in Play page's way back, which never shows an ended or closed table, hosting on a chosen script, an invite link and the Sandbox (`home-signed-in.spec.ts`); the gate opening, skipped by a tap, shut again by a refusal and closed on Back (`gate-opening.spec.ts`); the Horrors rules page's curses and Plus-only marks, and the themed not-found page (`hub.spec.ts`); the error page a crashed page shows, inside the navigation shell and without it, and Reload bringing a player back to their seat (`page-error.spec.ts`; `breakTable` and `breakShell` in support.ts make a page throw with data no server sends); crash reports sent to a stand-in for Sentry: one per error, ten per page load, nothing of the game in them, none without a DSN (`crash-reports.spec.ts`); Help's Storyteller and player tours, a replay and What's new clearing its unread dot (`hub-help.spec.ts`). The lobby is covered at both widths: a guest joins with a code and name, claims a seat (its tap target at least 44 px tall), moves to another seat with one tap and leaves it, and sees only device settings (`lobby-guest.spec.ts`); a seated player's lobby shows the ring round the fire with their seat lit, the line that names the Storyteller, Invite and Leave seat, and at twenty seats every open seat is a 44 px target clear of its neighbours (`player-lobby.spec.ts`); a seated guest sees the closed-lobby notice (`lobby-closed.spec.ts`); an old seat and an old invite link say that everyone had left the table, with the way to Play (`left-table.spec.ts`); the Storyteller switches between Standard and Plus, and the `lobby-oversized` fixture (12 seats in Standard, as saved before the 10-player cap) is told to switch to Plus (`lobby-script.spec.ts`); a preset shuffled onto seats leaves every setup pick empty and Deal names what is missing until each is chosen, then the deal moves a player's screen to Night 1 (`lobby-deal.spec.ts`). Guest specs create ordinary lobbies with `createLobby` (support.ts), which waits once for the next minute if the create limit is used up. Opening puzzles is rate-limited to 40 a minute per client and lobby creation to 5, so avoid `--repeat-each` on these specs: run the suite again instead, which starts a new Worker and database. Tests wait for elements, never for network idle, because the table keeps a socket open and polls. Pass `--no-build` to reuse `dist/` and its migrated database (migrated afresh when a migration has changed since); other arguments go to `playwright test`. The day phase is covered at phone (390×844 and 320×640) and desktop width through the Sandbox point of view switcher (`viewAs` in `tests/browser/support.ts`): each day phase leads with its own task on the first screen, and the clock turns urgent under 20 seconds (`day-player.spec.ts`); the town stands in a ring with the dead crossed out, and the declaration button is the same for every role (`day-town.spec.ts`); the phase banner reads the same for the Storyteller and a player in every phase, apart from the nominee in a player's title, ends within the top fifth of a phone, keeps the code, headline and facts in reading and focus order, and shows its clock only while a timer runs or is paused (`phase-banner.spec.ts`); a player nominates from the picture tiles, and a second nomination by the same player, from a second tab, is refused (`day-nominations.spec.ts`); during a vote a player sees the nominee on the stage, a lantern for each vote needed and their Yes, No and Abstain on the first screen, votes Yes then No with one tap each, sees the count follow a vote the Storyteller records in another tab and the votes to execute follow a death, has a refused vote taken back with the server's reason, and a dead player's counted yes spends their dead vote (`day-voting.spec.ts`); the Storyteller's vote grid keeps each player's Y, N and A on one row of 44 px targets at 320 px, 390 px and desktop width under a count bar that stays in view above the floating bar, with one primary action apart from the rest and no Cast your vote; the Storyteller's tabs do not overlap at 320 px, and the Storyteller resolves the execution and confirms the day's outcome (`day-storyteller.spec.ts`). Layout checks compare bounding boxes, re-measured until the layout settles. The night and the game end are covered with the Night Rite off (`night-2-no-rite`, `voting-no-rite`, `ended-no-rite` fixtures), at phone and desktop width: the Storyteller's path of lanterns with the open task's name and button in view (also mid-night, on the `night-1` fixture with the Night Rite after the path, and through a whole night at 320 × 600), a player's night prompt, the Storyteller's answer notice and ruling, Later, Skip only after its confirmation, earlier lanterns folded and shown, a reload, "Undo last decision", a drunk player's suggested false answer and the truth sent on purpose, and the dawn screen naming the dead (`night-tasks.spec.ts`); the game-end popup's short verdict with the Traveler line under it, MVP votes, feedback prompt and Return to lobby into Session Recap, at twenty seats the verdict, the votes left and the Return buttons staying in view while the MVP cards scroll, with whole avatars and readable text, and Tab / Shift+Tab staying inside the game-end popup and a Storyteller's seat dialog during a vote (`end-game.spec.ts`). Online Play is covered at an ordinary table made with `createLobby(page, name, { online: true })`, its Storyteller at desktop width and a guest on a phone: in the lobby both talk in the Village Square, the guest opens Report on the Storyteller's message and cancels it with nothing marked, the Storyteller's announcement arrives inside the conversation marked as an announcement, and the Players’ chat list says why a restriction is off before the game; in Discovery (the table sets the shortest night choice timer and brings the first dawn through the API) the guest enters their own house and writes there, the Storyteller sees the house and none of its text, and closing the house returns the guest to the Village Square with the reason and nothing of the conversation left (`online-play.spec.ts`). `skipTutorials` (support.ts) skips every queued tutorial: skipping one can open the next at once.

`deployed-smoke.spec.ts` is the short check that also runs on staging before a commit is promoted to production ([deploy-pipeline.md](deploy-pipeline.md)), through its own `deployed.config.ts`. It may use only what a guest or a temporary account can do: no `/api/staging` fixture, no text that staff can edit, and nothing it leaves behind.

`--workers=2` runs two spec files at a time. `scripts/run-browser.mjs` starts a compiled Worker with a D1 copy of its own for each Playwright worker, and `playwright.config.ts` gives each one its own base URL and SQL endpoint (`CT_D1_URL`), so specs that open the same fixture code at the same moment, or create tables from one address, never meet. The tests of one file stay in order on one server. The default is one worker, locally and in CI: over three CI runs each, two workers made the slowest shard's tests 19% faster on average, too little for the extra load on a machine whose speed already varies by up to a third. CI's manual trigger takes another number (`browser_workers`) to time it again.

Install Chromium once with `npx playwright install --only-shell chromium` (headless Chromium alone; leave `--only-shell` out for `--headed` or `--ui`). Where that download is blocked, set `PW_CHROMIUM_EXECUTABLE` to a local Chrome or Chromium binary (local runs only). Failure evidence goes to `work/browser-logs/`: traces, screenshots and videos, the HTML report and each Worker's output (`server-1.log`, ...).

### Shards by time

`tests/browser/timings.json` holds the seconds each spec file takes in CI. `scripts/browser-shards.mjs` splits the files over the shards from it: the longest first, each to the shard with the least time so far. A spec that is not in the file counts as the median and runs in one shard like any other, so a new spec needs no entry, and every shard works out the same split on its own. `npm run test:browser -- --shard=2/6` runs the second list; with a filter beside it (`-g`, a spec name), Playwright splits what the filter leaves.

The `browser` job's summary lists the planned and the actual seconds of each shard, and says so when the slowest one took over 30% longer than the mean. Then refresh the file: the job's log ends the merge step with the fresh seconds per spec on one line, and this writes the median of the runs it is given, to commit with the change that made the file go stale. Give it three recent runs: CI's machines differ in speed by up to a third, so the shards of a single run can differ by 20% with a perfect split.

```sh
gh api repos/{owner}/{repo}/actions/jobs/<id of a browser job>/logs > work/run1.log   # and two more
node scripts/browser-shards.mjs --refresh work/run1.log work/run2.log work/run3.log
```

### Time in browser specs

A spec never waits a fixed time: `tests/browser-waits.test.ts`, part of `npm run check`, fails on `waitForTimeout` in `tests/browser/`. It waits for what it expects, or moves the page's time itself with the helpers in `tests/browser/support.ts`:

- `controlTime(page)`, before the page opens, puts the page's clock in the spec's hands (Playwright's Clock API). Time still runs at its usual pace until the spec moves it. One clock serves every page of a browser context.
- `passTime(page, ms)` lets that much time pass at once: every timer and animation frame due in it runs in order, `Date` and `performance.now` move on, and CSS and scripted animations already playing move on as far. Take the length from the module that sets it (`MOTION` in `lib/motion.ts`), and check both sides of a limit: still there just before it, gone at it. An animation that starts during the step is not moved, so split a step where one animation hands over to another.
- `motionOn(page)` turns animations on, which the suite starts without, and skips the two-second opening animation. `closesAfterDone(dialog)` passes the moment an accepted dialog shows Done.

A spec that checks how long something lasted reads the page's own clock (`performance.now()` in the page), not the test's. The clock is the page's alone: the server keeps its own time, so a spec that waits for the server (a phase timer it enforces, a rate limit, an alarm) sets the shortest time the table allows and polls with a deadline, or gives the page a view with the time it needs (`patchViews`).

### Switches in browser specs

`withSwitches({ 'rite.ritual': 'on' })` in `tests/browser/support.ts` sets remote switches for the tests of a file or a `describe` and puts them back afterwards. The Ritual of Divination starts off, so a spec that opens it in the Puzzle Room or sets it up in a Night Rite turns it on first.

### WebKit on an iPhone profile

The iPhone app is a WebKit shell and every iPhone browser is WebKit, so CI's `browser webkit` job also runs about 25 of the suite's tests in Playwright's WebKit with the iPhone 15 profile (viewport, touch, user agent): joining, the lobby, Storyteller setup, a night choice, the night tasks, a nomination and the vote, notes, two Night Rite puzzles and the game end. A test takes part when its title ends with the `@webkit` tag; `onPhone(...)` in `tests/browser/support.ts` adds it to the phone run of a test that runs at several widths, and the comment there lists what is left out and why. Tag an existing test for a new phone flow rather than writing a copy, and keep the run shorter than the slowest shard.

It runs in CI only, on Linux beside the shards, and the `browser` check fails with it. A local run stays in Chromium. It catches differences between browser engines in layout, input, storage and sockets. It does not prove how the app behaves on a real iPhone: Linux WebKit is not the iPhone's own web view, has no safe areas or system keyboard, and plays no audio that a test can rely on.

### Accessibility and structure

The key screens are scanned once each with axe, at phone size, by the spec that already opens them: `expectAccessible(page, '<screen>')` in `tests/browser/support.ts`, with the screens listed in `SCREENS` in `tests/browser/accessibility.ts`. A fault of serious or critical impact fails the test and names the axe rule and the element. A fault that has to stay goes in `tests/browser/accessibility-allowlist.json` with its screen, rule, a CSS selector that matches only the faulty elements, and a reason; an entry that matches nothing fails too, so remove it with the fix. The `browser` job's summary prints how many entries are left. Dismiss tutorials before a scan (`skipTutorials`): an overlay hides the page behind it.

`screen-structure.spec.ts` compares the accessibility tree of six screens (lobby, Storyteller setup, night choice, day vote, notes, game end) with the text files in `screen-structure.spec.ts-snapshots/`, all from fixture tables. A heading level, a role or a name that changes fails with a diff; something added passes. After an intended change, update that spec's snapshots and read the diff before committing it:

```sh
npm run test:browser -- screen-structure --update-snapshots
```

### Appearance report

`.github/workflows/appearance.yml` shows on each UI pull request which of ten key screens look different from `main`: home, Play, the lobby, Storyteller setup, a night choice, the Storyteller's night tasks, a day vote, notes, a Night Rite puzzle and the game end, whole pages at phone size. The run's summary lists each screen as unchanged or changed with the share of pixels that differ, and the before, after and difference pictures of changed screens are in its `appearance-changes` artifact. It is a report: it never fails the pull request and is not part of `browser`. A change you did not mean to make shows here first; one you meant needs nothing, because the next push to `main` stores new pictures (the `appearance-baseline` artifact, 90 days). Without a stored baseline the summary says so and compares two captures of the branch instead, which shows whether a screen comes out the same twice.

Both sides are captured in the Playwright container image, so do not run `tests/browser/appearance.shots.ts` locally: fonts and rendering differ there. `npm run test:browser` leaves it out, and no picture is committed. The captures fix what a fixture table draws at random (portraits, the vigil and its puzzle), the clock, the game's length and motion; a new random part needs the same treatment in `settle`, or its screen reads as changed on every pull request. When `@playwright/test` changes version, change the image's tag with it.

### The browser suite in CI

CI runs the browser suite on pull requests and commits on `main` that change what renders pages or serves their APIs, or the suite itself: `app/`, `components/`, `hooks/`, `lib/`, `db/`, `drizzle/`, `public/`, `tests/browser/`, `tests/components/`, `worker.ts`, `vite.config.ts`, `playwright.config.ts`, `package.json` or `package-lock.json` (`scripts/ci-changes.mjs`, which also decides when `check` and `integration` run: any change outside `docs/` and Markdown, deletions included; on `main` those two always run, and what changed is counted from the last commit whose CI passed). It runs as 6 parallel shards: `browser-build` builds `dist/` once, migrates a database into `dist/test-d1` meanwhile (`npm run test:browser -- --build-only`) and uploads both, six `browser shard i/6` jobs each install only the packages the suite uses (`scripts/install-packages.mjs`; `tests/install-packages.test.ts` names one that is missing) and Chromium's headless shell, at the version of the installed `@playwright/test`, start their own Worker with a fresh local D1 and run their part of the spec files ([Shards by time](#shards-by-time)) with one Playwright worker, the `browser webkit` job runs the tagged tests ([WebKit](#webkit-on-an-iphone-profile)), three `browser repeat i/3` jobs run the specs the pull request changed ([Flaky tests](#flaky-tests)), and the `browser` job merges their blob reports into one HTML report (`browser-report` artifact), lists the failed and flaky tests in its summary (`scripts/browser-summary.mjs`) and fails if the build, a shard, the WebKit run, a repeat or the [component tests](#component-tests) failed. `browser` is the check to require. A failing shard uploads its evidence as `browser-logs-shard-<i>`, the WebKit run as `browser-logs-webkit`. Re-run one shard locally with `npm run test:browser -- --shard=2/6`; with `CI` set the suite writes a blob report to `work/browser-logs/blob/` instead of the HTML report.

For API verification on Windows, build first and run `node scripts/local-api-test-server.mjs`. This serves the compiled worker directly at `http://127.0.0.1:3001`, avoiding development proxy restarts. Set `CT_TEST_URL` to that URL when running HTTP suites (`$env:CT_TEST_URL='http://127.0.0.1:3001'` in PowerShell). Start the server with `SQL_PORT` set (for example `3002`) and give the suites `CT_D1_URL` (`http://127.0.0.1:3002`) so their fixture SQL runs inside the server. The fixture database stays local. Use the normal development server for browser checks.

## Flaky tests

A test that fails and then passes on the same code is flaky. The policy: a retry keeps it from blocking anyone, a public list keeps it from being forgotten, and it is **fixed, never skipped, disabled or deleted**. The list is the to-do.

- **Browser tests retry once in CI**, never locally (`retries` in `playwright.config.ts`). One that passes on the retry counts as passed and is listed under "Flaky in this run" in the `browser` job's summary; one that fails twice fails the job. The unit and integration suites have no retry of their own.
- **New and changed specs prove themselves.** On a pull request, every spec file it adds or changes runs three more times without a retry (`browser repeat 1/3` to `3/3`), and one failure fails `browser`. At most ten files: with more, the ten with the most changed lines, and the `prepare` job's summary names the rest. A change to `tests/browser/support.ts` alone repeats nothing.
- **A failed CI run on `main` is retried once.** The Flaky tests workflow (`.github/workflows/flaky-tests.yml`, `scripts/flaky-tests.mjs`) re-runs its failed jobs, never a third time and never on a pull request. When they pass, the commit deploys ([deploy-pipeline.md](deploy-pipeline.md#automatic-retry)) and the tests that failed first go on the list. When they fail again, the run stays red.
- **Every night that `main` has a new commit**, Nightly tests (`.github/workflows/nightly-tests.yml`) runs the unit tests (both tiers) three times and the integration and browser suites twice, without retries. It also plays [generated games](#generated-games), whether or not `main` moved. It is not a required check and holds up no merge or deploy; its failures go on the list. A generated game that fails is not flaky: it found a broken rule, and its job log has the command that replays it.

The list is the GitHub issue "Flaky tests on main": one comment per run with the date, commit, job, test names, places and the first line of each error. It is public, so an error line is cut to 300 characters and loses request bodies, query strings and anything that looks like a token (`publicLine` in `scripts/test-failures.mjs`). Close the issue when every test on it is fixed; the next flake opens it again.

`scripts/test-failures.mjs` reads the tests out of the job logs, from the `FAIL name (file)` blocks that the unit, integration and browser runners all print. A runner that prints failures another way shows up there as a failed step without a test name. To see what the workflow would do about any run, start Flaky tests by hand with that run's id (or `GITHUB_REPOSITORY=<owner>/<repo> node scripts/flaky-tests.mjs <run id> --dry-run`): it prints the decision and the comment, and changes nothing.

## Lint

`npm run lint` covers `app lib components db tests hooks scripts worker.ts`, the root `vite.config.ts` and `playwright.config.ts`, and the iOS shell's `mobile/scripts` and `mobile/tests`; `scripts/check.mjs` reads the same path list from the `lint` script in `package.json`. The shadcn primitives in `components/ui` are excluded in `.oxlintrc.json`, which also holds the limits on a function's size ([AGENTS.md](../AGENTS.md#rules)). The root `tsconfig.json` and lint leave `mobile/capacitor.config.ts` out because its types come from the shell's own packages (oxlint type-checks, and the root install lacks them); the `typecheck` job of `.github/workflows/mobile-ios.yml` installs them and runs `tsc -p mobile/tsconfig.json` (Linux, no Xcode) on pull requests that change `mobile/`. ⏎
