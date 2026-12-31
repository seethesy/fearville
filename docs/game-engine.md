# Game engine and live table

## Scope and ownership

The rules engine, per-player views and live-table plumbing for a game session:
lobby, seating, setup, day/night phases, nominations and voting, night tasks,
deaths, win conditions, rewind, messages and recaps. Player-facing behaviour
and agreed rulings are specified in [features.md](features.md); this page maps
where that behaviour lives in code.

Not owned here: Night Rite puzzles ([night-rite.md](night-rite.md), `lib/rite/`,
reached through `riteAction`), accounts and social records
([social-system.md](social-system.md)), tutorials (`lib/tutorials/`).

## Implementation map

| Path                                                       | Responsibility                                                                                                                                                     |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `app/table/page.tsx`, `app/table/page/`                    | Live table route: state, per-control pending actions and predictions (`pending.ts`), display values, fields, header/navigation, flow, seats, dialogs, entry screen |
| `components/table-*.tsx`, `components/session-recap/`      | Table UI pieces and recaps                                                                                                                                         |
| `hooks/use-table-socket.ts`, `hooks/use-table-actions.ts`  | Client transport and action posting                                                                                                                                |
| `app/api/session/route.ts`                                 | Create, join, leave (rate-limited)                                                                                                                                 |
| `app/api/game/route.ts`                                    | `GET` view, `POST` command                                                                                                                                         |
| `app/api/table/socket/route.ts`, `feed/`, `recap/`         | WebSocket upgrade, older feed pages, recaps                                                                                                                        |
| `lib/game/table-object/`                                   | `GameTable` Durable Object: host class, storage, persistence, actions, sockets                                                                                     |
| `lib/game/engine.ts` → `engine/`                           | `execute()` and shared rules: seats, setup, status, phases, ballots, voting, lifecycle                                                                             |
| `lib/game/hms.ts` → `rules/`                               | Queued night engine shared by both scripts (tasks, choices, resolution, deaths, dawn, actions)                                                                     |
| `lib/game/hof.ts` → `hof/`                                 | Horrors of Fearville rules. Divine Celestials lives in `hms/`. Both implement `ScriptRules`                                                                        |
| `lib/game/view.ts` → `view/`; `hms-view.ts`, `hof-view.ts` | Per-player view and controls                                                                                                                                       |
| `lib/game/visible-view.ts`                                 | Applies chat blocks, then builds the view for HTTP and socket                                                                                                      |
| `lib/game/types.ts` → `types/`                             | `Game`, `Command`, role catalogs, setup counts, night orders                                                                                                       |
| `lib/game/saved-state.ts`                                  | Loading older saved tables                                                                                                                                         |
| `lib/game/online.ts` → `online/`                           | Online Play: channel access, state that settles after every command and tick, the Discovery warning ([online-play.md](online-play.md))                             |

## Behavior and invariants

Observed in code:

- **Command flow.** `execute()` (`lib/game/engine/execute.ts`) checks the actor
  still holds a seat, rejects stale host actions via `phaseToken`
  (`day:night:phase`), routes `rite*`/`configureRite` to `riteAction`, enforces
  the host-only action list, then tries seat → script (`hmsAction` in
  `lib/game/rules/actions.ts`: the script plugin's own `action` first, then
  the shared ones) → setup → status → phase → ballot handlers.
  `Command` is untyped (`{ action: string; ... }`); each handler validates its
  own fields with `requireThat`.
- **Snapshots.** Most commands call `snapshot()` first so the Storyteller can
  undo or rewind; `vote` and `chat` do not. A snapshot holds every `Game`
  field except those in `UNSAVED` (`lib/game/engine/lifecycle.ts`: history,
  messages, log, notebooks, recaps, Online Play). Undo and rewind remove
  every other field from the live game before copying the snapshot in, so a
  field the game gained after the snapshot never survives a restore.
- **Lobby return.** `returnToLobby()` (`lib/game/lobby.ts`) rebuilds each
  player from `id`, `name`, `seat`, `avatar`, `backdrop`, `deathEffect` and `dummy`
  only; a new per-game `Player` field needs no reset code. `hofStartState()`
  also clears `uses` and `copy` when roles are dealt.
