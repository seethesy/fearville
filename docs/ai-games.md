# AI games

## Scope and ownership

An admin can have the server play whole games by itself: every seat is a CPU
player and the [AI Storyteller](ai-storyteller.md) runs the table. The rules
are the live engine's. This code decides only what the players do, keeps the
account of what happened and never changes a real table.

AI games cover Horrors of Fearville Standard (5 to 10 players) and Plus (8 to
20). No AI model plays a seat: a CPU follows coded rules, so a game needs no
key and costs nothing outside the Worker.

## Implementation map

| Path                                                      | Responsibility                                                                                             |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `lib/game/cpu/`                                           | A CPU player: what it remembers, what it believes, and each choice it makes                                |
| `lib/ai-games/settings.ts`                                | The settings of a game and the check of what an admin asks for                                             |
| `lib/ai-games/mix.ts`                                     | Who sits at each table: the choices left open, the table mix, and the draw for one game                    |
| `lib/ai-games/again.ts`, `reopen.ts`, `refit.ts`          | Settings used once more: on the old deals, from an older build, and at a table of another size             |
| `lib/ai-games/templates.ts`, `more-service.ts`            | Setups under a name that every admin shares, and what a saved game or run was started with                 |
| `lib/ai-games/key.ts`                                     | What every setting means, in words, with the numbers it is played by                                       |
| `lib/ai-games/role-sets.ts`                               | The role counts for each script and size, and sets drawn or picked within them                             |
| `lib/ai-games/match.ts`                                   | One game from its deal to its end, moment by moment, and its replay from a seed                            |
| `lib/ai-games/moment.ts`                                  | One moment: the clock, the Storyteller's turns and what each player does                                   |
| `lib/ai-games/rooms.ts`                                   | Private conversations: who is in each, who hears a line said there, and who answers it                     |
| `lib/ai-games/teller.ts`                                  | What the AI Storyteller did in a turn, with the options it weighed                                         |
| `lib/ai-games/breaker.ts`                                 | The moves a Breaker tries that must be refused                                                             |
| `lib/ai-games/checks.ts`                                  | The rules a game is held to after every change, and the search of a page for secrets                       |
| `lib/ai-games/events.ts`                                  | The events a game is made of. The log, the figures and the downloads all start from them                   |
| `lib/game/storyteller/styles.ts`                          | The AI Storyteller's styles: weights for the parts of a clue's score                                       |
| `lib/ai-games/keeper.ts`                                  | A run on the server: its clock, its alarm, and what is kept between two wakes                              |
| `lib/ai-games/pace.ts`                                    | How long games take at each speed, for the estimates the pages show                                        |
| `lib/ai-games/setups.ts`                                  | The list of sets on the setup page, before they are added together                                         |
| `lib/ai-games/queue.ts`, `queue-service.ts`, `objects.ts` | The queue of runs: which is played next, what an admin changes, and the objects that play them             |
| `lib/ai-games/entries.ts`                                 | Every event in words: the one account the page, the Markdown and the JSON all give                         |
| `lib/ai-games/log.ts`, `markdown.ts`                      | A finished game's log, for programs and for reading                                                        |
| `lib/ai-games/stats.ts`                                   | What each player did in a game                                                                             |
| `lib/ai-games/enjoyment.ts`, `parts.ts`                   | The enjoyment score: its seven parts and their weights, and how a log is measured for each                 |
| `lib/ai-games/rescore.ts`                                 | Scores saved games with the formula in use, a little every hour                                            |
| `lib/ai-games/marks.ts`, `marks-store.ts`                 | The questions for a reader outside the app, the file of marks that comes back, and what is kept of it      |
| `lib/ai-games/pairs.ts`, `pairs-store.ts`                 | Which of two games people find more fun: the next pair, the answers, and the weights that would agree best |
| `lib/ai-games/summary.ts`                                 | A game in a few lines, for a person to compare with another                                                |
| `lib/ai-games/record.ts`                                  | What a run writes to D1: runs, games, seats and logs                                                       |
| `lib/ai-games/filters.ts`, `rates.ts`                     | Which games an admin is looking at, and the table of win rates as they have it, both kept in the address   |
| `lib/ai-games/library.ts`                                 | The figures, the list and deleting                                                                         |
| `lib/ai-games/many.ts`                                    | What is done to many games at once: which ones, and the next step                                          |
| `lib/ai-games/kept.ts`                                    | Whether a game has its log, and whether it can do without                                                  |
| `lib/ai-games/download.ts`, `zip.ts`                      | The summary, the two CSV files and the zip, sent as they are made                                          |
| `lib/ai-games/service.ts`                                 | What an admin may ask for, behind `app/api/admin/ai-games/`                                                |
| `lib/ai-games/draft.ts`, `watch.ts`, `figures.ts`         | What the pages work out: the setup kept legal, a log's filters, numbers in words                           |
| `components/admin/ai-games/`                              | The **AI games** tab: the record, a running game and New AI game. Styles: `app/styles/ai-games.css`        |

