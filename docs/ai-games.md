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

| Path                              | Responsibility                                                                           |
| --------------------------------- | ---------------------------------------------------------------------------------------- |
| `lib/game/cpu/`                   | A CPU player: what it remembers, what it believes, and each choice it makes              |
| `lib/ai-games/settings.ts`        | The settings of a game and the check of what an admin asks for                           |
| `lib/ai-games/role-sets.ts`       | The role counts for each script and size, and sets drawn or picked within them           |
| `lib/ai-games/match.ts`           | One game from its deal to its end, moment by moment, and its replay from a seed          |
| `lib/ai-games/moment.ts`          | One moment: the clock, the Storyteller's turns and what each player does                 |
| `lib/ai-games/teller.ts`          | What the AI Storyteller did in a turn, with the options it weighed                       |
| `lib/ai-games/breaker.ts`         | The moves a Breaker tries that must be refused                                           |
| `lib/ai-games/checks.ts`          | The rules a game is held to after every change, and the search of a page for secrets     |
| `lib/ai-games/events.ts`          | The events a game is made of. The log, the figures and the downloads all start from them |
| `lib/game/storyteller/styles.ts`  | The AI Storyteller's styles: weights for the parts of a clue's score                     |

## CPU players

A CPU is given a `Sight`: its own page (`view()` in `lib/game/view.ts`, the
page a person in that seat would be sent), the record of what the whole table
has seen, and its own memory of both. `lib/game/cpu/` imports nothing that
holds the game itself, and `tests/cpu-sight.test.ts` fails when it does.

Each choice is a `Decision`: what was chosen, the reason in words, the other
choices considered with their scores, and whether it was drawn at random.

- **Archetype** sets what a player does with what they know: how much they
  talk, how soon they nominate, how far they follow others, how they claim.
- **Skill** sets how much they notice. New players miss contradictions and
  keep to what they were told last. Expert ones weigh every claim against
  every other.
- **Randomness** is the chance that a choice is drawn from the legal ones
  instead. At 100% every choice is, and each is marked.

A CPU's claims are typed (`Claim` in `types.ts`), never free text, so another
CPU can weigh them. Two claims that cannot both be true lower the trust in the
people who made them. A bluff is a role the player has reason to think nobody
else holds, and an able one keeps to what the town already knows for certain.

## Settings and styles

The same settings, seed and build play the same game, choice for choice.
Every random draw comes from the seed and a label (`draw.ts`), never from a
clock or the order of calls.

Roles are drawn for each game, taken from one of the AI Storyteller's presets
or picked one by one. Any set that keeps the script's counts can be played. A
real table still starts only from [the positive list](ai-storyteller.md#the-positive-list):
`automaticIssue` takes the asked-for set as an argument no real table passes.

| Style    | Connection | Deduction | Pacing | Opportunity | Variety |
| -------- | ---------: | --------: | -----: | ----------: | ------: |
| Balanced |         30 |        30 |     15 |          15 |      10 |
| Generous |         20 |        50 |     10 |          10 |      10 |
| Stingy   |         30 |         0 |     30 |          20 |      20 |
| Dramatic |         35 |        10 |     35 |          15 |       5 |
| Neutral  |    Nothing is scored: every answer is drawn, truthful as ever |

Balanced is what real tables use. An admin's own weights are scaled to add up
to 100, and the game keeps the scaled ones.

## Breakers and rule checks

A Breaker plays legal but odd moves (nominating themselves, keeping silent,
choosing the same player every night) and tries moves that must be refused:
too late, twice, out of turn, from the dead, at somebody who cannot be chosen,
or with the Storyteller's own commands. A try is made on a copy of the game
that is thrown away, and is recorded with what was tried, what was expected
and what happened.

After every change `inspect` compares the game with the one before it, and
`leaks` searches a player's page for anything that is not theirs. The list of
checks is `CHECKS` in `events.ts`. A failed one is recorded with the step of
the game it was found at, and `replay(settings, step)` reaches it again. The
game goes on if it can. One that stops moving ends as stuck, with its last
step.
