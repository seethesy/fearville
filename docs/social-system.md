# Accounts, progression, ranked games, and privacy

The account, Friends, player profile, Statistics, and table pages share a server-authoritative Social API. Existing Google/Apple sign-in and saved-seat recovery continue to identify accounts. The schema starts in `drizzle/0003_new_elektra.sql`; CI applies migrations with each deploy ([deploy.md](deploy.md)).

## XP and levels

The default reward is 100 XP for a loss, 150 XP for a win, and 300 XP for the Storyteller of a completed game. Every completed non-sandbox game earns XP. Abandoned lobbies and sandbox games do not. Guest rewards remain associated with their seat and become part of their account when they save that seat.

Each completed game's MVP pool is 100 XP. A player's bonus is their share of all valid votes actually cast, including each of the Storyteller's three votes. Votes for guests remain in the denominator. Fractional shares are retained, so a three-way split does not discard XP. The pool remains unallocated until someone votes. As more votes arrive, existing shares can increase or decrease. A vote can move or be taken back until the table's next game starts, and every change works the same game's shares out again, so a bonus is never counted twice.

Accounts begin at level 1. Level 2 requires 500 total XP. Exponential cumulative thresholds are `ceil(500 × (1.15^(level − 1) − 1) / 0.15)`. Thus the first two level requirements are 500 and 575 XP. There is no configured maximum level. The account record shows current progress, total XP, and XP remaining to the next level. Progression rules live in `lib/social/progression.ts`.

## Ranked Elo

A game a person runs is rated unless its Storyteller turns **Rated** off, in the Host a Table popup or in the lobby's **This table** panel. The choice is settled when the game starts: `prepareProgression` writes it to `Game.ranked` and the snapshot, and it is recorded in `games.ranked`. The server refuses a later change and one from a player (`setRanked`). Turned off is `Game.unrated` (`lib/game/rated.ts`); a table without it is rated, whatever `ranked` an earlier game left in its saved lobby. The next game at the table keeps the choice. Sandbox games are never rated. Accounts begin at 1000 Elo. The Storyteller earns XP without a player Elo change.

