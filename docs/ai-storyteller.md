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
| `lib/game/storyteller/fixture.ts` | The eight-seat Lanterns example with made-up seat ids, for offline comparison and tests only       |

## Clue candidates

`clueOptions(g, taskKey)` lists every truthful clue for one open night task
and never changes the game or draws a random value.

- **Librarian.** One candidate per pair of other seats still in the game and
  Villager role dealt to one of them. A pair is the same in either order.
  The recipient's own seat is left out, because a pair with it names the
  holder outright. `librarianRefusal` gives the reason a combination is not
  a candidate (`same-seat`, `own-seat`, `wrong-role-type`, `no-holder` and
  so on); the truth test is `pairClueHolds`, the one `hofResolve` enforces.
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

## Extension and verification

| Test                              | Covers                                                                               |
| --------------------------------- | ------------------------------------------------------------------------------------ |
| `tests/storyteller-clues.test.ts` | Every Lanterns candidate against the engine, refusals, no side effects, larger deals |