- **Night gating.** `night`, `nightSkip`, `dawn` and `announceDawn` wait for
  `nightChoicesReady()`; only the introductions go out before it.
- **The app's part of the night.** `playNight()`
  (`lib/game/engine/night-run.ts`) runs after every action of a table and
  whenever its alarm moves the clock. It tells the introductions as the
  first night falls and, once the choices are in, sends for each task the
  `night` command the Storyteller would send, until one needs them.
  `settledFields()` (`lib/game/rules/settled.ts`) says which tasks leave
  nothing to decide and with which fields; the director of a table the
  server runs uses the same function. A new night role needs an entry there,
  or its task waits for the Storyteller. A step the engine refuses is taken
  back and waits too. `executeAtTable()` replaces `execute()` for a table's
  commands: it holds back what the tasks tell (`g.nightHold`,
  `lib/game/rules/night-results.ts`) until only the deaths are left or the
  phase ends, and stops the app after an undo or rewind into the tasks
  (`g.nightByHand`). A view that shows a player something the tasks change
  must read it through `shownFace()` or `shownTold()`.
- **Dawn in one action.** `announceDawn` (`lib/game/engine/announce.ts`)
  carries the Storyteller's changes to the night's deaths (`kill`, `spare`
  and the answers each death asks for, `picks`), the `night` and the `deaths`
  they saw. It runs the same commands a table without the screen sends one by
  one, `night` for the deaths task, `resolveDeath` for each death and
  `dawn`, so triggers, messages and decision lines are theirs; the table the
  server runs still sends them itself. `dawnPlan()` runs them on a copy
  first: a missing answer, or deaths other than `deaths`, refuses the action
  before anything changes, and one snapshot takes the whole dawn back. The
  Storyteller's view has the plan as `game.dawnPlan` once only the deaths are
  left. A table with a retired Bodyguard in play has no plan and settles its
  deaths one at a time.
- **A new target.** `loseTarget` (`lib/game/rules/target.ts`) notes every
  Executioner whose target dies any way except by execution, or leaves the
  table. While one of them waits (`awaitingTarget`), the Storyteller has a
  `newTarget` control and `dawn` is refused. `announceDawn` takes the pick
  as `picks[<executioner>].target`, asked for in `dawnPlan.targets`. Every
  message that names a target is written by `tellTarget`.
- **Night answers.** Every information task takes its answer from
  `settledAnswer()` (`lib/game/rules/answers.ts`). A working ability is told
  the truth, so an empty `info` means the truth and another answer needs the
  override. A player whose ability fails is told only what the command says:
  an empty answer is refused, with the override too, and `nobody` or `none`
  says an empty list outright. A table the server runs (`g.director`) keeps
  the empty answer as its choice to tell the truth. The Storyteller's
  `nightConfirmation.answer` (`rules/night-answer.ts`, with one builder a
  script) carries the true answer for every pick and what may be said
  instead; `lib/game/night-answers.ts` turns it into the command's words and
  suggests a false yes or no, or a false number, never a name.
- **Night results.** `g.nightResults` keeps what each finished task came to
  (who, what was told, whether it was untrue, passed or skipped) until the
  next night. Only the Storyteller's view reads it, and an undo restores it
  with the rest of the game.
- **Previews.** A command with `preview: true` runs on a copy and changes
  nothing. For the Storyteller's `night` command the reply also carries the
  private messages it would send and whether the answer is untrue, and for
  `announceDawn` the dawn its choices lead to
  (`lib/game/view/command-preview.ts`).
- **Scripts.** `SCRIPTS` in `lib/game/types/setup.ts` has `horrors`
  (Horrors of Fearville Standard), `horrorsPlus` (its Plus version),
  `holyMoonStars` (Divine Celestials) and `celestialsPlus` (its Plus version);
  `scriptRoles()` picks the role catalog (Standard drops roles flagged
  `plus`). The table cap is per script (`maxPlayers()`: 10 for Standard
  versions, 20 for Plus; Standard deals from 5 and Plus from 8,
  `minPlayers()`), read by join, invites, seats, Sandbox dummies,
  assignment and start; `MAX_PLAYERS` is only the largest cap. The engine asks `rulesFor(g)` for each script's
  rules. Shared catalogs key on `catalogScript()`.