An unrated game gives the usual XP, MVP shares, history, statistics and credit for its Storyteller. It changes nobody's Elo, takes no rated-game lock and does not count toward the first 25 rated games. Every player's lobby says **Rated** or **Not rated** (the view's `ranked`), and so do the History page and the recap.

A game the AI Storyteller runs ([ai-storyteller.md](ai-storyteller.md#a-finished-game)) is rated by the same rules unless its table's organizer turns **Rated** off in the lobby. It has no Storyteller: `host_account` stays empty for good, `host_xp` is 0, votes under the Storyteller's name count for nothing and nobody can rate it. Its recap carries `storyteller: 'ai'`, which is how every later read tells such a game apart.

The admin's switch **Rated games need the AI Storyteller** (`ai.rated`, off until it is turned on) leaves rated games to the AI Storyteller. While it is on, a game a person runs starts unrated whatever its lobby says, the server refuses to turn **Rated** on, and the switch in the Host a Table popup and the lobby is off and says “Rated games need the AI Storyteller.” It counts as a game starts (`startsRated`): a running game keeps what it started with, and a lobby's own choice stands again once the switch is off.

Nothing about rating stops a game from starting. A seat that cannot be rated plays normally and gets no Elo change:

- a guest seat (not saved to an account at game start; saving it later transfers XP and history but never Elo),
- an account already holding a seat in another rated game in progress (it is rated only in the game that started first),
- an account on more than one seat, or on a seat and the Storyteller (none of those seats change).

A table with only one alignment (no Good or no Evil player) starts normally and nobody's Elo changes.

At game start, each Good or Evil player's own rating is compared with the average starting rating of the opposing alignment. Teammates, Travelers and the Storyteller are excluded from that opponent average. A Traveler is rated against the average starting rating of every other seated player and wins or loses by their own goal. Guests count at 1000 wherever they are someone's opponent or teammate. Teammate statistics exclude the player themselves.

The confirmed expectation is `1 / (1 + 10^((opponent average − player rating) / 2500))`. K is a third of the original steps: 250 below 2000, 217 from 2000, 183 from 4000, 150 from 6000, and 117 from 8000 onward. The first 10 completed rated games use the hidden 1.7 multiplier; games 11–25 use 1.3; subsequent games use 1. A new account's first even game therefore moves about ±213. The resulting win/loss changes are rounded to the nearest integer and saved at game start. A player's view holds only their own starting Elo and potential gain and loss (`ratingPreview`), and none for a seat or a game that is not rated. It does not receive calibration fields or other participants' account/rating snapshots.

A unique account reservation, committed atomically with starting the game, prevents overlapping rated games from using the same rating or calibration position; only seats whose Elo can change take one. If two tables start in the same instant with the same account, the second start is refused once and succeeds on retry with that seat unrated. Reservations remain until the result is durably recorded. Starting ratings and potential changes remain fixed when the Storyteller makes role changes. Final character/alignment determines the recorded outcome. When the Jester wins (`games.winner` is `jester`), `eloChange` in `lib/social/progression.ts` gives the Jester twice their saved gain and takes a quarter of the saved loss from every other rated player, Travelers included, rounded to the nearest whole number; a Jester who is a guest changes nothing for the others. The shown gain and loss stay the ordinary ones for everyone but the Jester, whose own gain is doubled once their role card is turned over, so no figure tells that a Jester is in play. There is no added Elo floor.

## Records and statistics

Statistics are aggregated from durable per-game records, rather than separate mutable totals. They include games, wins, losses, win percentages, good/evil and ranked records, script → role type → character breakdowns, average opponent and teammate Elo, current/peak Elo, MVP votes and bonus XP, current/best win streaks, survival percentage, average game duration, and Storyteller feedback. Character credit uses the final actual role, including promotions and hidden roles. On narrow screens the character statistics table scrolls sideways inside a region named by its caption that takes keyboard focus, so arrow keys scroll it.

History includes script, mode, date, duration, player count, final character, outcome, XP, MVP votes, Elo change, and starting lobby averages. Older games are available in pages of 20. Existing records retain their original wins/losses and character credit; unavailable legacy script/starting ratings are explicitly shown as unavailable, and past games are not retroactively assigned XP or ranked changes by the migration.

Rematches use distinct game-start identifiers. Guest seats can be linked after a rematch without losing prior records. Repeated polls and requests upsert the same result. Session-version guards stop stale requests from restoring withdrawn results or overwriting newer votes. Rewinding a completed game removes its XP, Elo, statistics, and ratings; ending it again records the corrected result. Later matches retain their originally frozen potential changes. Archived MVP updates are reconciled on subsequent polls after a transient persistence failure.

## Friends and visibility

Users can request, accept, decline/cancel, remove, block/unblock, open profiles, and invite accepted friends to their lobby. Simultaneous mutual requests yield one accepted friendship. Invitations require current friendship, membership of the sending table, lobby capacity, and recipient preferences. Accepting an invitation atomically creates the seat, saves it to the account, and consumes the invite, preventing concurrent double acceptance. Removing a friend or blocking withdraws pending invitations in both directions. Disabling invitations withdraws invitations waiting for that recipient.

The Account page offers separate Public / Friends / Private settings for statistics (including level, Elo, and Storyteller averages) and match history. Public means any signed-in player. New accounts default to Friends for both. Requests can be enabled for everyone or disabled; invitations can be enabled for friends or disabled. API checks enforce these choices for profiles and direct paginated-history requests. Private statistics do not leak through a public games-played summary. Blocks override public visibility in both directions. Storyteller feedback comments remain visible only to their recipient.

## Validation

The D1 statements for the start snapshot, results, MVP sync and seat linking are in `lib/social/records.ts` and take the database as an argument; `lib/social/start.ts` and `lib/social/results.ts` call them with the Worker's. `tests/storyteller-pilot.test.ts` runs them on a migrated in-memory database (`tests/sqlite-d1.ts`).

`tests/rated-games.test.ts` takes the Rated choice from the lobby to the recorded result. `tests/progression.test.ts` checks formulas, all tier/calibration boundaries, opposing-team averages, fractional MVP rewards, exponential thresholds, privacy, and snapshot redaction. `tests/progression-integration.ts` exercises the actual local D1/API flow, including eligibility, ranked reservations and rollback, rewards, rewind withdrawal, archived votes/recovery, script rematches, an unrated game beside a rated one, a lobby saved with an earlier game's rating, profile/history privacy, concurrent friendship requests and invitation acceptance, and invitation withdrawal. The existing social suite also covers account linking, invites, feedback, rewind, and deletion.

### Puzzle challenges

A player may send a solved non-campaign board to friends once per recipient. The challenge popup asks which friends the sender has already challenged on that board (`GET /api/puzzles/attempts?challenged=<attempt>`, for its sender alone) and does not offer them again; one whose answer was lost can be sent again, and the server keeps a single challenge. A pending challenge lasts thirty days or until dismissed, solved or conceded. The Puzzle Room shows both results when the recipient solves their attempt. Blocks hide both directions. Disabled games keep pending challenges unavailable.