## CPU players

A CPU is given a `Sight`: its own page (`view()` in `lib/game/view.ts`, the
page a person in that seat would be sent), the record of what the whole table
has seen, and its own memory of both, with what was said to it in private.
`lib/game/cpu/` imports nothing that
holds the game itself, and `tests/cpu-sight.test.ts` fails when it does.

Each choice is a `Decision`: what was chosen, the reason in words, the other
choices considered with their scores, and whether it followed a hunch.

- **Archetype** sets what a player does with what they know: how much they
  talk, how soon they nominate, how far they follow others, how they claim.
- **Skill** sets how much they notice. New players miss contradictions and
  keep to what they were told last. Expert ones weigh every claim against
  every other.
- **Hunches** is how often, from 0 to 100, they follow a hunch instead of the
  best choice they see. It starts at 20. See [below](#hunches).

Archetype and skill start on **Random** for every player, and an admin can
set either for one player or for everyone. What is left on Random is drawn for
each game from that game's seed (`gameOf` in `settings.ts`, `drawCpus` in
`mix.ts`), each kind as likely as the next. A Breaker is never drawn: it sits
down only when it is asked for. The settings of a run keep `''` for Random. A
game, its log and its rows in D1 only ever hold what was drawn, so no figure
has a player called Random.

The **Table mix** (`Mix` in `mix.ts`) says how many of each kind the whole
table has. Archetypes and skills are mixed apart, and each kind is off, in the
mix or an exact number. Exact numbers are met first, and a player set by hand
counts as one of them. The seats left over are drawn from what is in the mix,
or, when nothing is, from every kind that has no number of its own. The kinds
are then dealt to the open seats in an order of the game's own. `planOf` says
what is still open and `mixIssue` why a mix cannot be seated. The page shows
both, and `readRun` refuses such a mix on the server too.

A CPU's claims are typed (`Claim` in `types.ts`), never free text, so another
CPU can weigh them. Two claims that cannot both be true lower the trust in the
people who made them. A bluff is a role the player has reason to think nobody
else holds, and an able one keeps to what the town already knows for certain.

### Private talk

During Discovery a player whose turn it is to speak first chooses where to be
(`company.ts`): at the open table, aside with somebody, in a conversation that
is going on, or where they are. Then they say something to whoever is there.

- **Whoever is taken aside can say no.** An able player does when they think
  the one who asks is Evil. There are no locks, knocks or invitations, and
  anybody can join or leave. Dead players take part.
- **A private line is known to everybody inside and to nobody else.** It is
  kept in the memory of each (`Mind.heard`), never in the public record. Who
  joins later has not heard what came before. `heardBy` (`hearing.ts`) is what
  one player has heard in all, and `shared` is what they know that those around
  them have heard too, so nobody says one thing twice to the same people.
- **Everybody sees who stands together** (`PublicRecord.rooms`, `together`) and
  never what was said. Two players who talk alone on several days, one of them
  strongly suspected, are a slight hint to a Skilled or Expert player.
- **The day begins at the open table**, so every Discovery has public talk.
  All conversations end when Discovery does.
- **A private line is answered sooner**: the listener's next turn to speak
  comes forward. Nobody gets more turns than without private talk.
- **The AI Storyteller is given public lines only** (`saidAloud`), and no real
  table has any of this.

### Hunches

A person seldom plays the best choice every time. A hunch (`hunch.ts`) is a
choice that costs a little and has a reason a person would give:

| Kind                | What happens                                                        | Likeliest for |
| ------------------- | ------------------------------------------------------------------- | ------------- |
| Near miss           | Another choice looked almost as good                                | Bluffer       |
| Gut feeling         | A good or bad feeling about somebody, which lasts three days        | Chaotic       |
| First suspicion     | They keep to whoever they suspected first                           | Sleuth        |
| Following the table | They vote with most of the table, or believe the loudest accusation | Follower      |
| Slip of memory      | They forget or mix up something they learned at night               | Quiet         |

- **Skill bounds the cost** (`REACH`): an Expert's largest mistake is smaller
  than a New player's, and small ones are more common than large ones.
- **No hunch works against the player's own side** as they see it.
- **The log names the kind** and says the reason as a sentence.
- **Games from before there were hunches** keep their Randomness, the chance of
  any legal choice. `CpuSettings` has `hunches` or, without it, `randomness`.
  Such a game shows and downloads as Randomness, a run of them that is still on
  finishes by it, and no average mixes the two. Opened with Run again or as a
  template, it starts with Hunches at the same figures and the page says so.