- **Storyteller picks.** On human tables the Storyteller makes the named
  setup picks in every script. None are preselected, defaulted or randomized.
  Players keep their own ability targets, nominations and votes. The named
  setup picks include the Executioner's target and the Guardian's
  ward (never the role holder; the Horror only with the override), the Horror masks
  (`g.bluffs`, `bluff1`–`bluff3` start fields; required from 7 players), Horrors of Fearville curses (`curse_<id>` start
  fields, the Fractured second role) and the Detective's Sinful Villager
  (`g.redHerring`). In every script the server never makes up a role set
  (a Horrors of Fearville preset, the Storyteller's own set or the
  browser's Randomize, which chooses only the roles and curses in the
  game), and nothing places a role on a seat at random. The start form
  shows
  them blank and `start` refuses until each is made (`hofSetupIssues`,
  `bluffIssue`, `curseChecks`). New roles follow the same rule. The same goes
  for Holy Moon and Stars hidden Villagers: the start form's
  `shown_<id>` (Dazed, Moonshiner Fools) and `acts_<id>` (Lost Soul) selects
  keep a saved valid pick but never fill one in, and `hmsSetupIssues` names
  each missing one. Night Rite vigil teams are placed seat by seat too
  (`riteSetupIssues`); `planVigils` only runs when the Storyteller presses
  Shuffle (`configureRite` with `redeal`). Roles shown to hidden characters (Dazed, Lost Soul) are
  role picks, not player picks.
- **AI-only exception (offline policy).** Only a deliberately selected AI
  Storyteller mode may make the Storyteller's named picks. It must score a
  complete legal deal without targeting profiles. The Monster still chooses
  the victim. Only a successful kill permits a neutral living-neighbor pick
  for fear. Human tables require the Storyteller to make that pick manually.
  No live mode is enabled by a preset, a timeout or this policy. The
  [Horrors decision matrix](horrors-decisions.md) lists field owners,
  prerequisites, validators, delivery and recovery by script and phase.
- **Role presets and the role set.** Horrors of Fearville has 24
  balanced presets (`lib/game/rules/presets.ts`: three per player count,
  Standard 8–10 and Plus 8–12; `presetsFor(script, players)`); Divine
  Celestials has none, and `choosePreset` refuses both its versions. A preset is
  a role list plus the curses to place; it never names a player.
  `choosePreset` (standard counts only) and `setRoleSet` (the Storyteller's
  edited list, up to one role per seat, plus distinct curses; also what the
  Roles step's Randomize sends, a set drawn in the browser by
  `randomRoleSet` in `lib/game/random-role-set.ts`) store
  `g.roleSet = { preset?, roles, curses }` and clear any seat whose role is
  not in the set. The Storyteller places each role on a seat with
  `assignRole` (the Seats step) and each curse on a Villager with
  `saveSetup`'s `curse_<id>` fields; `shuffleRoles` and `randomAssign`
  are never offered and are refused in every script, because nothing
  places a role on a seat at random. `assignRole` with an empty role takes a
  player's role back. Setup
  checks mark Roles until the set's curses match the Cursed count and
  Seats until every curse is placed (`curseChecks`). Masks, targets and
  the Sinful Villager stay Setup picks. `assignRole` keeps the set in step: a seat changed to
  a role outside the set swaps it in for the seat's old role and drops the
  preset name. When the set's curses match the Cursed count, the start form
  lists only those `curse_<id>` fields, each required. Both scripts use
  the role set the same way. `g.roleSet` is Storyteller-only:
  `view()` sends it as `roleSet` to the host in the lobby and `null` to
  everyone else (`tests/hidden-info-leak.test.ts`). Saved tables without it
  load unchanged. Fixtures and tests deal a fixed set with `dealCommands`
  (`lib/staging/role-set.ts`).
