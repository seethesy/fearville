# AI Storyteller

## Scope and ownership

Code that lets the server make the Storyteller's choices. It decides
nothing about the rules: every choice it lists is checked by the same engine
code a human Storyteller's choice goes through, and it never uses an
override. The [Horrors decision matrix](horrors-decisions.md) says who owns
each decision; this page maps where the automation lives.

Human tables are unchanged. Nothing on this page runs unless a table was
deliberately put in automatic play.

## Implementation map

| Path                              | Responsibility                                                                                     |
| --------------------------------- | -------------------------------------------------------------------------------------------------- |
| `lib/game/storyteller/clues.ts`   | Truthful clue candidates for a working information role, their stable ids and digest, and previews |
| `lib/game/storyteller/facts.ts`   | What players have been told, as structured facts, and the threads those facts open                 |
| `lib/game/storyteller/score.ts`   | The versioned scoring policy, the neutral pick and the ranking of one task's candidates            |
| `lib/game/storyteller/fixture.ts` | The eight-seat Lanterns example with made-up seat ids, for offline comparison and tests only       |
| `lib/game/storyteller/lab.ts`     | Named replays of the example and the comparison report built from them                             |
| `scripts/generate-clue-lab.mjs`   | Writes [the comparison report](storyteller-clue-lab.md) from the replays                           |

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
- `deriveThreads` lists the questions a later clue can speak to. The only
  kind is a wrongly suspected seat: a working Detective was told Yes about
  a pair with no Horror in it. The Detective's Sinful Villager is not
  tracked before that answer exists.

## Scoring

`rankClues` orders one task's candidates under the policy named by
`POLICY_VERSION`. It only orders them: it cannot add, remove or change a
candidate, so a clue never becomes true or false to fit a story. Each
feature is a value from 0 to 1 with a reason code.

| Feature     | Weight | Values                                                                                                                                                                                   |
| ----------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Connection  | 30%    | 1.0 places the real role of a wrongly suspected seat; 0.7 names the same role as another player's sound clue with some seats in common; 0.4 repeats that clue's exact seats; 0 unrelated |
| Deduction   | 30%    | 0.1 the recipient was already told it, or it is public; 0.9 narrows a clue the recipient already holds; 0.8 names a Villager role; 0.7 names another role type                           |
| Pacing      | 15%    | 0.5: how tense the table is isn't recorded                                                                                                                                               |
| Opportunity | 15%    | 0.8 the recipient is alive; 0.3 they are dead                                                                                                                                            |
| Variety     | 10%    | 0.9 minus 0.5 times the share of the last three chosen clues naming the same role type; 0.5 when no clue has been chosen yet                                                             |

- A feature with nothing to read is 0.5 and says so (`no-prior-evidence`,
  `tension-not-tracked`, `no-recent-choices`).
- A penalty of 0.1 is taken off for each time beyond the first that a seat
  in the candidate was already named in a chosen clue. The result is kept
  between 0 and 1.
- The policy picks the best score. Exact ties fall in the order the seed
  gives, which is also the neutral pick's order, so with no evidence the
  two picks agree.
- `neutralPick` chooses among the same legal options from the seed alone,
  whatever has been told.
- `closeCalls` lists the options within 0.05 of the best. It is for
  offline study; live play never varies its pick.
- `Ranking.inputs` is a digest of everything the ranking depends on: the
  policy, task, option set, seed and canonical facts. Facts supplied twice
  or in another order give the same digest.
- `rankFor(g, task, facts, seed)` ranks beside a game without writing to
  it.

## Comparison report

`lab.ts` holds the named replays (`LAB_FIXTURES`) and `labReport()`.
[storyteller-clue-lab.md](storyteller-clue-lab.md) is that report,
committed; regenerate it with
`node --experimental-strip-types scripts/generate-clue-lab.mjs` after
changing the policy or a replay. A replay that needs a clue after a
Detective's answer marks its second night as one on which information
roles learn again, as they do after a finished Night Rite.

## Extension and verification

| Test                              | Covers                                                                                                    |
| --------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `tests/storyteller-clues.test.ts` | Every Lanterns candidate against the engine, refusals, no side effects, larger deals                      |
| `tests/storyteller-score.test.ts` | The named replays, the Teacher reversal, threads, private and public clues, replay, no writes, the report |