### Whom to trust and what to share

A Good player weighs each time what to say of their role and of what they
learned (`share.ts`):

- **Who would hear it.** At the open table somebody Evil always does. In
  private it is the chance that one of those inside is Evil, as far as the
  player can tell from results, claims, votes, tells and talk.
- **What Evil would gain.** A Detective's role is worth hiding, a Librarian's
  hardly (`WORTH`). A result tells the role of whoever learned it. So does the
  reason for an accusation, and a player who hides their role calls it a hunch.
- **How much it matters now.** Somebody who is accused by several, up for
  execution or dead has little left to hide. When the next vote can end the
  game, an able player tells everybody what they know.

Skill decides how much a player minds (`CARE`) and how well they judge. A New
player trusts whoever seemed honest at first or confides in them. Trust
(`trusted`) can be wrong, and then Evil knows what that player was told.

- **Passing it on.** A player can repeat what somebody told them in private,
  and says who it was (`told` in `types.ts`). It counts for less than the
  person's own words (`HEARSAY`), and not at all to whoever heard those.
- **Two stories.** Players who compare notes this way find out whoever told
  them different things, and an able one tells the table.
- **The log** says whom a player trusted when they shared something in private,
  and once a day why they keep their role to themselves (`keeps`).

How often a Good player lies about their own role does not depend on any of
this.

### What Evil settles in private, and its stories

Evil players who were told of each other agree at night who claims what
(`pact.ts`), and meet in private by day to settle the rest (`plot.ts`):

- **The plan.** Each says what others told them in private. Then they agree whom
  to push for execution, which of them is in danger, who claims what from then
  on and whom the Horror kills next. The plan is in the memory of those who were
  there (`Mind.plot`) and weighs on their accusations, votes, claims and kill.
- **The price.** Everybody sees who stands together. An able Evil player weighs
  that (`SEEN`), so the same two seldom meet two days in a row. They part once
  the plan is made, and keep away from whoever is in danger.
- **No plan without knowledge.** With five or six players nobody is told of
  anybody, so nobody plans. A check fails when somebody else has the plan.

An Evil player can tell one listener another role than the last, or another
suspect (`tales.ts`), also where Evil is not told of each other:

- **Skill decides to whom.** An able one does it when the listener has the role
  they claim, or when the two are unlikely to compare notes, and goes on with the
  story each of them heard. A New one does not remember who heard what.
- **Archetype decides how boldly.** A Bluffer does it most, a Quiet player least.
- **Good players notice only by comparing notes.** See Two stories above.

The log shows each plan with what was said before it, and marks a story that
differs from one told earlier.

### Accusations and their reasons

A player who accuses somebody says why (`Ground` in `types.ts`, `reasons.ts`):
a result, claims that do not fit, a vote, a tell, silence, or only a hunch.

- **The reason counts, not how many voices.** Ten players who name the same
  result are one reason. Somebody who only goes along with another says so, and
  adds nothing.
- **A reason is worth what the listener makes of it.** A result counts by how
  far they trust whoever learned it and whoever says so. A hunch counts a
  little. An able player gives no weight to a vote, a clash or a tell they can
  see for themselves, because they have weighed it already.
- **A false reason falls back on whoever gave it.** A listener who knows that
  there was no such vote or result doubts that player instead. New and Casual
  Evil players give such reasons now and then, an Expert never does. The log
  marks a made-up reason, and its Why has what really moved them.
- **First impressions settle ties.** Before anybody has spoken, each player
  likes or doubts each other one a little (`Mind.leans`), from the game's seed.
  Without them, players with the same evidence would all name the same seat.
- **A log or game from before reasons were given** still opens and goes on.
  Such an accusation counts as a hunch.

### What able players weigh

- **A Jester** (`jester.ts`). Only where the script and size can have one. A
  player who asks to be executed, or claims what cannot be true, reads more
  like a Jester. A vote or nomination then costs more, unless the evidence that
  they are the Horror is stronger.
- **When to shoot.** A Vigilante has one shot, so an able one holds it until
  the evidence is worth it, their side is one death from losing, or they expect
  to die.
- **Where the curse does most** (`curse.ts`). A Voodoo Doctor weighs what each
  player has claimed, whether they will live long enough, and which curse spoils
  that ability. An able one can wait a night when nobody has said anything.