- **Pick eligibility and the override.** Every Storyteller picker
  at the table lists its ineligible choices greyed out with a reason, built
  on the server: `Option.disabled`, `Option.reason` and `Option.soft`
  (`lib/game/types/state.ts`), applied with `withVerdict` /
  `eligibleOptions` from `lib/game/eligibility.ts`. A **soft** rule (an
  `enforce` check) is unlocked by the form's "Override standard rules"
  checkbox (`choosable(option, override)`); a **hard** rule (a `requireThat`
  check, or an impossible pick) never is. The engine refuses a pick with
  `checkPick(verdict, c)`, so the error says exactly what the option said.
  The rules live in one place each: setup picks in
  `lib/game/rules/picks.ts` (hard: a curse or the Sinful Villager on a
  non-Villager, two curses on one player, the Jester as an Executioner's target, an Executioner or Guardian naming
  themself, a Fractured second role in play; soft: the Horror as a target or
  ward, a cursed Sinful Villager), checked by `hofCheckPicks` before `start`
  or `saveSetup` applies anything. Picks that depend on other picks in the same form (one
  curse per player, an uncursed Sinful Villager) are re-checked as the form
  changes by `eligibleField` (`lib/game/choices.ts`) with the same
  `pickConflict`. The override never skips a required pick:
  `missingSetupPicks` (targets, wards, the Sinful Villager, a Fractured
  second role, the Horror bluffs the table needs) blocks `start` even with
  it, and the dialog keeps Deal disabled, naming what is left. Night task
  target fields grey out players of the wrong life state for the ability
  (`TARGET_LIFE`, `targetLifeVerdict` in `lib/game/rules/shared.ts`; hard), and
  `hmsResolve` refuses them. The Seats tab's "Assign character" picker reads
  the host-only `assignRole` controls: only the script's roles, and a role in
  play says whose it is and that choosing it swaps the two characters. An
  enabled option may carry a `reason` as such a note. Renderers:
  `app/table/page/fields.tsx` (greyed items with the reason line) and
  `app/table/page/seats.tsx`.
- **What a script may hold up or add.** Optional `ScriptRules` hooks
  (`lib/game/engine/script.ts`) that Divine Celestials uses: `nightWaits` and
  `dawnWaits` name what the Storyteller must settle before the night or the
  dawn (approved Oracle questions, a new lover, whose curse breaks);
  `dawnPicks` asks for it on the dawn screen; `endDiscovery` runs whatever has
  to happen before Discovery is over, however it ends (the Solar Eclipse's
  death); `lastChoice` gives one player a round of their own once every other
  choice is final (Vayu), before any step is resolved; `redirect` says where a
  visit lands and `redirectedBy` who moved it; `left` hears of a player who
  leaves; `nightNote` says why a role is asked nothing tonight;
  `curseWarnings` and `questionSheets` are for the Storyteller's view alone;
  `settled` adds the script's own steps to those the app may finish.
- **Several deaths by one act.** `judgeTogether` (`lib/game/hms/death.ts`)
  judges the deaths of a reap or a supernova as things stood before the first,
  and gives them one `DeathItem.act`. The winner is worked out once the queue
  is empty.
- **An ability somebody else uses.** A Gravedigger or Star-crossed player
  carries it as `player.copy` and spends the uses of the player it came from
  (`usageHolder`). What Wukong gained is a list of `Held` abilities in
  `g.hms.wukong`; a visit opens steps of the same night (`wukongSteps`). A day
  ability is looked up with `holdsClaim` and spent with `spendToday`, never by
  the role alone.
- **Tables dealt before.** `g.hms.startPlayers` is set when a game starts. A
  running Divine Celestials table without it was dealt an older roster: it
  keeps that roster's numbers, roles and first-night rules to its end.
- **Curses (Horrors of Fearville).** `Player.curse` (with `fractured` and
  `fracturedTonight` for the Fractured curse, taken from the picks made with
  the command that begins the night: `takeNextRoles` in
  `lib/game/rules/curses.ts`). Impairment goes through
  `healthy()`; alignment checks use `checkedAlignment()` / `isSinful()` in
  `lib/game/hof/shared.ts`, which later alignment-checking roles must reuse.
  Hidden curses never reach a player view; an Amnesiac's prompts, results,
  character card and night-choice key never name their role. Retired Horrors
  roles (`HOF_RETIRED_ROLES`) stay resolvable on saved seats. A correction
  cannot introduce a retired role into play, even as the shown character.
  Setup overrides cannot put one in the Horror masks.
