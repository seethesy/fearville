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

| Path                                                          | Responsibility                                                                                                                                                                                                                                         |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `lib/game/online/claims.ts`                                   | `PublicClaim`: who can make one and when, the roles and players it can name, the sentence the table writes, what is taken back                                                                                                                         |
| `lib/game/online/text.ts`, `online/square-store.ts`           | The `claim` of a `text` frame and of a `square_messages` row; `openClaim`, the speaker's own claim that is not taken back yet                                                                                                                          |
| `lib/game/table-object/square.ts`                             | `claimWords`: the claim checked and put into words before the message is kept                                                                                                                                                                          |
| `lib/game/online/listening.ts`                                | The agreement as rules on the game: asked, answered, begun with the game, ended, seen                                                                                                                                                                  |
| `lib/game/table-object/listening.ts`                          | What the table's records say about it: the switch, the accounts in the test, blocks                                                                                                                                                                    |
| `lib/game/online/commands.ts` (`ANSWERS`)                     | `agreeListening`: a player's own answer                                                                                                                                                                                                                |
| `lib/game/engine/execute.ts`, `storyteller/table.ts`          | `automaticListening`: the organizer asks, or stops asking                                                                                                                                                                                              |
| `lib/flags/catalog.ts` (`ai.text`)                            | The switch, off until it is turned on; `readingEnabled`                                                                                                                                                                                                |
| `lib/admin/service/commands.ts` (`testers`, `tester`)         | Who is in the closed test (`claim_testers`)                                                                                                                                                                                                            |
| `components/online/claims.tsx`                                | **Make a claim**, its sheet and **Take it back**                                                                                                                                                                                                       |
| `components/online/listening.tsx`                             | The question in the lobby and the line that says whether it is on                                                                                                                                                                                      |
| `lib/game/signals/`                                           | What was said as typed observations: `parse.ts` with `words.ts` and `grammar.ts` (the reader), `hearing.ts` (who could hear it, under which agreement), `observe.ts` (`Observation`, `SignalMemory`), `evaluate.ts` and `report.ts` (offline measures) |
| `lib/game/table-object/signals.ts`                            | `hear`: takes in one kept Village Square message, or leaves it                                                                                                                                                                                         |
| `scripts/generate-claims-report.mjs`                          | Writes [the public claims report](storyteller-public-claims.md)                                                                                                                                                                                        |
| `tests/public-signals.test.ts`, `tests/signals-table.test.ts` | The reader on its labeled messages (`tests/fixtures/public-claims/`), and what a live table takes in                                                                                                                                                   |
| `tests/public-claims.test.ts`, `tests/listening*.test.ts`     | Claims and the agreement, as rules and at a live table (`tests/reading-table.ts`)                                                                                                                                                                      |
| `tests/components/claims.test.tsx`                            | The screens                                                                                                                                                                                                                                            |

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
the AI Storyteller; nothing that decides a clue looks at whether it is on.

1. **Asked.** In the lobby the organizer presses **Ask the players**
   (`automaticListening`). The join popup and the lobby say so before anyone
   sits down.
2. **Answered.** Every player answers for themselves (`agreeListening`),
   after the full notice (`LISTENING_NOTICE`: what is read, what is never
   read, that no copy is kept, that it changes nothing in this game, and how
   to stop it). An answer names the lobby's `transcript`, so one given for an
   earlier game cannot count. Everybody sees how many agreed, never who.
3. **Begun.** The start of a game turns it on only if every player at the
   table agreed, every seat's account is in the test, no player hides
   another one's text with a block, and the switch is on. Otherwise it is off
   for the whole game. The start itself never waits for it.
4. **Ended.** It ends for the rest of the game, and cannot be turned on again
   in it, when a player presses **Stop it for this game**; a seat leaves, is
   removed or joins; an account is deleted, signed out of its seat or taken
   out of the test; a player blocks another; or the switch is turned off. A
   restore from outside the table object ends it too: the copy may be older
   than an answer somebody took back.

Going back to the lobby keeps the question and drops every answer.

`Game.online.listening` holds it: `agreed` (seats), `seats` (the table that
agreed, once the game began) and `closed`. Rewind snapshots never hold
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

Nothing that is read changes a game: no step of the AI Storyteller is given
an observation, and the game, its state and every view are the same with and
without them.

**Which messages.** A message is taken in after it was kept in the Village
Square, if the agreement is on, the switch is known to be on, it is day, and
every player at the table can read the Square at that moment. While one of
them is in a house nothing said is taken in for anybody. The moment it was
said in (round, agreement, phase, day, players) is noted before it is kept
and compared afterwards: when any of it has changed, the message is left out.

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
- **Certainty** says how sure the reading is, never how likely the statement
  is. Below 0.85 it is dropped. Doubt in the player's own words (“I think”)
  is a separate field.
- **Taking back** ends everything that message said, or what it said about
  the player named, and every time the speaker said the same before.

An `Observation` holds the message's id, the speaker, the players who could
read it, the day, the statement's parts, its certainty and the reader's
version. It holds no words and no judgment of the speaker. `SignalMemory`
keeps observations in the table object's memory: they are in no storage,
log, view, D1 row or snapshot, a table that sleeps or restarts has none, and
they are erased when the agreement or the round ends.

**How well it reads** is measured on messages the rules were not written
with: [storyteller-public-claims.md](storyteller-public-claims.md). Change
`PARSER_VERSION` with any rule. A rule written after looking at the held-out
messages needs a new held-out set, or its figures mean nothing.

## Extension and verification

- A new kind of claim is a member of `PublicClaim` with a line in
  `readClaim`, `claimIssue` and `claimText`; stored claims a reader does not
  know are shown as plain words.
- Anything new that depends on what was said asks `listens(g)` and
  `readingEnabled` first, and must leave the game exactly as it is when
  either is false.
- Change `LISTENING_NOTICE`, the privacy page and
  [privacy-data-inventory.md](privacy-data-inventory.md) before anything
  read can be kept or can change a game.