- **Evil's agreement** (`pact.ts`). From seven players, where Evil is told of
  each other, they agree who will claim what before anybody speaks. The plan is
  in the memory of Evil players only. Somebody whose role was claimed first by
  another player picks a free one. With five or six there is no plan. What they
  settle later is [above](#what-evil-settles-in-private-and-its-stories).
- **Tells** (`tells.ts`). A CPU sometimes gives something away while it talks,
  such as a long silence. It happens to honest players too, and more often to a
  liar, least of all to an Expert one. Everybody at the table sees it. How much
  a player makes of one depends on their skill, and one alone convicts nobody.
  Tells exist only between CPU players: a real table has none.

### Measuring a change to the bots or the rules

`scripts/compare-balance.mjs` plays the same deals under two checkouts and
compares who wins, with the margin of each difference. It needs no server, no
database and no key, and no check runs it:

```
git worktree add ../fearville-before origin/main
ln -s "$PWD/node_modules" ../fearville-before/node_modules
node --experimental-strip-types scripts/compare-balance.mjs \
  --before ../fearville-before --games 200 --out report.md
```

The same input gives the same numbers. A difference inside its margin is
reported as unclear. All 19 sizes with 200 games each take about an hour on four
cores. `balance-report.mjs` holds the figures and the targets they are held to.

- **Name the versions.** The report gives the commit, the bots' version and the
  AI Storyteller's policy of both sides. Figures of two versions are never mixed.
- **Who the town executes.** A right execution is set beside a pick at random
  among those alive that day. At 8 players the town has to do better than that.
- **How the town gets there:** the living Good players who told everybody their
  role by night 2, the accusations that only rest on somebody else's, and the
  private conversations in a Discovery.
- **Uneven sizes.** Every size where Good wins less than 45% or more than 55%,
  Jester wins left out, is listed. Give such a size more games before calling it
  a problem: 200 leave a margin of about 7 points.

## Settings and styles

The same settings, seed and build play the same game, choice for choice.
Every random draw comes from the seed and a label (`draw.ts`), never from a
clock or the order of calls.

Roles are drawn for each game, taken from one of the AI Storyteller's presets
or picked one by one. Any set that keeps the script's counts can be played. A
real table still starts only from [the positive list](ai-storyteller.md#the-positive-list):
`automaticIssue` takes the asked-for set as an argument no real table passes.

| Style    |                                                 Connection | Deduction | Pacing | Opportunity | Variety |
| -------- | ---------------------------------------------------------: | --------: | -----: | ----------: | ------: |
| Balanced |                                                         30 |        30 |     15 |          15 |      10 |
| Generous |                                                         20 |        50 |     10 |          10 |      10 |
| Stingy   |                                                         30 |         0 |     30 |          20 |      20 |
| Dramatic |                                                         35 |        10 |     35 |          15 |       5 |
| Neutral  | Nothing is scored: every answer is drawn, truthful as ever |

Balanced is what real tables use. An admin's own weights are scaled to add up
to 100, and the game keeps the scaled ones.

What each setting means stands in `KEY` (`key.ts`), which **What this means**
opens beside the setting and **What the settings mean** shows on one page. It
takes its numbers from the code that plays by them. A new style, archetype,
skill, speed, part of the score or setting of a player needs its lines there:
`tests/ai-key.test.ts` fails without them. When how a CPU plays or the
Storyteller scores changes, read its lines again.

## Breakers and rule checks

A Breaker plays legal but odd moves (nominating themselves, keeping silent,
choosing the same player every night) and tries moves that must be refused:
too late, twice, out of turn, from the dead, at somebody who cannot be chosen,
or with the Storyteller's own commands. A try is made on a copy of the game
that is thrown away, and is recorded with what was tried, what was expected
and what happened.

After every change `inspect` compares the game with the one before it, and
`leaks` searches a player's page for anything that is not theirs. The list of
checks is `CHECKS` in `events.ts`. After every private line `overheard` makes
sure that whoever was there has it and nobody else does, and `outOfPlot` does so
for a plan Evil makes. A failed one is recorded with the step of the game it was
found at, and `replay(settings, step)` reaches it again. The
game goes on if it can. One that stops moving ends as stuck, with its last
step.

## Runs

A run, which the pages call a set, is some games with the same settings, one
after another. An admin adds it to [the queue](#the-queue) and can leave.

Each run is played by a `GameTable` object of its own under the name
`ai:<run id>`, which no table code can have, so it shares no thread and no
storage with a real table. The object keeps the run, the game and its events
in its SQLite storage and sleeps between two wakes of its alarm.

- **Table time.** A game is played by the clock of a real table: people talk,
  think and are waited for. `match.ts` gives the table time of the next moment
  and the keeper turns it into real time at 1x, 2x, 4x, 8x or Fast. A change of
  speed applies to the timer that is running. The speed never changes a
  choice: the same settings and seed give the same log at every one.
- **Fast** is 100 times table time, so ten players take about half a minute.
  Nobody can follow such a game. Its page shows which game of the set is on and
  how the others came out, and `view()` sends none of its players or events. A
  change to or from Fast waits for the next game, so a game can be followed
  from its start to its end or not at all.
- **A wake plays what is due**, at most `MOST_STEPS` moments, keeps the result
  in one transaction and sets the next alarm. One that is behind rests for
  `CATCH_UP` first, so no step is long and real tables have their turn.
- **How long a set takes** is estimated in `pace.ts` from the table time of
  average games by number of players. The setup page and the page of the set
  show it and call it an estimate.
- **A restart costs no moment.** The game goes on from what was kept. When a
  wake comes late, the server was away: the clock stands for that time instead
  of hurrying after it.
- **The end of a game** writes its row, its players and its log to D1 in one
  batch, then the next game starts. If D1 refuses, the same end is tried again
  at growing intervals. When that has failed too often (`GIVES_UP`) the run is
  given up and marked failed with the reason, and that game keeps no log.
- **Stop** ends the game that is on, keeps its log so far and starts no other.
- **Pause** stops the clock and the alarm until **Resume**.

An AI game has no row in `sessions`, no member, no account and no push. It
writes only to tables whose names begin with `ai_`, so no rating,
experience, recap, history or puzzle score can come from one.

### The queue

Runs wait in `ai_runs` in the state `waiting`, by `sort`. `ai_queue` has one row
with how many are played at once (1 until an admin changes it, at most
`MOST_LANES`) and whether the queue is paused.

- **The next run** is taken by one SQL statement (`takeNext`) that looks for a
  free lane and marks the run in the same step, so two admins who press Start
  together, or two runs that end together, never take the same run or a lane
  too many. A run that is paused by itself keeps its lane.
- **What moves it on**: adding a run, a change to the queue, a run that ends,
  is stopped or fails, and the hourly cron trigger. An object tells the queue
  before it forgets its run, and tries again if D1 refuses.
- **The hourly look** (`checkQueue`) also asks the object of every run that
  should be played. One that lost its alarm goes on, one that never began is
  started, and one that got lost halfway is marked failed. The cron trigger does
  this even when another of its jobs fails (`lib/runtime/cron.ts`).
- **A failed run** stays in the queue with its reason until an admin removes it.
  The games it finished stay in the record.
- **Pausing** the queue, or fewer runs at once, stops nothing that is played.
- **The queue holds `MOST_QUEUED` games** that are still to be played. The check
  is made again in the batch that adds a run.
- `admin` keeps who added a run. A run from before there was a queue has none,
  and counts as played like any other.

**Several sets at once.** The setup page holds a list of sets (`setups.ts`), at
most `MOST_SETS`. **Duplicate** copies a whole `Draft`, so whatever a setup comes
to hold is in its copy. One request adds them all in one batch, or none. A
refusal about one of them has the code `AI_SET_<place>`, and the page opens that
set. The page names each request (`job`), which is the id of its entry in the
admin history: the same request sent twice finds that entry and adds nothing.
With more than one set, leaving the page asks first.

### Run again and templates

**Run again** opens New AI game with the settings of a saved game or of its
whole run. `ai_runs.settings` has always kept them, so a game of any age can be
played again. One game of a run opens with the players it had, also where the
run left them open.

- **The same deals** plays the old seeds in the old order: `seedsOf` reads them
  from the saved games and `settings.seeds` keeps them with the new run. A
  request only names the run or the game, and never sends a seed. Games beyond
  the old ones get new seeds. The same build and settings then play the same
  games, choice for choice. With other players, roles or another mix the page
  says that the games no longer match one to one (`dealWords`).
- **Settings that can no longer be chosen** open as the closest valid ones, and
  the page names each (`reopened`). A field that a later build adds needs a
  value there for the runs from before it.
- **Another table size** keeps a full set of picked roles or a preset playable
  (`refit`): roles the table cannot have are dropped, the rest is drawn, and
  both are named. The size they were picked for brings them back.
- **A template** is a setup under a name, unique whatever its capitals. Each
  change names the revision it was made to. If somebody else was first, it is
  refused with `AI_TEMPLATE_CHANGED` and the page shows how it is now.

## The log

`entriesOf` turns a game's events into entries: when it was in table time, who
acted, what happened, why, the options with their scores, and what came of it.
The page, the Markdown and the JSON are three ways to show the same entries.

The log names every role and every secret. It is served only to an admin, and
no text of it goes to a server log or a crash report: `logTableFault` gets the
name of the step that failed and nothing of the game. A real game records none
of this: only `teller.ts` asks the AI Storyteller what it weighed.

Logs are stored compressed, in parts small enough for a D1 row, with the CRC a
zip needs, so a download copies them as they are.

## The record

Every figure is counted from the stored games by one set of SQL queries over
the filters an admin chose (`library.ts`). There is no running total to drift.

- **One set of filters** (`Filters` in `filters.ts`) is in the page's address,
  in every request and in every query, so the figures, the list and a download
  are of the same games. A new filter is an entry in `READERS`, a condition in
  `finished` and a control in `filter-bar.tsx`. What an address holds that
  `READERS` does not know is no filter.
- **Role in play** leaves the games where somebody had the role. **Archetype**
  and **skill** leave those where at least one player had it.
- **Bots** opens on the newest version that has finished games. Once an admin
  sets a filter the address names the version, so that a link goes on meaning
  the same games. "All versions" averages different bots together, and says so.
- **The win rates** can be searched, sorted by any column and cut at a fewest
  number of games (`rates.ts`). That too is in the address, and changes no
  figure. A row with no value stays last whichever way it is sorted.
- **Every query goes by an index** and none reads a log.
- **Games** and **failed rule checks** count every finished game, the stopped
  and stuck ones too. Win rates, days, enjoyment and each line of the win rate
  table count only games with a winner: Good, Evil or the Jester, who wins
  alone.
- **Each figure says how many games it is from.** A win rate in the table does
  so when they are fewer than 20.
- **Enjoyment** is of the scores [the formula in use](#enjoyment) made. A
  score of the old way is counted and named, and is in no average.
- **Deleting a game** removes its row, its players and its log for good. The
  row of a finished run goes with its last game. The audit log keeps that the
  game was deleted, by whom and when.

### Many games at once

Every game in the list has a box to tick, and **Select all that match** ticks
all the filters leave. The set filter leaves the games that were started
together.

- **The page holds the numbers** of what it ticked (`matching` in `many.ts`)
  and sends them, never the filters, so a game that finishes later is not
  among them. Another filter ends the selection.
- **It is done in steps**, each a transaction of up to 100 games that takes
  the oldest still to do. The page sends the same list until none is left. A
  step that is lost, or sent twice, changes nothing.
- **The admin history has one entry** with the count and the filters. The
  first step writes it under the number of the job, and every later step must
  match it (`entry` in `lib/admin/service/audit.ts`).
- A new thing to do to many games is an entry in `DOING` (`many.ts`), its
  words in `components/admin/ai-games/many.tsx` and its name in the history
  (`AS` in `service.ts`).

### Removing logs

A log can go and leave every number behind, because no figure is read from
one. Once a download is asked for, the page offers **Remove these logs from the
site**, and the selection has the same. It never happens by itself: the site
cannot know whether the file was saved.

- **It covers the games in that download.** The page looks up which ones when
  the dialog opens, and the download carries that moment (`by`), so neither
  has a game that finished later.
- **A game that waits for the parts of its score keeps its log** (`logState`
  in `kept.ts`). Without it they would be lost for good. The dialog counts
  them. An hour or so later they can go too.
- `ai_games.log_gone` and `log_by` keep when it went and which admin removed
  it. The game's page shows both, with the result, the players, the parts of
  the score and what each player did. A deleted account leaves the date.
- **Without its log** a game cannot be read, compared in a pair, or have the
  events of new marks checked.

A download is a zip: `summary.md` with the figures on the page, `games.csv`
and `seats.csv` to count them again, and both logs of every game that has
one under `games/`. The summary and `games.csv` say which have none. The CSV files start with a byte order mark so that Excel reads
accents. The zip is made while it is sent, so its size is no limit.

## Enjoyment

How a game is likely to have felt, out of 10, for each player and for the
table. It is an estimate wherever it is shown, since nobody played. A game
without a winner has none.

A player's score is made of seven parts, each out of 10 (`PARTS` in
`enjoyment.ts`, measured in `parts.ts`):

| Part             | Weight | Measured from                                                                                                         |
| ---------------- | -----: | --------------------------------------------------------------------------------------------------------------------- |
| Suspense         |    20% | How near even chances the likeliest suspect stood as each day ended, over at least three days                         |
| Surprise         |    15% | The two largest turns a suspicion took, the last of them to the truth                                                 |
| Agency           |    20% | Nights and days on which a choice changed the game: an ability that did something, a vote that executed or stopped it |
| Social spark     |    15% | Claims that were believed, accusations that landed, being spoken up for, each once a day                              |
| Time in the game |    10% | Nights and days alive, and for half those a dead player still took part in                                            |
| Mastery          |    10% | Votes and accusations their side needed, abilities that did something, and how good a read they had                   |
| Fairness         |    10% | How near the loser came, and how open the game was in its later half. The same for all                                |

The table's score is 70% the average player and 30% the average of the
unhappiest quarter, rounded up to at least one player.

- **The parts are saved** in `ai_games` and `ai_game_seats` with the version of
  the formula (`FORMULA`). Raise the version with any change to a weight: the
  hourly cron then scores every saved game again from its saved parts, with or
  without its log, and writes the result into the log if there is one.
- **A game of the old way**, from before the seven parts, is measured from its
  log by the same cron. One that has no log keeps its old score, with no
  formula, and is called "scored the old way".
- **How a part is measured** may ask only for what every log holds. Beliefs are
  recorded once a day, with the two players each suspects most.
- **Private talk counts like public talk.** A claim, an accusation or a word in
  somebody's favor is one wherever it was said.
- **The bots have a version** (`BOTS_VERSION` in `lib/game/cpu/version.ts`),
  saved with every game. Raise it with every change to how a CPU plays. A game
  from before it was saved counts as version 1.

## Marks from an LLM

The app asks no language model anything and holds no key. An admin downloads
games with the question file (`questionFile` in `marks.ts`), has an LLM read
them, and loads the file of marks it returns.

- **What is asked.** Each game is read three times. Each reading gives each of
  the seven parts a whole mark from 0 to 5, the number of the event that earned
  it, and a reason. Every entry of the Markdown log begins with its event's
  number, the `n` of the JSON.
- **The questions have a version** (`QUESTIONS`). Raise it with any change to
  what they ask. Marks are averaged only over one version and one model.
- **What is taken.** A file that is not in the format or is too large is
  refused whole. A game with something wrong in it, or an event its log does
  not have, is refused by itself with the reason. A game whose log is gone is
  taken, and marked as not checked.
- **A second file** for a game changes nothing when it says the same. Other
  marks replace the old ones once the admin agrees.
- **Marks are never in the score.** They stand beside it on the game's page and
  in the record, out of 5, with how far apart the readings were. Deleting a
  game deletes its marks. Its log can go without them.

## Comparing pairs

No formula can show by itself that its scores agree with people. On **Compare
pairs** an admin reads two games and says which looked more fun, or that they
were about the same, or skips.

- **What is shown** is made by `summary.ts` from the logs: the players and
  roles, who won, and each night and day. No score, part or mark is on the page
  or in what is sent to it.
- **Which pair comes next** (`nextPair`) follows from the admin and their
  answers so far, so another device goes on with the same pair. It takes the
  pair that differs most where little has been asked: in a part of the score or
  in the size of the table. Every sixth is one from before, the other way
  around, to see how steady the answers are.
- **An answer is kept** in `ai_game_pairs` with who gave it and each player's
  parts in both games, so it still counts once a log or a game is gone. Answers
  of one admin are read alone or with everybody's. They go with the account.
- **The results** need 30 different pairs (`NEEDED`). They give the share of
  pairs in which the score had the same favorite, with its 95% margin, and the
  weights that would agree best: a logistic fit held to the weights in use.
  The first answer to a pair counts, and the second only for steadiness.
- **New weights are judged on pairs they were not fitted to**, a fifth at a
  time, and are called better only when their lead there would come by chance
  less than 1 time in 100. The page changes no weight. That is a change to
  `WEIGHTS` with a new `FORMULA`.

## Access

Every address under `/api/admin/ai-games` checks for an admin before it reads
anything. Writes also check the request's origin and have a limit of their own.
Every change, those to templates too, is audited but pausing, resuming, the speed and the answers to
pairs, which are kept with who gave them.

| Address                              | Does                                                                                         |
| ------------------------------------ | -------------------------------------------------------------------------------------------- |
| `GET /api/admin/ai-games`            | The record: the queue, figures and a page of games                                           |
| `POST /api/admin/ai-games`           | Adds one set to the queue, or several with one request                                       |
| `POST /api/admin/ai-games/queue`     | How many are played at once, pause, continue, clear, and moving or removing a run            |
| `GET /api/admin/ai-games/run`        | A running game, with its events after the ones the page has                                  |
| `POST /api/admin/ai-games/run`       | Pause, resume, change speed, stop                                                            |
| `GET /api/admin/ai-games/game`       | A finished game with its log                                                                 |
| `POST /api/admin/ai-games/game`      | Deletes a game                                                                               |
| `GET /api/admin/ai-games/again`      | What a game or a run was started with                                                        |
| `GET /api/admin/ai-games/templates`  | Every template                                                                               |
| `POST /api/admin/ai-games/templates` | Saves, updates, renames or deletes one                                                       |
| `GET /api/admin/ai-games/many`       | The numbers of every game the filters leave                                                  |
| `POST /api/admin/ai-games/many`      | Deletes the games it lists or removes their logs, some at a time                             |
| `POST /api/admin/ai-games/marks`     | Loads a file of marks                                                                        |
| `GET /api/admin/ai-games/pairs`      | The next pair to compare, one from before, or what the answers say                           |
| `POST /api/admin/ai-games/pairs`     | Keeps an answer                                                                              |
| `GET /api/admin/ai-games/download`   | One game, or everything the filter shows, as a zip, with the questions if they are asked for |

## Verification

| Test                                              | Covers                                                                                                                |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `tests/cpu-game.test.ts`                          | Whole games to a winner for every script and size, the same game from a seed, skill, hunches                          |
| `tests/cpu-sight.test.ts`                         | A CPU is given its player's own page and nothing else, and what Evil agreed moves no Good player                      |
| `tests/cpu-talk.test.ts`, `cpu-roles.test.ts`     | Claims, bluffs, Evil's agreement, tells, trust, beliefs and what each role does                                       |
| `tests/cpu-private.test.ts`                       | Who hears a private line, who does not, the public record of who stood together, and a game from before there was any |
| `tests/cpu-share.test.ts`                         | Whom a Good player trusts, what they share or keep, what is passed on, and that Evil gains nothing it did not hear    |
| `tests/cpu-reasons.test.ts`                       | What an accusation is worth by its reason, reasons given twice, and reasons that somebody knows to be false           |
| `tests/cpu-plots.test.ts`                         | What Evil settles by day and who knows of it, and two stories that come out once listeners compare them               |
| `tests/cpu-jester.test.ts`                        | Who reads like a Jester, and what that does to a vote                                                                 |
| `tests/compare-balance.test.ts`                   | The comparison plays the same deals on both sides, and its margins on fixed results                                   |
| `tests/ai-checks.test.ts`                         | Refused moves, a rule broken on purpose, a stuck game and its replay                                                  |
| `tests/ai-styles.test.ts`, `ai-role-sets.test.ts` | Styles, an admin's weights, and any legal set of roles                                                                |
| `tests/ai-keeper.test.ts`                         | The clock, pauses, speeds, restarts and a database that refuses                                                       |
| `tests/ai-pace.test.ts`                           | Fast: the same log as at 1x, a restart, stopping, a change of speed between games. The estimates                      |
| `tests/ai-queue.test.ts`                          | Order, lanes, pausing, a restart, sets that fail or get lost, and the hourly look                                     |
| `tests/ai-log.test.ts`                            | The two logs tell the same, nothing is missing or told twice, and nothing leaks                                       |
| `tests/ai-library.test.ts`                        | Figures against a count by hand, deleting, the CSV files and a full download                                          |
| `tests/ai-enjoyment.test.ts`                      | Each part of the score on games written by hand, and the table's score                                                |
| `tests/ai-rescore.test.ts`                        | Saved games scored again from logs and from saved parts, and one that cannot be                                       |
| `tests/ai-marks.test.ts`                          | The questions, what a file of marks must have, loading twice, and scores that do not move                             |
| `tests/ai-pairs.test.ts`                          | Weights found again from answers, random answers, the choice of pairs, and answers that outlive a log                 |
| `tests/ai-draft.test.ts`                          | The setup page: what a change of version or size keeps and drops, and the list of several sets                        |
| `tests/ai-again.test.ts`                          | Roles at another table size, settings of an older build, and deals played again                                       |
| `tests/ai-key.test.ts`                            | Everything that can be chosen is explained, with the numbers in use                                                   |
| `tests/ai-mix.test.ts`                            | Players drawn from a seed, how often each kind comes, and a table mix that is met in every game                       |
| `tests/table-object/ai-run.test.ts`               | A queue on real alarms, a restart, real tables' data untouched, and who is refused                                    |
| `tests/table-object/ai-queue.test.ts`             | Two starts at once, several sets in one request, a restart, a lost signal and a full queue on real objects            |
| `tests/table-object/ai-again.test.ts`             | The same deals give the same winners, new ones do not, and templates two people change at once                        |
| `tests/components/ai-marks.test.tsx`              | Loading a file with some of everything, and marks shown as plain text beside the score                                |
| `tests/components/ai-record.test.tsx`             | The filters, the address that keeps them, sorting from the keyboard and rows with no value                            |
| `tests/components/ai-many.test.tsx`               | Ticking games, selecting all, and a change to many that is cut off                                                    |
| `tests/components/ai-compare.test.tsx`            | Answering, going back, carrying on elsewhere, and the results                                                         |
| `tests/components/ai-setup.test.tsx`              | The table mix: the open seats and a smaller table. What each setting means, opened and closed                         |
| `tests/components/ai-queue.test.tsx`              | The queue: moving a set by keyboard, removing, pausing and clearing                                                   |
| `tests/components/ai-sets.test.tsx`               | Several sets on one page: copying, moving, a mistake in one, adding once, and leaving                                 |
| `tests/components/ai-fast.test.tsx`               | A set at Fast: the estimate, the results so far and slowing down                                                      |
| `tests/components/ai-again.test.tsx`              | Run again from a game and a set, and a template used, updated, renamed and deleted                                    |
| `tests/components/ai-games.test.tsx`              | The pages: setup by keyboard, a growing log, the timer, delete and the figures                                        |