- **Hidden information.** Only `lib/game/view/` decides what a viewer sees.
  Storyteller POV switching goes through `povViewer` (`lib/game/pov.ts`);
  admin observers are read-only (`OBSERVER_READ_ONLY`). Every route that
  takes `?pov=` resolves it there (`/api/game`, `/api/table/feed`,
  `/api/table/recap`, `/api/rite`), so an observer looking through a seat
  gets that seat's feed, recap and Night Rite, and a seated player's `pov`
  is ignored.
  `tests/hidden-info-leak.test.ts` fails when any view exposes another
  player's secrets; a deliberate new reveal needs an entry in its
  `ALLOWED_REVEALS`.
- **Concurrency.** The Durable Object serializes operations
  (`lib/game/serial.ts`). `lib/game/concurrency.ts` lists commands safe to
  apply to the latest state: a Storyteller control that carries its
  `phaseToken` applies while the phase is the same, except the setup and
  lifecycle commands in `revisionHostActions` (`configure`, `start`,
  `setScript`, `setRoleDistribution`, `setRoleSet`, `randomAssign`,
  `shuffleRoles`, `end`, `overridePhase`). Those need a revision no older
  than the last change to what they are decided on and otherwise get 409.
  `decidedOn(game)` is that basis: the table without chat, the log and
  history, notes, recaps, MVP votes, puzzle and Online Play state, a running
  countdown and avatars. The table object keeps the revision of its last
  change in `meta.revised` (set by a commit or a D1 load that changes the
  basis), so a chat message, a saved note or the table's own timer and
  puzzle updates never make the Storyteller's setup command stale, while a
  join, a seat move or a setup edit does. `lib/game/scoped-update.ts` writes
  independent changes as scoped updates. Consumer:
  `lib/game/table-object/actions.ts`, which also records a finished game's
  result on `returnLobby` only after the command was accepted and is not a
  preview.
- **Timers.** One alarm per table covers night-choice expiry, Rite deadlines
  and, at a table the server runs (`runsItself`), phase deadlines (`tick`,
  `nextDeadline`; see [realtime.md](realtime.md)). With a human Storyteller a
  phase whose time is up stays as it is, its passed `deadline` kept, until
  `advance`; `nextDeadline` leaves that deadline out, so the table never wakes
  for it. Clients read it as time up with `timeIsUp`
  (`app/table/page/phase.ts`).
- **The Storyteller's clock.** `pause`, `resume` and `extend` (seconds, below
  zero to take time off) go through `clockCommand` (`engine/clock.ts`) for the
  day's phases and for the night choice window alike. Time never goes under
  zero: taking the last seconds off, running or paused, leaves the phase
  waiting at 0:00. There only time can be added, counted from now. A tap whose
  `phaseToken` is not the phase's own is refused. At night a pause stores the moment it began
  (`Game.nightChoicePausedAt`); resuming moves every deadline still ahead, and
  a Rite lock that is still running (`lib/rite/engine/lock.ts`), on by the
  pause's length. Every view carries `nightChoicePaused`, the seconds left
  while the choices stand still, else null. Tables the server runs keep their
  own pauses.
- **An open nomination** (`engine/nominations.ts`). `withdrawNomination` gives
  both players their nomination back and returns to nominations with the full
  time; no ballot is recorded, and players see it only in the log.
  `clearVote` deletes an answer, so the player counts as waiting on every
  device. `fillVotes` answers No or Abstain for every living player still
  waiting, in one snapshot; a dead player's last vote is never answered for
  them. Each names its `ballot`, so one that arrives after the vote closed is
  refused, and answers follow the order they reach the server. A vote closes
  by itself only at a table the server runs, once every eligible player has
  answered (`finishVotingIfReady`); a Storyteller's vote stays open for
  `advance`. When a role replaces an answer, `active.counted`, `active.sway`
  and `ballots[].sway` say so in the Storyteller's view only.
