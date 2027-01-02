# AI Storyteller

## Scope and ownership

Code that lets the server make the Storyteller's choices. It decides
nothing about the rules: every choice it lists is checked by the same engine
code a human Storyteller's choice goes through, and it never uses an
override. The [Horrors decision matrix](horrors-decisions.md) says who owns
each decision; this page maps where the automation lives.

Human tables are unchanged. Nothing on this page runs unless a table was
made for the server to run ([The table and its organizer](#the-table-and-its-organizer)).

## Implementation map

| Path                                      | Responsibility                                                                                            |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `lib/game/storyteller/clues.ts`           | Truthful clue candidates for a working information role, their stable ids and digest, and previews        |
| `lib/game/storyteller/facts.ts`           | What players have been told, as structured facts with where each came from                                |
| `lib/game/storyteller/threads.ts`         | The story threads those facts open: Red Herrings, contradictions and revelations, and their limits        |
| `lib/game/storyteller/score.ts`           | The versioned scoring policy, the neutral pick and the ranking of one task's candidates                   |
| `lib/game/storyteller/pacing.ts`          | The table's tension, read once a night from public signs, and the mode it puts clue choice in             |
| `lib/game/storyteller/evil.ts`            | [What helps Evil](#what-helps-evil): the measure, and whether Evil is far ahead                           |
| `lib/game/storyteller/failed.ts`          | Every answer a failed ability may be given, weighed by it                                                 |
| `lib/game/storyteller/blend.ts`           | [How often](#a-lie-that-does-not-show) a working ability says each kind of thing, so that a lie does not show|
| `lib/game/storyteller/harm.ts`            | A Monster's fear, a Hunter's Haunt and a Fractured player's next role, weighed by it                      |
| `lib/game/storyteller/opportunities.ts`   | Each scored clue choice's record (available, eligible, changed, delivered) and the report built from them |
| `lib/game/storyteller/lookahead.ts`       | Offline only: recorded clue choices replayed under the live rule and a one-step lookahead, and the report |
| `lib/game/storyteller/recap.ts`           | The story notes of a finished game, built from delivered results before the server's state is dropped     |
| `lib/game/story-notes.ts`                 | The fixed sentence of each kind of story note, filled with the names the recap shows                      |
| `lib/game/storyteller/effects.ts`         | The typed steps the server may apply, each through the engine code a Storyteller's command reaches        |
| `lib/game/storyteller/director.ts`        | The server's turn: obligations, proposals, the exactly-once commit, receipts, restore and reload          |
| `lib/game/storyteller/table.ts`           | A table the server runs: its organizer, the organizer's actions, the join notice and lobby checks         |
| `lib/game/storyteller/setups.ts`          | The positive list: the setups the server deals, by table size, and the match of a dealt game to one       |
| `lib/game/storyteller/deal.ts`            | The server's deal: the setup drawn, the pins, the arrangements compared, their clue scores, the copy      |
| `lib/game/storyteller/start.ts`           | The organizer's start: the lobby check, the match secret, the deal and the hand-over, all or nothing      |
| `lib/game/storyteller/rite.ts`            | The one Night Rite the server plays, the organizer's switch for it and the vigils drawn from the secret   |
| `lib/game/table-object/director.ts`       | Runs the server's turns in the table's queue, one commit per step                                         |
| `lib/social/records.ts`                   | What a starting and a finished game write to D1; a game the server ran has no Storyteller                 |
| `lib/game/storyteller/fixture.ts`         | Lobbies of five to ten made-up seats and the eight-seat Lanterns example, for offline use and tests       |
| `lib/game/storyteller/lab.ts`             | Named replays of the example and the comparison report built from them                                    |
| `lib/game/storyteller/coverage.ts`        | The coverage report built from rehearsing every listed setup: results, roles, events, concentration       |
| `scripts/generate-clue-lab.mjs`           | Writes [the comparison report](storyteller-clue-lab.md) from the replays                                  |
| `scripts/generate-standard-coverage.mjs`  | Writes [the coverage report](storyteller-standard-coverage.md) from the rehearsals (`tests/rehearsal.ts`) |
| `scripts/generate-opportunity-report.mjs` | Writes [the opportunity report](storyteller-opportunities.md) from the same rehearsals                    |
| `scripts/generate-lookahead-report.mjs`   | Writes [the lookahead report](storyteller-lookahead.md) from the replays and rehearsals                   |

## Clue candidates

`clueOptions(g, taskKey)` lists every truthful clue for one open night task
and never changes the game or draws a random value.

- **Librarian.** One candidate per pair of other seats still in the game and
  Villager role dealt to one of them. A pair is the same in either order.
  The recipient's own seat is left out, because a pair with it names the
  holder outright. `librarianRefusal` gives the reason a combination is not
  a candidate (`same-seat`, `own-seat`, `wrong-role-type`, `no-holder` and
  so on); the truth test is `pairClueHolds`, the one `hofResolve` enforces.
- **Teacher.** One candidate per role dealt to one of the two seats beside
  them. The seats are always the two neighbors, so only the role is chosen.
  `teacherRefusal` gives the reason a role is not a candidate; the truth
  test is `neighborClueHolds`.
- **Refused tasks.** A task that is done, missing, not a clue the
  Storyteller chooses, or whose role is impaired has no candidates
  (`refused` says which). An impaired role's answer is not bound to the
  truth, so it never enters this path. A dead or departed role has no night
  task.
- **Identity.** A candidate id is the task key, the two seat ids in sorted
  order and the role id, so it does not depend on names or on the order
  players are stored in. `digest` identifies the whole option set the same
  way.
- **Preview.** `previewClue` resolves the task on a copy with `hmsResolve`
  and no override, and returns the recipient, the proposition and the words
  delivered. An illegal candidate throws there exactly as it would at the
  table. The Storyteller's picker defaults (`lib/game/hof-view/night.ts`)
  are presentation and are not candidates.

## Delivered facts

`facts.ts` records what a player was told at the moment the engine
delivers it, from the engine's own inputs: the seats, the role or answer,
the recipient and whether their ability was working. It never reads chat,
names, notebooks or message text.

- A clue fact is a Storyteller choice (`chosen`). A Detective's answer is
  not, and a Yes also records which seats answered for a Horror without
  being one (`mistaken`), read from the deal as it stood.
- `sound` is false when the recipient was impaired. An unsound fact is not
  evidence for anything.
- `shared` means the recipient made the fact public. It is never assumed:
  nothing sets it during live play, so a clue another player holds does not
  count as known to the table.
- A Detective's Yes about a pair with no Horror in it records which seat
  registered as one and why (`mistaken`, `via`): the Detective's
  designated Sinful Villager or a Sinful curse. A table the server runs
  always counts a Sinful curse as a Horror here; at other tables the
  Storyteller may answer No. The Detective's Sinful Villager is not
  tracked before that answer exists.
- `truth` is what each seat the fact is about was dealt when it was told.
  It lives beside the game only, like every fact.
- **Where it came from.** When the server's step is applied, the fact it
  delivered is stored with its provenance (`StoredFact`): the revision and
  epoch it was applied in, the obligation it answered (`source`), the id
  of the player's choice that step read (`choice`) and the receipt of the
  step. A correction never erases a delivery: after a reload throws
  revisions away ([Restore and reload](#restore-and-reload)) their facts
  stay, marked `corrected`, because the players were told. A corrected
  fact is evidence for nothing.
- `deriveThreads` is the first policy's reading of the facts: only the
  Detective's wrong Yes. The current policy reads the story threads below.

## Story threads

`threads.ts` works out, from the delivered facts alone and in the order
they were delivered, the questions real effects have opened that a later
truthful clue can speak to (`threadBook`, `bookFor`). The same facts give
the same threads however often or in whatever order they are supplied,
and nothing in a thread says what anyone believes.

| Template      | Opens when                                                                                                                            | Speaks to it                                           |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Red Herring   | A working Detective is told Yes about a pair with no Horror in it, because of the designated Sinful Villager or a Sinful curse        | A later clue naming that seat's real role              |
| Contradiction | Two comparable results cannot both hold and one of them was told to an impaired player                                                | A later clue naming the real role of the seat in doubt |
| Revelation    | A delivered clue tells two earlier facts apart: a seat both speak of, unsettled before, is settled by it with everything already told | The clue that revealed it                              |

- **Comparable.** The same kind of claim (two clues naming one role, two
  Detective answers, or a clue naming a Horror and a Detective answer)
  about the same seats or the holder of the same role, on the same night,
  with no seat changing role between them (`truth`), the answer about the
  seats the player chose, and one audience holding both: the same player,
  or a result made public. Results told privately to different players are
  never treated as known together. A Yes explained by a registration is a
  Red Herring, never a contradiction, and two working results that seem
  to disagree open nothing rather than being explained by a guess.
- **Stages.** A thread is open, then developed (a later result matches
  it), then offered (a clue that speaks to it reached a working player);
  each later fact moves it once. A delivery is an opportunity offered,
  never a sign that anyone understood. Only a recorded public act
  resolves a thread: the player who received the offered clue made it
  public (`shared`). A death, a vote or a nomination never does. A thread
  whose seat leaves the table is abandoned.
- **Limits** (`THREAD_SETTINGS`, `threads-1`): two threads open at once at
  a Standard table and three at a Plus table (more are declined and
  counted); one clue the server chooses per thread per cycle (a night and
  its day; `spentIn`); a thread fades by half for each full cycle with
  nothing new and expires after two; at most twelve kept, closed ones
  dropped first.
- **Corrections.** A corrected fact counts as delivered and opens, develops
  or offers nothing, so a branch that was thrown away seeds no thread.
- `relate` tells the scorer what a candidate clue would do: develop an open
  thread, reveal a new one, or neither, and whether the thread was already
  offered a clue this cycle or the open limit is full.

## Scoring

`rankClues` orders one task's candidates under the policy named by
`POLICY_VERSION` (`clue-utility-4`), or under a policy a game was dealt
with (`POLICIES`): `clue-utility-3` scores clues the same way and lets a
failed ability's answer [show that it is a lie](#a-lie-that-does-not-show),
`clue-utility-2` also draws everything [below](#what-helps-evil) evenly, and
`clue-utility-1` reads only the Detective's wrong Yes for connections. A game
dealt under any of them stays playable. It only orders them: it cannot add, remove or change a
candidate, so a clue never becomes true or false to fit a story. Each
feature is a value from 0 to 1 with a reason code.

| Feature     | Weight | Values                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Connection  | 30%    | 0.5 plus half the thread's freshness (1.0 when fresh) for developing an open [story thread](#story-threads); 0.9 reveals a new one; 0.7 names the same role as another player's sound clue with some seats in common; 0.4 repeats that clue's exact seats; 0 unrelated, a thread already offered a clue this cycle (`thread-spent`) or a revelation the open limit refuses (`thread-limit`) |
| Deduction   | 30%    | 0.1 the recipient was already told it, or it is public; 0.9 narrows a clue the recipient already holds; 0.8 names a Villager role; 0.7 names another role type                                                                                                                                                                                                                              |
| Pacing      | 15%    | Follows the night's [tension mode](#pacing-and-the-story-budget). Buildup: 1.0 opens a comparison, 0.2 develops or reveals a thread. Relief: 1.0 develops or reveals, 0.2 opens a comparison. Any other clue, and every clue on a steady night, 0.5. `clue-utility-1` reads no tension: 0.5                                                                                                 |
| Opportunity | 15%    | 0.8 the recipient is alive; 0.3 they are dead                                                                                                                                                                                                                                                                                                                                               |
| Variety     | 10%    | 0.9 minus 0.5 times the share of the last three chosen clues naming the same role type; 0.5 when no clue has been chosen yet                                                                                                                                                                                                                                                                |

- A feature with nothing to read is 0.5 and says so (`no-prior-evidence`,
  `steady`, `tension-not-tracked`, `no-recent-choices`).
- A penalty of 0.1 is taken off for each time beyond the first that a seat
  in the candidate was already named in a chosen clue. The result is kept
  between 0 and 1.
- The policy picks the best score. Exact ties fall in the order the seed
  gives, which is also the neutral pick's order, so with no evidence the
  two picks agree.
- `neutralPick` chooses among the same legal options from the seed alone,
  whatever has been told.
- `closeCalls` lists the options within 0.05 of the best. Live play never
  varies its pick among them: the one thing that could, what the players
  said to everyone, is closed in production and has a trial on staging
  ([public-claims.md](public-claims.md#when-it-may-change-a-clue)).
- `Ranking.inputs` is a digest of everything the ranking depends on: the
  policy and the round's settings, task, option set, seed, canonical
  facts, tension mode and story budget spent per thread. Facts supplied
  twice or in another order give the same digest.
- Each scored option names the thread it develops or would open
  (`ScoredClue.thread`), so a pick can be charged to it.
- `rankFor(g, task, facts, seed)` ranks beside a game without writing to
  it.

## Pacing and the story budget

`pacing.ts` reads the table's tension once a night, on the server's
first step of that night, from what every player has seen: never roles,
names, notes or chat.

| Input    | Share | From 0 to 1                                                                     |
| -------- | ----- | ------------------------------------------------------------------------------- |
| Progress | 25%   | How far the publicly living have fallen from the full table toward the last two |
| Ballots  | 25%   | The last day's closest ballot: 1 on its threshold, 0 two votes or more away     |
| Losses   | 25%   | Players publicly lost since the last reading; two or more is 1                  |
| Threads  | 25%   | Open story threads against the number allowed at once                           |

- The first night has no history: the level is 0.5 and the mode steady.
  Each later night moves the level 40% of the way to that night's
  reading (`smoothing`).
- Below 0.40 the table is quiet and the mode is **buildup**; above 0.75
  it is volatile and the mode is **relief**; otherwise **steady**. A mode
  is left only once the level has come back by 0.10, and a mode that
  changed is kept for one whole cycle, so a level hovering at a threshold
  cannot switch modes back and forth (`modeAfter`).
- The mode only moves the pacing feature. Nothing else reads it: no
  timer, vote, death, impairment or win.

A round copies its policy's settings when it starts (`DirectorState.tuning`:
weights, thread limits, pacing thresholds, story budget and what favors
Evil) and scores with that copy to the end, so a later release cannot change a game in
play. `clue-utility-1` and the neutral policy pin nothing.

The story budget limits how far a round's clues may stray from the
neutral picks. A scored pick that differs from the neutral pick spends
one from the round's budget (6) and one from the budget of the thread it
develops or opens (2 each). A thread whose budget is spent is scored as
one already offered a clue this cycle (`thread-budget`). Once the round's
budget is spent, every clue is the neutral pick: a clue is always given
and the choice is never left open. The separate budget for story-driven
kills and impairment is zero.

## What helps Evil

The rules leave some things to the Storyteller: what a failed ability is
told, and whom some deaths and curses touch. Each is chosen by one measure.

When an ability fails, its player need not be told the truth. `failed.ts`
lists every answer the rules allow and `evil.ts` weighs each by what it does
for Evil, in points with a reason:

- **Suspicion.** An answer that points at a Good player is worth more than
  one that points at nobody, and one that draws suspicion from the Horror
  counts for most, a Haunt for half as much. The same answer the other way
  round costs as much. Somebody dead or about to die counts for a quarter.
- **Claims.** An answer that bears out what an Evil player has said, or gives
  them a role from the masks, is worth more; so is one that makes a liar of
  the Good player who really holds a role.
- **Seeing through it.** An answer the player can tell is wrong is left out
  while there is another (`clash`): their own role in somebody else's hands,
  another answer about the same two players than they had before, nobody at
  a death where no Horror can hide, a curse a Good player would deny.
- **A lie in itself.** A false answer is worth 1 more than the true one: it
  may lead its player astray, whomever it names.

The best answer [of the kind drawn](#a-lie-that-does-not-show) is given.
Several within 0.10 of it are equal and the seed draws one. It is more often
false than true, and true where the truth serves Evil best: two Evil players
do have the same alignment.

When Evil is far ahead the answers are the true ones (`evilFarAhead`): at
least two living Evil players, two for every three living Good ones, and
that at least 1.3 times what the table was dealt.

### A lie that does not show

The best answer for Evil is often of one kind: two Evil players for the
Librarian, a Yes for the Lamplighter, a far-off number for the Carpenter. Told
every time, that kind would give the failed ability away to a group that plays
often. So each answer is of a kind, and `blend.ts` works out how often a
working ability would say each kind at this table now:

| Ability                                              | Kinds                                                                      | How often a working one says each                                                         |
| ---------------------------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Lamplighter, Tracker, Exorcist, Watchman, Mortician  | Yes or No; nobody, one or several; a visit to somebody who dies; a curse   | What it would say of each other player tonight                                             |
| Watchman, where the player watched dies              | One visitor or several                                                     | As many as there were: whoever came has to answer for it                                   |
| Carpenter                                            | The number of seats                                                        | Over every way to seat the players who register as Evil                                    |
| Librarian                                            | How many of the two are Evil                                               | Anybody may sit beside the Villager it names, who is Good. Never two Evil                   |
| Teacher                                              | The team of the role it names                                              | The teams of the other players                                                            |
| Mayor                                                | How many of the three roles a real Good player holds                       | Two, or one in ten times one                                                              |

Kinds are taken in order of their best answer. Each is told at most 1.75 times
as often as a working ability says it (`blend`), the next best kind gets what
is left, and the seed draws among them. A kind a working ability never says is
never told. So a failed ability sometimes gets the truth: most Lamplighters
hear No, and it is so. The Detective's and the Judge's two answers are each as
likely to be a lie, so nothing limits them.

When you change this, measure it: over some thousands of games (`playOut`), no
answer of an ability should be false much more often than all of that ability's
answers are.

### Who comes to harm

`harm.ts` weighs who comes to harm the same way, with no kinds:

- **Monster's fear.** A Good neighbor before any other, and of two Good ones
  the one whose ability would do more in the night to come. An ability that
  is spent, or fails anyway, does nothing. Never the Monster while somebody
  else can be picked. With Evil far ahead, any Good neighbor.
- **Hunter's Haunt.** The one Evil can best do without; any, when Evil is far
  ahead.
- **Fractured.** The false role when its answers mislead or it rests a
  strong ability. Each night a role was theirs more often than the other
  counts against it, so neither gives itself away. When Evil is far ahead,
  the real one.

What an Evil player has said is read from the roles and kills they declared,
which the game keeps in public. A real table's talk is not read for this. An
AI game also passes on what its players said aloud (`saidAloud`), and its log
gives the reason and what else was weighed. A real table keeps none of it.

Only a policy with `favor` in its settings weighs, and only one whose `favor`
has `blend` hides its lies. Under the neutral policy, and in games dealt under
one without `favor`, each of these is the
[neutral pick](#a-whole-game). A working ability is always told the truth.

### Opportunities

Under a scored policy that pins its settings, each Librarian or Teacher
clue the server gives leaves an `Opportunity` record beside the game:
when it was made (`first-night`, `post-discussion`, or `refresh` on a
night information roles learn again after a won Night Rite), the role,
the tension mode, and

- **available**: the legal options held a clue that develops or reveals
  a thread or opens a comparison;
- **eligible**: available, with more than one option and budget left;
- **changed**: the scored pick differs from the neutral pick (budget
  spent);
- **delivered**: the clue given ties to the story, whichever pick it was;
- the fact it left, so a report can see whether a thread it was offered
  to was later **resolved** by a recorded public act.

An impaired recipient's clue is recorded as a choice only. Nothing is
recorded when nothing ties to the story: a quiet game stays quiet. The
records go with the rest of the state when the game ends.

[storyteller-opportunities.md](storyteller-opportunities.md) counts them
over the rehearsals, by script, when and role. Regenerate it with
`node --experimental-strip-types scripts/generate-opportunity-report.mjs`
after changing the policy, pacing, budget or the rehearsals.

### One-step lookahead

`lookahead.ts` is an experiment, never run at a table: nothing a table
runs imports it. It asks whether looking one clue choice ahead would give
players better evidence than ranking each choice on its own. For a
recorded choice (`ChoiceCase`: the clue lab's replays, and each scored
clue a rehearsal gave, with the game and the server's state it was
worked out from, `casesFrom`), `compare`:

- ranks the legal clues as the live rule does and takes its pick, story
  budget included;
- finds the next scored clue the table would owe (`nextChoice`): later
  the same night, or on the earliest night a completed Night Rite could
  refresh the information roles;
- for each of the best few clues (`SEARCH_BUDGET.shortlist`) ranks that
  next choice under every reaction (`reactions`): carried on, a named
  seat executed, the next recipient lost, a named seat gone so its thread
  is abandoned, the Rite failed. Each reaction has a fixed prior weight
  (`SAME_NIGHT`, `LATER_NIGHT`, `RITE_COMPLETES`), no weight is 1, and
  executing the Horror ends the game first;
- picks by the clue's own score plus `FOLLOW_WEIGHT` times the next
  choice's expected score, keeping the live pick on ties, and keeps the
  live pick outright if the search would need more than
  `SEARCH_BUDGET.rankings` rankings.

It takes night choices, chat, notes and votes off the game before
anything is ranked, and reads no name or account. `PERSONALITIES` are
versioned weight sets over the same features, held to the same legal
clues, story budget and thread limits; the first is the live weights.
None is used live.

[storyteller-lookahead.md](storyteller-lookahead.md) compares the two
over every case and personality: picks changed, expected worth and story
links, the chance that both clues name the same seat, cost in rankings
and candidates, where branches end, failure cases and a verdict against
`EVIDENCE_BAR`. A gain that comes from aiming both clues at one player
does not clear the bar. The verdict never changes the live policy;
live search or another personality needs its own release decision.
Regenerate it with
`node --experimental-strip-types scripts/generate-lookahead-report.mjs`
after changing the policy, the search or the rehearsals.

## Comparison report

`lab.ts` holds the named replays (`LAB_FIXTURES`) and `labReport()`.
[storyteller-clue-lab.md](storyteller-clue-lab.md) is that report,
committed; regenerate it with
`node --experimental-strip-types scripts/generate-clue-lab.mjs` after
changing the policy or a replay. A replay that needs a clue after a
Detective's answer marks its second night as one on which information
roles learn again, as they do after a finished Night Rite.

## The table and its organizer

A table the server runs is made on purpose and stays one for good. It
carries `Game.automatic`: the organizer's seat and the account the
organizer's rights belong to (the account is in no view). A table without
it is run by a person and nothing here applies to it.

- **Making one.** `POST /api/session` with `action: 'create'` and
  `storyteller: 'ai'`, signed in, while the `ai` switch is on
  (`automaticEnabled`; the switch starts off and has no kill). Any other
  request makes a table its maker runs, so a client that knows nothing of
  these tables cannot make one by accident. `newAutomaticGame` seats the
  maker as an ordinary player. The route writes a player's credential for
  that seat and the seat's `account_seats` row in the same batch; no
  Storyteller's credential is ever written for the table.
- **What it is.** Horrors of Fearville Standard, five to ten seats
  (`AUTOMATIC_MIN_SEATS`, `AUTOMATIC_MAX_SEATS`, `seatLimit`), never a
  Sandbox, no Night Rite but the server's own
  ([The Night Rite](#the-night-rite)) and no custom role counts. Its games
  are rated until the organizer turns **Rated** off (`setRanked`, in the
  lobby), whatever the admin's `ai.rated` switch says. The
  lobby admits ten people and no more. Online Play is the maker's choice, as at
  any table. `automaticLobbyIssue` says in public words what a lobby still
  needs before a game can start, and every seat's view carries it
  (`storyteller.startIssue`).
- **Joining.** Nobody takes a seat without being shown what the table is.
  A join by code is answered with 409 and the table's notice
  (`tableNotice`: AI Storyteller, rated or not (`casual`), five to ten
  players, Online Play or in person); the seat is taken by the request that repeats the
  join with `storyteller: 'ai'`. An invitation lists the same notice
  (`IncomingInvite.automatic`) and is accepted the same way. A returning
  seat is never asked again. `components/ai-table-facts.tsx` words the
  notice on the join dialog, the invitation and the lobby.
- **The organizer** is the maker's seat: a player like any other, with no
  Storyteller's view, tools, inbox or tutorial. `organizes` is true only
  for that seat while its player is still at the table. On top of a
  player's commands the organizer has `ORGANIZER_ACTIONS` and nothing
  else. None can name a seat, a role or a choice: the Night Rite's switch
  carries one yes or no, the cancellation the stop it answers, and the
  rest nothing.
- **Bound to one account's own seat.** The table object checks every
  organizer action against its seat rows (`organizerCredential`): the
  credential is a player's, for the organizer's seat, not an admin's, and
  that seat belongs to the account in `Game.automatic`. A seat keeps the
  account it was first attached to, so a new device signed in to that
  account is the same organizer and nobody else ever is.
- **No way to become one.** No command names an organizer. When the
  organizer leaves or is removed (`removeMember`), the seat in
  `Game.automatic` is cleared and the rights pass to nobody: the table
  cannot start another game, and a game in progress runs on without an
  organizer ([Stops](#stops)). `returnToLobby` carries the mark into the
  next lobby unchanged.
- **No Storyteller.** A Storyteller's credential is refused by the table
  object (`authenticateMethod`, `seated`), by the engine
  (`requireAutomaticPlay`) and, if it ever reached a view, is shown what
  somebody with no seat would be (`view`). The admin console's
  `storyteller` command refuses these tables. Messages to the Storyteller
  are refused and the control is not offered, since nobody reads them.

## The Night Rite

A table the server runs plays the Night Rite only when its organizer
turns it on in the lobby (`automaticRite`, `setAutomaticRite`), and then
only the one listed configuration (`AUTOMATIC_RITE` in
`lib/game/storyteller/rite.ts`): timed windows with the view-only lock and
five-second turns, Escape Fearville and the Alchemist's Laboratory, the
usual opening night, threshold and private completion notices, and the
default puzzle tuning, never a published one. `certifiedRite` accepts that
configuration or the same with fewer of its puzzles, since the `rite` and
`rite.*` switches can turn one off (the switch is checked when it is
turned on and again at the start, `applyStartFlags`). It is listed for
every table size in `AUTOMATIC_RITE_SEATS` (five to ten), each played to a
result with every vigil solving its puzzle and with nobody touching one.
Any other Rite keeps the lobby from starting (`automaticRiteIssue`) and a
game from being handed over (`automaticIssue`). Every seat's view says
whether the Rite is on (`storyteller.rite`), and so do the join notice
(`tableNotice`) and an invitation to the table (`incomingInvites`).

- **Vigils.** `startAutomatic` draws them before any role is dealt, from
  the match secret and the seated players' ids (`drawVigils`, through
  `planVigils`): the same secret and seats draw the same vigils whatever
  the deal. No role, team, name or message is read. The puzzles are picked
  from the certified bank at once, from a hash of the secret, so the
  second night never waits for them; the secret itself is not kept.
- **Nobody runs the Rite.** `configureRite`, `riteForce`, `riteRedeal` and
  `ritePassTurn` are refused at such a table whoever sends them
  (`riteAction`), so no puzzle can be completed, closed or replaced except
  by its vigil playing it, and no refresh can be added.
- **The night around it.** Night choices close with the view-only lock,
  as at any timed Rite (`nightChoiceDeadlineFor`); the server's own window
  for them is not shortened. The server takes its steps during the puzzle
  window as a Storyteller would and waits for the window to end before
  dawn (`obligation`: `riteReady`), so a night is never cut short and a
  missing choice still stops it ([Missing choices](#missing-choices)).
  The Rite's clock runs through a stop; dawn settles the vigils' results
  once the night can go on.
- **What a completed Rite gives.** The engine's own dawn settles it
  (`resolveRite`): the one public line, each completed vigil's private
  notice, spent abilities returned once and, on the next night, the
  information roles in `REFRESH_INFO` woken if their rules allow
  (`refreshedInfoRoles`). Each refreshed task is an ordinary obligation of
  that night with its own key and receipt, and its clue is chosen like any
  other, so it can develop a thread an earlier result opened. Its
  opportunity record has the category `refresh`. A failed or switched-off
  Rite gives nothing, and words in the chat or the log never make a task.

## The deal

The organizer's `startAutomatic` deals and starts a game in one commit.
It is the only way a game begins at a table the server runs: the
Storyteller's `start`, the shuffle and every other setup command are
refused there.

- **In the table's queue, from the committed lobby.** The table object
  handles the command itself (`actions.ts`): the `ai` switch must still be
  on, the start switches are applied as for any start (`applyStartFlags`),
  and `startAutomatic` (`start.ts`) checks the lobby as it stands
  (`automaticLobbyIssue`: the organizer still at the table, five to ten
  real players on seats 1 to that many with no gap, the standard counts,
  no Sandbox, no Night Rite but the listed one). The command is never previewed. It carries the table revision
  the organizer's client last saw and is refused when anything a start
  is decided on changed since (`sawTableAsItStands`, `decidedOn`): a seat
  taken, left or swapped refuses it, a chat message or a move in the
  Village Square does not.
- **A secret per start.** `matchSecret` draws 32 random bytes on the
  server for this start. No request carries it and no view, message or log
  holds it. It becomes the seed of [the state beside the game](#the-state-beside-the-game).
- **The setup, from the secret alone** (`chooseSetup`). The table's size
  has its setups in [the positive list](#the-positive-list); the secret
  draws one of them evenly. A size with none (there is none from five to
  ten) deals nothing.
- **Pins next, from the secret alone** (`dealPins`). For each curse of the
  setup, which Villager role carries it and on which seat (no role and no
  seat twice); the Fractured player's second role, among the Villager
  roles nobody holds, and which of the two they have on night 1; which uncursed Villager role is the Detective's
  Sinful Villager and on which other seat, whenever a Detective is dealt
  or is a Fractured second role; which role the Executioner's target
  holds, any but the Horror's, the Jester's and their own; and, at seven seats or more,
  the Horror's three masks among the Villager roles nobody holds, the
  second role included. Each is an even draw among everything the setup
  rules allow. They are fixed before anything is compared and every
  arrangement compared carries the same ones, so no score or weight can
  move a curse, change the role it lands on, pick a target or choose a
  mask.
- **A bounded comparison.** `dealCandidates` lists at most
  `DEAL_CANDIDATES` (8) seeded arrangements of the roles not pinned to a
  seat. There is no wider search: when none passes, the start fails
  (`DEAL_FAILED`) and the organizer may ask again, which draws a new
  secret.
- **Dealt by the setup rules, on a copy.** `applyDeal` sends each
  candidate through the Storyteller's own commands (`choosePreset` or
  `setRoleSet`, `assignRole` for each seat, `start` with the curses, the
  second role, the Sinful Villager, the Executioner's target and the
  masks) on a copy of the lobby, never with an override, and `dealtAs`
  then checks the copy is exactly the setup and the deal: the right seat
  for every pin, the Sinful Villager uncursed, the second role not dealt,
  the target not the Horror, as many masks as `bluffsNeeded` says and
  none a dealt or second role. A refused candidate is dropped with its
  copy.
- **Two coarse scores** (`dealFeatures`, weights in `DEAL_WEIGHTS`), both
  read from the first night's legal clue lists ([Clue candidates](#clue-candidates)):
  `connection` is 1 when a Teacher's clue and a Librarian's clue can name
  the same role, `coverage` is 1 when a Teacher's clue can name a role no
  Librarian's clue can. The best total wins and equal totals are told
  apart by the secret. Neither score names a seat number, so turning or
  mirroring the table changes nothing, and nothing reads a name, an
  account, who organizes or anything about a player.
- **Why so little is scored.** Every preference is something a player who
  knows the policy could play on. Scoring where the evil seats are, or
  which kinds of role sit together, made a neighbor's role up to twice as
  likely or nearly impossible over many deals, and the distance between
  the evil seats is the Carpenter's own clue. With these two scores every
  role, curse and the Sinful Villager land on each seat about evenly and
  each pair sits each distance apart about evenly; a setup without both a
  Teacher and a Librarian is not scored at all, and the secret alone
  decides. The one visible preference is the Teacher's: at a Lanterns
  table of six or seven seats, where two neighbors fix much of the ring,
  one pair sits one distance apart up to about 1.8 times as often as an
  even spread would have it. `tests/storyteller-deal.test.ts` counts both
  over many secrets for every setup and fails on a pattern past its
  bounds; [the coverage report](storyteller-standard-coverage.md) prints
  the worst cell of each setup. Add a score only with that count still
  passing.
- **With scored choices off** (`scoringEnabled` false, see
  [Switches and recovery](#switches-and-recovery)) both weights are zero:
  every legal arrangement ties and the secret alone picks one. The pins
  and the setup rules are the same.
- **All or nothing.** The chosen copy takes the lobby's choice of a rated
  game (`ranked`), is handed to automatic play (`enableAutomatic`) and
  replaces the lobby in the same commit that writes the server's state.
  Until then the lobby is untouched: no role, pick or private message
  exists anywhere a seat could read it. Each seat is then told its own
  character by the usual private message. The game's progression snapshot
  is taken as for any start, with no Storyteller's account
  ([A finished game](#a-finished-game)).
- **Once.** A second `startAutomatic` finds a game already started and is
  refused, so a deal is never redrawn or sent again.

## The positive list

Public tables use `AUTOMATIC_SETUPS` in `setups.ts`, a complete Standard role set with its curses for
each table size from five to ten, three per size. Eight to ten seats use
the Storyteller's own role presets (Lanterns, Locked doors, Fear and fire,
`ROLE_PRESETS`) unchanged. Five to seven seats, where the catalogue has no
presets, use fixed sets written in that file, one per family, each with
the standard counts for its size and Balanced under the team strength
verdict. Below seven seats no curse is placed, no mask is drawn and no
evil introduction is made, as the standard counts and the setup rules
say; at seven the ordinary setup and introduction rules apply.

- `setupsFor(players)` lists a size's setups and `setupMatching(roles, curses)`
  names the setup a dealt game is, by its contents alone.
- Every active Standard role and every curse is dealt by some setup
  (`tests/storyteller-setups.test.ts`). `EXCLUDED_ROLES` names any role
  the server never deals; it is empty. A role goes there, with its reason
  in the decision matrix, when a rule it needs is not written yet.
- Nothing outside the list is dealt: a size with no setup cannot start,
  and a saved game whose roles or curses match no setup, or whose pins
  break a deal rule, is never handed to the server (`automaticIssue`).
- [The coverage report](storyteller-standard-coverage.md) rehearses every
  setup from fixed secrets both ways the table can vote and prints, by
  size, the games finished, their length, each role's steps, the rule
  events met and the deal's worst concentration. Regenerate it with
  `node --experimental-strip-types scripts/generate-standard-coverage.mjs`
  after changing the list, the deal or a rule; the setups test fails until
  it is current.

### Controlled Plus tables

Only a fixture with both `automatic.plus` and the Plus script can start
automatic Plus play. Public creation always selects Standard. Plus has a
separate list (`PLUS_SETUPS`) with the fifteen Plus presets at eight to
twelve seats and a Courthouse set for each larger count through twenty.
Each uses the counts for its size and the same bounded search. A Guardian's
ward is fixed independently of an Executioner's target. No custom counts,
Night Rite or Sandbox games are admitted.

Rebuild the task list after every effect. A Medium's choice wakes the
dead player at once and opens their choice inside the night's own window
(at least 30 seconds); a change of active role can open a fresh private
choice. The player supplies every
target, pass and Voodoo Doctor curse. A successful Fractured placement gets an
unused Villager outside the masks. The Exorcist acts before information.
The Mayor's two held roles and one mask use the neutral draw. Only the
server records redirected visits and the original questions behind them.

At the close of nominations a single qualifying leader opens a public
30-second review, including games with no Magistrate. The clock starts
when review actually opens. Only submitted declarations are ruled, at once,
in the order they were made and with the same public words whether they
are true or false. Expiry without a pardon lets execution proceed. A leader killed during
review is never replaced by a runner-up.

Run `npm run test:unit -- tests/storyteller-plus.test.ts tests/storyteller-plus-deals.test.ts`
for role chains, admission, result recording and recovery. Run
`node --experimental-strip-types scripts/profile-plus.mjs` for the
twenty-seat replay. After three warmups it measures forty local deals
and replays the Librarian and Teacher proposals and their in-memory
commits separately. Compare proposal p95 with the 100 ms target.
The heap sample includes the test harness. Storage and network latency
are outside the timed intervals.

## Automatic play

A game the server runs carries a mark, `Game.director`: the policy it is
played under (the scored one, `POLICY_VERSION`, or the neutral one,
`NEUTRAL_POLICY`), the round's id and, while the server has stopped, a
pause. A game without the mark is run by people, so every save from
before automatic play loads as a human table. The mark and the state
beside the game last from the deal to the game's end and no longer.
`automaticIssue` lists what may be handed to the server: only a dealt
game of a listed setup ([The positive list](#the-positive-list)) on its
first night at a table made for the server to run, with its curses, second
role, Sinful Villager, target and masks as the deal rules say, never a
Sandbox table, nor one with a Night Rite other than
[the listed one](#the-night-rite). A saved game that matches no listed
setup stays a human table.

### Who may do what

- **Players** keep their own commands (night choices, nominations, votes,
  notes) and gain one, `reopenChoice` (see [Missing choices](#missing-choices)).
  The server reads a submitted choice field for field.
- **The organizer** is one of the players
  ([The table and its organizer](#the-table-and-its-organizer)) and adds
  only `ORGANIZER_ACTIONS` (`storyteller/table.ts`): `automaticRite`,
  `setRanked` and, with Online Play, `automaticListening`
  ([public-claims.md](public-claims.md#the-agreement)) and `startAutomatic`
  in the lobby ([The deal](#the-deal)), `returnLobby` after a finished game,
  `directorRetry` after a stop the server may try again and `cancelRound`
  once a stop has no retry left (see [Stops](#stops)). Another seat asking for one is refused.
- **A Storyteller's credential** is refused outright. Every Storyteller
  command, rewind and edit is refused whoever sends it.
- **An override** is refused whoever sends it.
- **The server** never logs in as the Storyteller. It applies one of the
  typed steps in `effects.ts` (`night-task`, `death`, `target`, `dawn`,
  `day-end`),
  each calling the engine function behind the matching command. A step can
  carry no override, and anything that is not one of these steps cannot be
  applied. No client command reaches this path.

### The state beside the game

`DirectorState` holds the secret seed, the epoch, the consent revision, the
budget, the receipts and the delivered facts, and under a scored policy
the round's pinned settings, the latest tension reading, the story
budget left and the opportunity records. It lives in the table
object's metadata (`TableMeta.director`), is written in the same storage
transaction as the game and exists nowhere else: it is in no view, no
rewind snapshot and no saved copy outside the table object. Automatic
games take no rewind snapshots at all. It is dropped, with the mark, by
the server's first turn after the game ends, when a round is cancelled or
abandoned and when the table returns to the lobby: the secret, the
receipts and the facts never outlive their round.

A receipt keeps six fields: an opaque id, the obligation key (round, night
or day, task and occurrence), the policy, the revision it was committed
as, the budget left and the kind of step. Options, scores, reasons and the
revision a decision read are never stored. Receipts and facts are capped
(`RECEIPT_LIMIT`, `FACT_LIMIT`). The budget for story-driven kills and
impairment is zero.

### One decision, once

1. `obligation(g, now)` names the one thing the game is owed next, or says
   to wait. During the night it waits for the whole choice window. If a
   choice is still owed then, it asks for it again before any task is
   resolved ([Missing choices](#missing-choices)); otherwise it settles a
   queued death, then takes the night tasks in order, then gives an
   Executioner whose target is gone a new one, then dawn. By day it settles
   a queued death and gives a new target, waits while players and timers move the day
   on, and acts again at the day's review ([A whole game](#a-whole-game)).
   A task outside the supported list, or an impaired role with no rule
   for its answer, stops the game instead of guessing.
2. `propose` works out the step. A clue uses the pinned scorer over the
   stored facts. Under the neutral policy, or if scoring throws, the
   neutral pick among the same legal options stands in. What was thrown,
   here or by a step the engine refuses, goes back with the turn as
   `faults` for the table object to log
   ([server-foundations](server-foundations.md#http-helpers)).
3. `commitProposal` checks the proposal against the table as it now
   stands: round, epoch, consent revision, policy, table revision, phase,
   night and day, the obligation's key, the id of the player's choice it
   read and, for a clue that public talk moved, that talk's watermark. Any difference refuses it and changes nothing. A key that already
   has a receipt is refused as a duplicate.
4. The step, the receipt, the budget and the delivered fact are returned
   together and written by one `commit`. A fact is recorded only by the
   step that delivered it.

`directorTurn` does all four for the table object and turns any failure
into a pause with a fixed code (`SafeCode`), never an error text. The
table object calls it after each committed action and on the alarm
(`directMethod`), at most `DIRECTOR_STEPS_PER_WAKE` steps per wake;
`directorWake` tells `schedule` when the next turn is due.

### A whole game

The server carries a game of any listed setup from its first night to a
winner. Players nominate, vote and talk; the table's ordinary timers move
the day from discovery to discussion, nominations and the review. The
server takes only the steps below, and no chat or note decides any of them.

| Moment                                             | Step          | What decides it                                                                                                                                                                                 |
| -------------------------------------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Introductions (night 1)                            | `night-task`  | The engine, at seven seats or more, together with the start of the game. Dawn waits one night choice length after them                                                                          |
| Fractured                                          | `day-end`     | [What helps Evil](#what-helps-evil) picks the role the player has in the night that begins. Somebody cursed during a night is a `night-task`                                                    |
| Librarian, Teacher                                 | `night-task`  | The pinned scorer over the facts delivered so far ([Scoring](#scoring))                                                                                                                         |
| Detective, Judge, Lamplighter, Watchman, Mortician | `night-task`  | The engine's truthful answer to the seat's own choice                                                                                                                                           |
| Carpenter                                          | `night-task`  | The engine                                                                                                                                                                                      |
| Doctor, Basilisk                                   | `night-task`  | The seat's own choice; the engine records the save or the fear                                                                                                                                  |
| Succubus                                           | `night-task`  | The seat's own choice; the engine records whose vote is replaced tomorrow                                                                                                                       |
| Monster, Wraith                                    | `night-task`  | The seat's own choice (and the Wraith's hiding); the engine queues the death                                                                                                                    |
| A queued death                                     | `death`       | The engine settles it. A Monster's kill that goes through frightens one living neighbor, and a working Hunter's night death takes one living Haunt, each by [what helps Evil](#what-helps-evil) |
| An Executioner whose target is gone                | `target`      | The neutral pick among everybody `newTargets` allows, before the next morning at the latest. Only the Executioner is told                                                                       |
| A Vigilante's declared kill                        | `declaration` | The player declares it by day; the engine rules whether it works                                                                                                                                |
| Dawn                                               | `dawn`        | The engine, then `automaticWinner`: a game that is already won ends at dawn                                                                                                                     |
| The day's review                                   | `day-end`     | The engine carries out the vote, then, with any execution's death settled, ends the day and checks for a winner                                                                                 |

The answers of failed abilities, a Monster's fear, a Hunter's Haunt and a
Fractured player's next role are weighed by
[what helps Evil](#what-helps-evil). Under the neutral policy, and in a game
dealt before they were weighed, neutral rules decide instead. Each is
`neutralPick` over the legal options, fixed by the match's secret seed and
the obligation's key, so it is the same on every replay and reads nothing
the players said:

- **Monster's fear:** one of the engine's living neighbors of the victim.
  A prevented death frightens nobody.
- **Hunter's Haunt:** one of the living Haunts, when a working Hunter dies
  at night. A prevented death takes nobody. The Hunter, Tracker and Nightstalker
  are Plus roles: a Standard game holds one only if it was dealt it before,
  and the server then plays it on to its end.
- **Fractured:** the dealt role or the second role, each night.
- **Impaired Detective, Judge, Lamplighter:** Yes or No.
- **Impaired Watchman, Tracker:** what really happened, or one other
  living seat.
- **Impaired Mortician:** what really happened, or one Standard role's
  name, when the player chose a seat; a pass is a pass.
- **Impaired Carpenter:** a number from 1 to half the seats.
- **Impaired Mayor, Exorcist:** what a working one would be told.
- **Impaired Teacher:** any Standard role, for the two neighbors.
- **Impaired Librarian:** any two other seats and any Standard Villager
  role.
- **Impaired Doctor, Basilisk, Monster, Wraith:** no rule is needed; the
  engine makes the visit fail.
- **A working Carpenter with no two evil seats** (no distance to tell)
  has no rule and stops the game with `unsupported-task`, as does any task
  outside the list.

Each answer of a failed ability is recorded as an unsound fact where facts are kept
(Detective, Librarian, Teacher) and is never free text: it is one of the
answers the engine accepts for that field.

A Vengeful declaration is the player's own and is made by day. The day's
review waits one night choice length from the moment the player could
first declare (`declarationsSettle`: their death by day, or the dawn after
their death at night, kept in `owedSince`) before the day ends, so a short
day never discards it; a declaration still owed after that stays with the
player for the next day. The server settles the death it asks for as the
next step: a Good target dies, and for any other outcome the table is told
only "No one died." The reason stays in the private log, and the decision
kept for the recap holds the public line alone.

Keys name the round, the night or day and the occurrence (`…/n2/monster:…`,
`…/n2/death/<id>`, `…/n2/dawn`, `…/d2/day-end/1` and `/2`), so a step
taken once is never taken again, whatever order alarms and commands
arrive in. A game a person replays by hand from the same choices and the
same steps reaches the same players, messages and winner.

### Stops

A step the server cannot take stops the game with a pause and a fixed
code; it is never forced and never handed to a human Storyteller.

- **Try again.** A pause of reason `integrity` sets `automatic.retry` in
  the organizer's view only. `directorRetry` (organizer only, no
  arguments) clears the pause, marks the game `retried` and the server
  takes its turn again from the same obligation. If nothing changed it
  stops again, with a new bound. The command reveals nothing: the
  organizer still sees no role, no code and no reason. The first step
  that succeeds takes the `retried` mark off again.
- **Sealed.** A pause of reason `sealed` cannot be tried again
  ([Restore and reload](#restore-and-reload)).
- **No retry left.** `pause.lapsed` says the stop has nothing more to
  wait for: every missing choice's window ran out
  ([Missing choices](#missing-choices)), the server stopped again after
  the organizer asked it to try again, or the game is sealed. It sets
  `automatic.exit` in the organizer's view only, and nothing in any other.
- **Cancelling the round.** While `pause.lapsed` is set the organizer's
  controls hold `cancelRound`. The command carries the stop's id
  (`pause`, a hidden field of that control, in no other view) and
  `confirm: true` from the dialog's tick. It is refused unless that id is
  the current stop's and the stop is still lapsed, so it is settled in
  the table's queue against whatever came first: a reply, a reopened
  window or a retry gives the stop a new id or ends it, and the
  cancellation is stale; once the cancellation is committed the game is a
  lobby, so a request for more time and a late answer are refused.
  `cancelRound` (`lobby.ts`) throws the round away: everyone is back in
  the lobby with their seat, with one message that names nobody. There is
  no winner, no reveal, no recap, no MVP vote, no rating and nothing a
  result is worked out from; the commit is not one the result sync acts
  on (`effectful`). Recaps of earlier games, their votes and the session
  count are untouched, and the table's own storage drops the server's
  state with the mark. The next `startAutomatic` draws a new secret and
  so a new round id.
- **The bound.** A stop of any reason that has stood for
  `ABANDON_AFTER_MS` (24 hours from when it began; a reopened choice
  window does not extend it) ends the same way through `abandonGame`,
  with its own neutral message. `directorWake` asks for the alarm at that
  time, so an abandoned table needs nobody to open it. A game that is not
  stopped is never given up, however long it takes.
- **Without the organizer.** If the organizer has left, nobody can retry
  or cancel and no seat is offered either: the stop waits for the missing
  seats, who can still answer or ask for more time, or for the bound.

### Missing choices

The server never chooses for a seat: no target, no pass, whether the
choice is required or optional. A choice a seat was asked for and did not
send when its timer ended stops the night with a pause of reason `choice`
(code `choice-missing`). The code lives in `rules/choices.ts`, the server's
part in `director.ts`.

- **One new window each.** Every seat that still owes a choice gets a
  window of the table's night choice length (`ChoiceWindow` in
  `pause.windows`, by night task). Its id is the choice's round for that
  seat, so a reply to the ordinary window, to an earlier window or to
  another seat's window is refused. A reply counts only before the
  window's deadline; at the deadline it fails.
- **Private.** Only the owner's view carries the renewed `nightChoice`,
  with its own clock. Every view carries the same `automatic.waiting`
  flag for any pause, and nothing about the seat, the role, how many are
  missing or why. In automatic play a viewer's `nightChoiceDeadline` is
  their own, so another seat's window cannot be read from it. An
  Amnesiac's key and prompt stay opaque.
- **Kept.** Choices already sent are untouched, and a seat that answered
  cannot change its answer during the pause.
- **Resume.** A reply closes its window and gives the pause a new id. The
  last reply ends the pause, and the queue takes each task once in the
  same queue slot.
- **More time.** Once a window has run out, its owner alone may send
  `reopenChoice` (`automatic.reopen` is set in that seat's view only). It
  opens a fresh window with a new id and a new pause id. The command takes
  no arguments and is recorded in no decision list.
- **The way out.** When every window has run out, one server turn sets
  `pause.lapsed` and the organizer's view carries `automatic.exit`: a flag
  only, never whose choice is missing. Any reply or new window clears it,
  so with several seats missing it needs all of their windows to have run
  out. After that turn the server asks for no wake until a person acts
  or the stop's bound runs out. The organizer may then cancel the round
  ([Stops](#stops)).

A missing vote is not a missing choice: the ballot closes on its timer and
counts it as an abstention, as at any table. A table people run is
unchanged: its window closes when the last choice is in, the Storyteller
decides after the timer, and `reopenChoice` is refused.

### Restore and reload

- A woken table restores the state from its own storage and carries on at
  the same obligation.
- A marked game with no state, with a state of another version, or pinned
  to a policy this build does not know is **sealed**: paused for good,
  never continued on a guess and never handed to a human Storyteller.
- When the game is reloaded from outside (an administrator's revision, or
  a saved copy that refused the table's write), `directorAfterReload`
  drops the receipts of the revisions that were thrown away and marks
  their facts corrected (they stay recorded as delivered and are evidence
  for nothing; if the server delivers the same fact again, that delivery
  counts), drops their opportunity records and gives back the story
  budget they spent, drops a tension reading taken on a later night than
  the reloaded game's, raises the epoch so earlier proposals are stale,
  and the next turn pauses with `state-replaced`.
- `withdrawConsent` forgets what players made public and raises the
  consent revision. Receipts and applied steps are unchanged.

### A finished game

A game the server ran ends like any other: the winner, the full reveal,
the recap and one MVP vote for every seat. What it writes is a game with
no Storyteller (`lib/social/records.ts`, `deriveResult`).

- **Every seat gets a player's outcome.** The start takes the usual
  progression snapshot (`prepareProgression`): each seat's account, so its
  XP and record are kept, and what it can win or lose. The finished game's
  `game_players` rows are, column for column, those of a game a person ran
  with the same seats, votes and choice of **Rated**: base XP, MVP share,
  the seat's account, role and outcome, and the Elo change. A guest's row joins their account when they save the seat
  (`linkSeatRecords`), once.
- **The organizer is one of them.** One row, one MVP vote for another
  player and no other reward.
- **No Storyteller exists to reward.** The `games` row has no
  `host_account` (none is looked up, at the end or later) and `host_xp` 0. Votes filed under the Storyteller count for nothing (`mvpShares`).
  The recap carries `storyteller: 'ai'`, in the table's state and in
  `games.recap`: recap screens show no Storyteller rating for it,
  `rateStoryteller` refuses it (`NO_STORYTELLER_TO_RATE`) and no account
  can be linked as its Storyteller afterwards.
- **Rated as its lobby said.** A rated game follows
  [the same Elo rules](social-system.md#ranked-elo) as one a person runs,
  its accounts' rated-game locks (`ranked_seats`) included. With **Rated**
  off `ranked` is 0, no lock is taken and no Elo changes. An
  [AI game](ai-games.md) is never rated. In a rated game nothing players
  say can weigh in a clue, whatever the switches allow (`mayInfluence`).
- **Once.** The result is keyed by the table's code and the game's start,
  so a repeated sync, a late MVP vote, the return to the lobby and another
  round update the same rows or write new ones for the new game; nothing
  is counted twice. A cancelled or abandoned round is never in the `ended`
  phase and writes nothing.

### Story notes

A finished game's recap can explain up to six turns of its story, under
**How the story turned**, in plain sentences (`lib/game/story-notes.ts`):

- **A Red Herring:** "Night 2: Ada was told Yes about Ben and Cy. Neither
  is a Horror: Ben, the Watchman, is the Detective’s Sinful Villager and
  registers as a Horror to them." A cursed Sinful seat reads "carries the
  Sinful curse and was seen as a Horror" instead.
- **A contradiction:** whose two results cannot both be true, and whose
  matches the deal ("Ben was the Watchman"). It never says why the other
  was wrong.
- **A revelation:** whose clue, read with whose earlier clues, places the
  role on a seat.

The server builds them once, when the game reaches a result, from the
story threads of the results it delivered (`lib/game/storyteller/recap.ts`,
`storyNotes`), just before its own state is dropped (`finished` in
`director.ts`). A note needs every result it rests on to have reached its
player through an applied step and never been withdrawn, and every seat it
names to be at the table still. The notes read nothing else: no chat, no
notes, no names, no scores and no guess of what anyone believed. A game a
person ran, a stopped, cancelled or abandoned round, and a game whose
results opened no thread have none.

The notes go into the game's recap (`Game.storyNotes`, then `recapOf` in
`lib/game/lobby.ts` and `games.recap`). They reveal what the full reveal
already shows, such as the Detective's Sinful Villager, so only the game's
players see them: the table view leaves them out of every recap the viewer
was not seated in, and `/api/social/recap` serves a recap only to its
participants. Deleting an account removes every note that names its seat
(`anonymiseSeat`), and a recap drops a note naming a seat it no longer
shows.

### Switches and recovery

Two switches, both in the admin console's AI Storyteller group
(`lib/flags/catalog.ts`). Neither has a kill: no switch ends a running
game. The group's other two are about what players say
([public-claims.md](public-claims.md)).

| Switch       | Starts | Off means                                                                                                    |
| ------------ | ------ | ------------------------------------------------------------------------------------------------------------ |
| `ai`         | off    | No new table the server runs and no new game at one. Games under way go on, with neutral picks               |
| `ai.scoring` | on     | Tables and starts stay open. New games are dealt and played on neutral picks, and games under way change too |

- **Scored only while both are on** (`scoringEnabled`).
- **A game under way changes once, in a commit of its own.** Before a
  wake's first step the table object reads the switches (`knownFlags`);
  when scoring is known to be off, `withoutScoring` moves the game's mark
  and the state beside it to `NEUTRAL_POLICY` together and raises the
  epoch, so a step worked out under the scored policy can no longer be
  applied. What was already applied stays, and each receipt names the
  policy it was taken under. The game never changes back.
- **Unknown is not off.** Switches that could not be read (no cached copy
  and a failed read) change no game.
- **Under the neutral policy** every supported obligation still has a
  step: the engine's own results, the players' choices and `neutralPick`
  where a clue was scored. Where no supported step exists the game stops
  as it always does ([Stops](#stops)), for the organizer to retry or
  cancel. Closing the pilot never hands anybody a Storyteller's access.

### AI games

An admin's [AI games](ai-games.md) are run by the same deal, clue, pick and
director code. They may ask for what a real table cannot:

- **A style** (`styles.ts`): other weights for the parts of a clue's score.
  A real table keeps the policy's own weights, which are those of Balanced.
- **A role set off the positive list**, as long as it keeps the script's
  counts, and a role fixed to a seat (`AskedSetup`).
- **An account of each choice** for the game's log: `rankedClues` works out a
  clue's scores again, and the plan of a step adds each neutral pick to the
  `draws` it is given. A real table asks for neither and stores no option and
  no score.

## Extension and verification

| Test                                                           | Covers                                                                                                                                                                                                                                                           |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/storyteller-clues.test.ts`                              | Every Lanterns candidate against the engine, refusals, no side effects, larger deals                                                                                                                                                                             |
| `tests/storyteller-score.test.ts`                              | The named replays, the Teacher reversal, threads, private and public clues, replay, no writes, the report                                                                                                                                                        |
| `tests/storyteller-threads.test.ts`                            | Story threads: comparable results, what is never a lie, one thread per contradiction, offered versus resolved, limits, fading, expiry, corrections, provenance                                                                                                   |
| `tests/storyteller-pacing.test.ts`                             | Tension modes on one pool, no flapping at a threshold, public signs only, pinned settings, the spent budget, invariant outcomes, opportunity records and the report                                                                                              |
| `tests/storyteller-rite.test.ts`                               | The Night Rite: a refresh only after a completed Rite, its clue building on an earlier one, the lock and the whole window, no forcing, a missing choice and a restart during the window, the organizer's switch, vigils from the secret, every listed size       |
| `tests/rite-play.ts`                                           | Vigil members' devices playing their puzzles from their own views, for the play helpers                                                                                                                                                                          |
| `tests/storyteller-lookahead.test.ts`                          | The lookahead: the live rule picks each recorded clue again, no player input or name is read, every reaction is weighted, terminal and no next choice, the budget, personalities on the same limits, the verdict, nothing live uses it                           |
| `tests/storyteller-recap.test.ts`                              | Story notes: a whole game's Red Herring, only its players see them, the D1 record, account deletion, provenance, the sentences, the limit                                                                                                                        |
| `tests/storyteller-director.test.ts`                           | What may be handed over, client refusals, one step per turn, exactly-once, stale proposals, restore                                                                                                                                                              |
| `tests/storyteller-organizer.test.ts`                          | A table the server runs: its maker is a player, organizer rights on one seat, what may start                                                                                                                                                                     |
| `tests/storyteller-deal.test.ts`                               | The deal: complete and legal, refused deals, pins no weight moves, no seat patterns, all or nothing                                                                                                                                                              |
| `tests/storyteller-cancel.test.ts`                             | Cancelling a round: only once no retry is left, the race with more time, nothing left behind, the bound                                                                                                                                                          |
| `tests/storyteller-choices.test.ts`                            | A missing choice: the stop, private windows, late and foreign replies, more time, the organizer's flag                                                                                                                                                           |
| `tests/storyteller-game.test.ts`                               | Whole games to a Good and an Evil ending, replay by hand, neutral rules, noisy delivery, stops, the bound                                                                                                                                                        |
| `tests/storyteller-failed.test.ts`, `storyteller-harm.test.ts` | What helps Evil: each failed ability's answer and who comes to harm, claims, seeing through it, Evil far ahead, neutral and earlier policies                                                                                                                     |
| `tests/storyteller-pilot.test.ts`                              | Eight devices and no Storyteller to a result in D1, the matched game of a person, rated and not, no double results, recovery                                                                                                                                                         |
| `tests/storyteller-standard.test.ts`                           | Every listed setup to a result both ways; Doctor, Hunter, Banshee, Basilisk, Judge, Tracker, Mortician, Amnesiac, Fractured, Vengeful, Sinful; tables outside the list                                                                                           |
| `tests/standard-roles.test.ts`                                 | The Vigilante, Pastor and Succubus at Standard AI tables to their end, a declared kill included; a running Standard game that holds a Hunter, Tracker and Nightstalker                                                                                           |
| `tests/storyteller-setups.test.ts`                             | The positive list: complete, Balanced, no two sets of either version the same, every Standard role and curse covered, nothing Plus-only; the coverage, opportunity and lookahead reports are current and the lookahead replays the clues given                   |
| `tests/director-table.ts`                                      | A unit-test table: the real queue, storage and server-turn method, with a log of every event                                                                                                                                                                     |
| `tests/director-play.ts`                                       | Plays a scripted game at that table and replays its log by hand with Storyteller commands                                                                                                                                                                        |
| `tests/pilot-table.ts`                                         | That table with a migrated database, accounts and the result sync, played by five to ten devices' own views                                                                                                                                                      |
| `tests/rehearsal.ts`                                           | Plays every listed setup from fixed secrets, and one game per size with the Night Rite, for [the coverage report](storyteller-standard-coverage.md), [the opportunity report](storyteller-opportunities.md) and [the lookahead report](storyteller-lookahead.md) |

`tests/automatic-table-integration.ts` runs the compiled Worker: the
switches, a table with no Storyteller's session, eight devices over HTTP
and sockets (one of the sizes the list allows), the organizer's start and the game it saves. It plays no whole game,
because the night and day clocks run in real time: it writes the end of one
into its saved copy to read what a rated and an unrated game do to Elo, beside
a person's games with the `ai.rated` switch on and off.

`tests/concurrency.test.ts`, `tests/saved-state.test.ts`,
`tests/game-parts.test.ts` and `tests/hidden-info-leak.test.ts` each hold
the automatic-play case for their subject.
