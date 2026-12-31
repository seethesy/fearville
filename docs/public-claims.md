# Public claims

## Scope and ownership

What players say to the whole table at an Online Play table the AI
Storyteller runs ([ai-storyteller.md](ai-storyteller.md)), in two parts that
do not need each other:

1. **Claims.** A player can say on purpose which role they are, whom they
   suspect or whom they trust, and take it back. A claim is a Village Square
   message ([online-play.md](online-play.md#village-square-text)). It works at
   every such table, needs nobody's agreement and does nothing in the game.
2. **Reading.** With every player's agreement, and only for accounts in a
   closed test, the server may look at what is said to everyone in one game.

Nothing here can submit a game command, and nothing said in a house, in a
note, to the Storyteller or as a night choice is ever read.

## Implementation map

| Path                                                                                      | Responsibility                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lib/game/online/claims.ts`                                                               | `PublicClaim`: who can make one and when, the roles and players it can name, the sentence the table writes, what is taken back                                                                                                                                                                                                                                |
| `lib/game/online/text.ts`, `online/square-store.ts`                                       | The `claim` of a `text` frame and of a `square_messages` row; `openClaim`, the speaker's own claim that is not taken back yet                                                                                                                                                                                                                                 |
| `lib/game/table-object/square.ts`                                                         | `claimWords`: the claim checked and put into words before the message is kept                                                                                                                                                                                                                                                                                 |
| `lib/game/online/listening.ts`                                                            | The agreement as rules on the game: asked, answered, begun with the game, ended, seen                                                                                                                                                                                                                                                                         |
| `lib/game/table-object/listening.ts`                                                      | What the table's records say about it: the switch, the accounts in the test, blocks; which notice it asks under                                                                                                                                                                                                                                                                           |
| `lib/game/online/commands.ts` (`ANSWERS`)                                                 | `agreeListening`: a player's own answer                                                                                                                                                                                                                                                                                                                       |
| `lib/game/engine/execute.ts`, `storyteller/table.ts`                                      | `automaticListening`: the organizer asks, or stops asking                                                                                                                                                                                                                                                                                                     |
| `lib/flags/catalog.ts` (`ai.text`, `ai.text.influence`)                                   | The switches, off until they are turned on; `readingEnabled`, `influenceEnabled`                                                                                                                                                                                                                                                                              |
| `lib/admin/service/commands.ts` (`testers`, `tester`)                                     | Who is in the closed test (`claim_testers`)                                                                                                                                                                                                                                                                                                                   |
| `components/online/claims.tsx`                                                            | **Make a claim**, its sheet and **Take it back**                                                                                                                                                                                                                                                                                                              |
| `components/online/listening.tsx`                                                         | The question in the lobby and the line that says whether it is on                                                                                                                                                                                                                                                                                             |
| `lib/game/signals/`                                                                       | What was said as typed observations: the reader (below), `hearing.ts` (who could hear it, under which agreement), `observe.ts` (`Observation`, `SignalMemory`), `graph.ts` (where the table is divided), `lean.ts` (what that would change), `gate.ts` (whether it may), `evaluate.ts`, `report.ts`, `shadow.ts` and `influence-report.ts`, `influence-record.ts` (offline measures) |
| `lib/game/table-object/signals.ts`                                                        | `hear`: takes in one kept Village Square message, or leaves it                                                                                                                                                                                                                                                                                                |
| `lib/game/table-object/evidence.ts`                                                       | `evidenceNow`: what a clue choice may use of it, always null in production                                                                                                                                                                                                                                                                                         |
| `scripts/generate-claims-report.mjs`                                                      | Writes [the public claims report](storyteller-public-claims.md)                                                                                                                                                                                                                                                                                               |
| `scripts/generate-influence-report.mjs`                                                   | Writes [the public influence report](storyteller-public-influence.md) from games between CPU players (`tests/signals-trial.ts`, `tests/influence-report.ts`)                                                                                                                                                                                                  |
| `tests/public-signals*.test.ts`, `tests/signals-traps*.ts`, `tests/signals-table.test.ts` | The reader on its labeled messages (`tests/fixtures/public-claims/`) and on messages that only look like a statement, and what a live table takes in                                                                                                                                                                                                          |
| `tests/signals-graph.test.ts`, `signals-lean.test.ts`, `signals-shadow.test.ts`           | The graph, the change it would make, and that listening changes no game                                                                                                                                                                                                                                                                                       |
| `tests/signals-influence.test.ts`, `signals-influence-table.test.ts`                      | The path behind the gate, as rules and at a live table                                                                                                                                                                                                                                                                                                        |
| `tests/public-claims.test.ts`, `tests/listening*.test.ts`                                 | Claims and the agreement, as rules and at a live table (`tests/reading-table.ts`)                                                                                                                                                                                                                                                                             |
| `tests/components/claims.test.tsx`                                                        | The screens                                                                                                                                                                                                                                                                                                                                                   |

The reader, in the order a message goes through it (`lib/game/signals/`):

| File                                                       | What it does                                                                                              |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `parse.ts`                                                 | `readMessage`: turns down whole messages (jokes, other languages, text for software) and cuts sentences   |
| `spelling.ts`, `words.ts`                                  | Words as the grammar spells them, then players (`@seat`), roles (`#role`) and names nobody can tell (`~`) |
| `phrasing.ts`                                              | The same sentence said in other words: openers, endings, asides, two sentences run together               |
| `reader.ts`                                                | `Reader`: which rule covers which clause, and what one clause means for the next                          |
| `refer.ts`                                                 | Whom “he”, “you”, “Dana isn't” and a take-back without a name are about                                   |
| `phrases.ts`, `grammar.ts`, `results.ts`, `retractions.ts` | The rules, each a pattern that has to cover its whole clause                                              |
| `around.ts`                                                | What stands beside a statement and makes it somebody else's, or undoes it                                 |

## Claims

| Claim     | Names                                             | Everyone reads                              |
| --------- | ------------------------------------------------- | ------------------------------------------- |
| `role`    | A role the script allows at this table's size     | I am the Doctor.                            |
| `accuse`  | Another player still at the table                 | I think Bo is Evil.                         |
| `defend`  | A player still at the table, the speaker included | I do not think Bo is Evil. / I am not Evil. |
| `retract` | The speaker's own earlier claim, once             | I take back what I said: “I am the Doctor.” |

- **Who and when.** A player at an AI Storyteller table with Online Play who
  may speak in the Village Square (`online.square.claims` in their view), in
  any phase of the day. Living and dead players and guests are equal. Not in
  the lobby, at night, after the game or from a house.
- **The table writes the words** from the ids in the claim, so the sentence
  and the claim cannot differ. Words a client sends beside a claim are
  dropped.
- **Identity.** The message's `id`, `seq`, time and author are the Square's
  own: the author is the authenticated seat, whatever the frame says. Sending
  the same claim again with the same id is the same message; the same id with
  another claim is refused. A retraction names the message it takes back,
  and both stay in the transcript.
- **A claim can be a lie.** Any role of the game can be claimed and nothing
  tells the reader whether it is true.

## The agreement

It is separate from sending text and from playing. A table where it was never
asked, was refused or has ended plays the same game with the same choices by
the AI Storyteller, and in production so does every other: nothing that
decides a clue there uses what was read.

1. **Asked.** In the lobby the organizer presses **Ask the players**
   (`automaticListening`). The join popup and the lobby say so before anyone
   sits down.
2. **Answered.** Every player answers for themselves (`agreeListening`),
   after the full notice (`LISTENING_NOTICE`: what is read, what is never
   read, that no copy is kept, that it changes nothing in this game, and how
   to stop it). An answer names the lobby's `transcript`, so one given for an
   earlier game cannot count, and the notice it was given under (`terms`): the
   table refuses a yes to any other than the one it asks under. Everybody sees
   how many agreed, never who.
3. **Begun.** The start of a game turns it on only if every player at the
   table agreed, every seat's account is in the test, no player hides
   another one's text with a block, and the switch is on. Otherwise it is off
   for the whole game. The start itself never waits for it.
4. **Ended.** It ends for the rest of the game, and cannot be turned on again
   in it, when a player presses **Stop it for this game**; a seat leaves, is
   removed or joins; an account is deleted or taken out of the test; a player
   signs out of their seat, also when they are still signed in on another
   device; a player blocks another; or the switch is turned off. A restore
   from outside the table object ends it too: the copy may be older than an
   answer somebody took back. The game keeps no trace of who ended it.

The table checks its records (`endReading`) when it is told of a change, at
every alarm and at every action, after whatever was due is saved. When they
cannot be read, that is logged and ends nothing, and the game goes on.

Going back to the lobby keeps the question and drops every answer.

**Which notice.** The table names it when the organizer asks (`nameNotice`),
whatever the organizer's device sent: `LISTENING_TERMS`, or `INFLUENCE_TERMS`
where what is read may break a near tie
([When it may change a clue](#when-it-may-change-a-clue)). `INFLUENCE_NOTICE`
then says so in place of the promise that nothing changes. When a deployment
opens or closes that, a lobby asked under the other notice asks everybody again
before the next action (`askUnder`), and a game that has begun keeps the
notice it was agreed under.

`Game.online.listening` holds it: `agreed` (seats), `seats` (the table that
agreed, once the game began), `closed` and `terms`. Rewind snapshots never hold
`online`, so an undo cannot bring an agreement back. When it ends,
`commitMethod` raises the director's `consent` revision
([The state beside the game](ai-storyteller.md#the-state-beside-the-game)),
so a step worked out before that write can no longer be applied. Choices
already applied stay as they are.

**Who may take part.** The pilot is English only and closed: an administrator
adds an account with `tester grant <account>`
([admin-runbook.md](admin-runbook.md)). A guest, or a player outside the
test, reads why they cannot agree, and the table plays on without it.

## What is read

Nothing that is read changes a game in production. The one step that could use
it is closed there ([When it may change a clue](#when-it-may-change-a-clue)),
so the game, its state and every view are the same with and without it.

**Which messages.** A message is taken in after it was kept in the Village
Square, if the agreement is on, the switch is known to be on, it is day, and
every player at the table can read the Square at that moment. While one of
them is in a house nothing new is taken in for anybody. The moment it was
said in (round, agreement, phase, day, players) is noted before it is kept
and compared afterwards: when any of it has changed, the message is left out.

**Taking something back always counts.** A message that is left out only
because somebody was away, or because the day moved on, still takes back what
it says it does. One that may not be read at all, because the switches cannot
be read or the table's records no longer allow it, could have done so, and
everything its author said before is forgotten.

**A claim made with the button** is exactly what it says. Its sentence is not
read as text as well.

**Other text** goes through fixed rules (`readMessage`): no model, no
network, and no other message. They know the players' names and the script's
public roles, never who holds one.

| Statement        | Example                            | Kept as                                         |
| ---------------- | ---------------------------------- | ----------------------------------------------- |
| Own role         | I'm the Doctor                     | `role` of the speaker                           |
| Accusation       | I think Bo is evil                 | `evil`, `horror` or an Evil role of that player |
| Defense          | Bo isn't the Horror                | the same, denied                                |
| Ability result   | Night 2 I checked Bo and Dana. No. | `checked` or `one-of`, both players, the night  |
| Vote plan        | I'll vote yes on Bo                | `vote`                                          |
| Taking back      | I take that back                   | the speaker's earlier statements it ends        |
| Report of others | Alex says he's Doctor              | `said`, with who said it and nothing of what    |

- **Left alone:** questions, hypotheses, jokes, quotations, denials of having
  said something, rumors with nobody named, text for software, other
  languages, a name or shortened name that fits two players, a name that is
  also a word (unless written with an @), a result without its answer or with
  two nights, and two statements that cannot both be meant.
- **Whose words they are** is judged from what stands beside a statement
  (`around.ts`). “Dana goes: Bo is evil”, “nobody buys it, Bo is evil” and
  “Bo is evil. Not anymore.” say nothing of what the speaker holds. Neither
  does “Bo is a good player” or “Bo is good, he's back online”. In doubt a
  statement is left alone: a missed one costs little, and one put in a
  player's mouth is wrong.
- **What follows a statement** can undo it. A few words by themselves behind
  one (“Testing.”, “60 40.”, “Really?”) leave it unread unless they are known
  to change nothing (`trails`).
- **A name left out** is filled in only where one player was just spoken of
  and nobody else could be meant: “Bo is evil. I'm a yes on him.” “Bo is evil,
  Dana isn't.”
- **Certainty** says how sure the reading is, never how likely the statement
  is. Below 0.85 it is dropped. Doubt in the player's own words (“I think”)
  is a separate field.
- **Taking back** ends everything that message said, or what it said about
  the player named, and every time the speaker said the same before. A
  take-back that names nobody is about the player its message lets go, says
  sorry to or puts right (“scratch that, it was Finn, not Bo”). It is left
  alone when the message holds a name nobody can tell.

An `Observation` holds the message's id, the speaker, the players who could
read it, the day, the statement's parts, its certainty and the reader's
version. It holds no words and no judgment of the speaker. `SignalMemory`
keeps observations in the table object's memory: they are in no storage,
log, view, D1 row or snapshot, a table that sleeps or restarts has none, and
they are erased when the agreement or the round ends.

**How well it reads** real players is unknown: that takes messages people
wrote, and there are none.
[storyteller-public-claims.md](storyteller-public-claims.md) says so, and shows
what the rules do on the messages they were written with (`dev.json`,
`dev-loose.json` and `held-out.json`), which proves nothing about new ones.

To measure it, add `tests/fixtures/public-claims/people.json` in the form of
the other sets (`matches`, each with `players` and labeled `messages`) and:

| `written`  | Says                                                                                                 |
| ---------- | ---------------------------------------------------------------------------------------------------- |
| `by`       | Who wrote the messages, and that they agreed to have them published: this repository is public       |
| `approved` | Who approved the set and its labels, and when                                                        |
| `parser`   | The `PARSER_VERSION` it was kept from. Whoever writes rules opens it only after that version is done |

Then run `scripts/generate-claims-report.mjs`. It gives precision with its 95%
interval, recall and every error for each kind of statement, and a test asks
`PROVEN_CLASSES` to name exactly the kinds that were read well enough. Change
`PARSER_VERSION` with any rule: a set of another version proves nothing, since
its messages have been seen, and joins the development messages.

## Where the table is divided

`project` (`lib/game/signals/graph.ts`) works out, for one night, who has
publicly taken whose side. An edge is one player's side about another:
support from a defense, opposition from an accusation. It says nothing of who
is right, who lies or whom to trust, and it never looks at a role.

| Rule                       | What it does                                                                                                                                                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Only proven kinds          | `PROVEN_CLASSES`: the kinds read well enough on messages people wrote ([the report](storyteller-public-claims.md)). There are none yet, so at a table nothing counts. Trials weigh `TRIED_CLASSES` as if they were proven |
| Only earlier days          | A night reads the days before it, so nothing said, sent again or changed later can move it. By day there is no graph                                                                                                      |
| Only the same table        | What was said counts while exactly the players who could read it are still at the table. Taking it back counts whoever could read that                                                                                    |
| Once a day                 | A side counts 0.2 for each day it was taken, a day-old one seven tenths of that, and 0.25 at most for one player about another                                                                                            |
| One voice, one side        | A player's latest side is theirs. Taking it back leaves none and brings no older one back, so reading a retraction wrongly can only lower a count                                                                         |
| No second witness          | Passing on what somebody said, and what players say about themselves, takes no side                                                                                                                                       |
| Divided means both sides   | `heat` is twice the weaker side, from 0 to 1. Any number of accusations that nobody disputes is 0                                                                                                                         |
| Like is compared with like | `comparisons` holds two players' statements that disagree about the same subject, predicate, players and day or night, once for each pair                                                                                 |
| Ballots stay apart         | `acts` lists the last day's nominations and counts as everyone saw them. They add nothing to a side, and a vote plan does not stand for a vote                                                                            |

A controversy is named like a story thread
([ai-storyteller.md](ai-storyteller.md)): `controversy:<seat>`. The graph is
worked out when it is asked for and kept nowhere. Its `watermark` names the
statements, the settings and the players it came from.

**What it would change.** `lean` (`lib/game/signals/lean.ts`) weighs a clue
choice with it: among the clues within 0.05 of the best, each gains a tenth of
the heat of its most disputed player, 0.1 at most. It adds no clue, never
reaches one that was not close, keeps the mechanical order on equal sums, and
leaves a story thread that has had its share alone. Whatever cannot be weighed
leaves the mechanical pick. `sceneOf`
(`signals/shadow.ts`) applies it beside a game, offline, and
[storyteller-public-influence.md](storyteller-public-influence.md) reports
every choice and every change over games between CPU players. Regenerate it
with `scripts/generate-influence-report.mjs` when CPU players, scoring or
reading change. How often a clue follows the talk, and whether Good wins as
often, need more games than that: `record` after the script's name plays them,
writes `tests/fixtures/influence-runs.json` and then the report. The report
plays the first of those games again and says so when the record is out of
date; no gate that rests on it passes then.

## When it may change a clue

Never yet in production. `INFLUENCE_RELEASED` (`lib/game/signals/gate.ts`) is
false, and [the report](storyteller-public-influence.md) lists each gate that
has to pass first with what was measured. Its test fails when the constant and
the gates disagree. The main reason is that it would hardly ever be used: after
the first day a Librarian or Teacher has a clue to give only on the night after
the table won its Night Rite, which it can do once in a game. Even when every
table won it on the first night it opens, fewer than one game in five would
have a clue that talk could move.

How often real tables win it is unknown, and no record can answer it yet. To
count, over finished automatic games, the nights after the first and how many
followed a won Night Rite, `games.recap` would have to keep two more facts:
whether the game's Night Rite was on (`rite.config.enabled`) and the night it
was completed (`rite.completedNight`). It keeps `nights` and `storyteller`. The
live table's `rite` part has both, and the return to the lobby clears them.

**The trial on staging.** `influenceOf` reads the deployment's settings:
`PUBLIC_INFLUENCE_TRIAL: "on"` with `ENVIRONMENT: "staging"` (`wrangler.jsonc`)
opens a trial there, and the same setting opens nothing in production or
anywhere else. A trial weighs `TRIED_CLASSES`, which nobody has proven on
people, for accounts in the closed test whose whole table agreed under
`INFLUENCE_NOTICE`. The switch `ai.text.influence` is asked for as well
([admin-runbook.md](admin-runbook.md#remote-switches)).

All of this has to hold at the moment a clue is given (`evidenceNow`,
`mayInfluence`):

| Condition                                                                                               | Otherwise                                                                                                              |
| ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| It is released, or this is staging's trial                                                                                     | The table never works the graph out                                                                                    |
| `ai`, `ai.scoring`, `ai.text`, `ai.text.influence` are all known to be on                               | Unread switches count as off here                                                                                      |
| A game the server runs that is not rated, under the current scored policy                               | Neutral and older policies give their own pick                                                                         |
| Every player's agreement stands, under a notice that says what they say may do this (`INFLUENCE_TERMS`) | An agreement keeps the name of the notice it was given under (`terms`), so one given for reading alone never covers it |
| It is night, and the clue is a working Librarian's or Teacher's                                         | Impaired answers, kills, curses and every other step are never given it                                                |

- **At the commit** the proposal carries the graph's `watermark`. When what it
  was worked out from no longer stands, it is refused (`stale-evidence`), as
  it is when the consent revision has moved.
- **Nothing is kept.** `Proposal.leaning` holds the mechanical pick, the
  difference and the reason for whoever asked, and is dropped at the commit.
  Receipts, facts and opportunity records are the same as for any clue. A
  clue that was given stands when the agreement ends or the table restarts;
  what moved it is gone and is never worked out again.
- **A changed pick** spends story budget as any other does.

To open it: pass every gate; change the privacy page and the inventory to say
what it does in production; take `reserved` off the switch; then set the
constant. Tables then ask under `INFLUENCE_NOTICE`: check that it still says
what happens. Turning the switch off ends it at the next step of every table.

## Extension and verification

- A new kind of claim is a member of `PublicClaim` with a line in
  `readClaim`, `claimIssue` and `claimText`; stored claims a reader does not
  know are shown as plain words.
- Anything new that depends on what was said asks `listens(g)` and
  `readingEnabled` first, and must leave the game exactly as it is when
  either is false.
- Change the notices (`LISTENING_NOTICE`, `INFLUENCE_NOTICE`), the privacy
  page and [privacy-data-inventory.md](privacy-data-inventory.md) before
  anything read can be kept or can change more of a game, and give the notice
  a new name (`LISTENING_TERMS`, `INFLUENCE_TERMS`).