- **The end of a day** (`engine/ruling.ts`, `view/ruling.ts`). At a
  Storyteller's table the day review waits for one ruling: `execute` or
  `noExecution`. `dayLeader` names whom the votes execute, or why nobody. With
  `resolve: true`, `execute` settles the death with the picks sent along and
  every death that follows and asks for nothing, all in one snapshot; a
  missing pick is refused. `finishDay` then starts the night, or the
  next day at once when an Amaterasu skipped it (`engine/skip-night.ts`,
  inside `beginNight`). It never ends the game: `rulesWinner` (Storyteller only) says that a side has won by the
  rules, and `end` announces it. `Game.noExecution` holds the day and, for the
  Storyteller and the recap, whom they spared. Every view carries the optional
  `noExecution`, true from the ruling until the next dawn, whatever the
  reason. `ruling`, with what each execution would ask for, is in the
  Storyteller's view only. At a table the server runs `finishDay` executes the
  leader and may end the game, and `noExecution` stays false.
- **Naming the winners** (`engine/ending.ts`). `end` takes the side and, for
  each Traveler whose goal the rules know (`travelerGoals` of the script), a
  yes or no in `traveler_<id>`; one that is not named wins by the rules. While
  the game runs it ends the game. After the end the same command corrects the
  result: the finished game is recorded again and its records, ratings, XP and
  Elo are settled from scratch, so any number of corrections comes to what the
  last one alone would have. MVP votes stay, the recap keeps one ending, and a
  canceled game cannot be corrected. The Storyteller's view has what the rules
  say (`rulesWinner`, `endControl`); nobody else's does.

## Data and dependencies

- State: one `Game` object per room, stored as parts in the Durable Object with
  a D1 projection ([architecture.md](architecture.md#data-ownership)).
- Saved tables must keep loading: add fields as optional and extend
  `saved-state.ts` when a shape changes.
- Feature flags can close the Rite or block new games
  (`lib/flags/game.ts`: `applyStartFlags`, `enforceKills`).
- Finished games feed social records through `lib/social/results.ts` (statements in `lib/social/records.ts`).

## Permissions and side effects

- Member credentials: `authMember()` / `auth()` in `lib/game/store.ts`.
- The Storyteller (`actor.host`) alone runs the host action list in
  `execute.ts`; players are limited to their own seat and choices.
- At a table the server runs (`Game.automatic`, and `Game.director` while
  a game is on) nobody holds those tools: a Storyteller's credential is
  refused, the organizer is a player who adds only `ORGANIZER_ACTIONS`, an
  override is refused from anyone, and the server's steps reach the engine
  through `lib/game/storyteller/effects.ts`
  ([ai-storyteller.md](ai-storyteller.md#the-table-and-its-organizer)).
- Writes persist changed parts and the D1 projection, broadcast views to
  sockets, and may schedule the table alarm.

## Extension and verification

Adding a command: add the handler in the matching `engine/`, `rules/` (both
scripts), `hms/` or `hof/` module, add it to the host list in `execute.ts` if
it is Storyteller-only, add it to `concurrency.ts` only if it is safe against newer state, then expose a
control in `lib/game/view/` (or `hms-view/`, `hof-view/`).

| Test                                                                                                                                              | Covers                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `tests/engine.test.ts`, `tests/voting.test.ts`, `tests/night-choice.test.ts`, `tests/assignment.test.ts`                                          | Core rules                                     |
| `tests/hms.test.ts`, `tests/hof.test.ts`                                                                                                          | Script rules                                   |
| `tests/saved-state.test.ts`, `tests/game-parts.test.ts`                                                                                           | Saved tables and part storage                  |
| `tests/concurrency.test.ts`, `tests/scoped-update.test.ts`, `tests/socket-client.test.ts`                                                         | Concurrent writes and transport                |
| `tests/integration.ts`, `tests/hof-integration.ts`, `tests/hms-integration.ts`, `tests/socket-integration.ts`, `tests/concurrency-integration.ts` | HTTP suites (CI; see [testing.md](testing.md)) |

Run one file: `npm run test:unit -- tests/engine.test.ts`.
