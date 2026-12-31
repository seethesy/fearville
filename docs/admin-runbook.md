# Admin console

## Enable access

Deploys apply pending D1 migrations before the new server goes live ([deploy-pipeline.md](deploy-pipeline.md)). Do not run the local fixture scripts against production.

Configure the **server-only** runtime variable `ADMIN_EMAIL_ALLOWLIST=sybertechlabs@gmail.com`. Empty or multiple entries disable admin access. Never use a public/client environment variable. Configure Google OAuth as described in [account setup](account-setup.md), then sign in with that exact verified Google address. The validated callback assigns the reserved admin role; clients cannot assign it. Apple authentication and provider linking cannot grant admin access.

Admin sessions last one hour and every admin request rechecks Google provenance, verified email, expiration and the current allowlist. Removing the allowlist disables access on the next request after the runtime configuration takes effect. The reserved account remains excluded from player flows; removal of access does not turn it into a player. Sign out or revoke its account sessions to terminate credentials. Admin API requests are limited to 120 per minute per account/IP through the existing limiter.

The web account boundary and native root present the admin shell instead of player screens. Promotion removes existing participation and player attribution, revokes old credentials, and cancels any hosted active table. Use a separate ordinary account for gameplay.

## Commands

Enter `help` for the authoritative registry and argument syntax. Account arguments accept a username or account ID; lobby arguments accept a session code. Commands target registered accounts, not anonymous guest identities.

| Commands                                            | Behavior                                                                                                                                                                                                                                          |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `inspect <account>`                                 | Account, moderation, progression and owned items                                                                                                                                                                                                  |
| `xp give/remove/set <account> <amount>`             | Nonnegative XP balance; derived level updates with the existing progression curve                                                                                                                                                                 |
| `catalog`, `grant/revoke <account> <item>`          | Durable ownership from the server catalog; existing free cosmetics remain free                                                                                                                                                                    |
| `ban <account> [reason]`, `unban <account>`         | Ban revokes access and removes table memberships; unban requires a fresh sign-in                                                                                                                                                                  |
| `mute <account> [minutes]`, `unmute <account>`      | Block chat and social outreach (friend requests and accepting them, invitations and accepting them, ratings, username changes); blocking, unblocking, removing friends, declining, revoking and privacy stay open. Omitted duration is indefinite |
| `signout <account>`                                 | Revoke account, seat and pending native sign-in credentials                                                                                                                                                                                       |
| `reset <account>`                                   | Reset XP, Elo and granted items while retaining game history                                                                                                                                                                                      |
| `lobbies`, `lobby <code>`                           | List up to 100 active tables or inspect a specific table                                                                                                                                                                                          |
| `kick <account> [code]`                             | Remove from one table or all tables                                                                                                                                                                                                               |
| `endgame <code>`                                    | Administrative cancellation without winner rewards                                                                                                                                                                                                |
| `storyteller <code> <account>`                      | Revoke the prior host's credentials and save a host seat for the replacement account                                                                                                                                                              |
| `text history <key>`, `text revert <key> <version>` | Inspect recent versions or publish a previous version as a new version                                                                                                                                                                            |
| `editors`, `editor grant/revoke <account>`          | List, add or remove the trusted accounts that may edit and publish official text ([ui-text.md](ui-text.md))                                                                                                                                       |
| `testers`, `tester grant/revoke <account>`          | List, add to or take out of the closed test in which the AI Storyteller may read public claims ([public-claims.md](public-claims.md)). Revoking stops the reading at every table the account sits at                                              |

Ban, reset and endgame first show the proposed change. Confirmation uses a five-minute, single-use token bound to the admin session, command and previewed state. If the target changes, preview again. The console supports Up/Down command history and retains responses during the session. Privileged accounts cannot be moderation or progression targets.

Removing an active player uses the engine's departed-player semantics, clears pending choices and the current Rite, and invalidates saved rewind snapshots. Removing the host cancels the game. Storyteller transfer removes the incoming account's active player seat if necessary; the new host resumes through saved lobbies. Neutral notices describe administrative intervention without exposing command details.

## Audit and text editing

Successful command mutations and their audit entry commit in the same D1 transaction. Failed audit insertion rolls back the mutation. Accepted command errors and confirmation previews are also recorded. Authentication failures are rejected before command execution. Database triggers prevent updating or deleting audit and text-version rows. Audit filters support action, target and date range, with 100-row pages. Treat audit contents as privileged account data and retain database backups under the normal operational policy.

Editing official text (what is editable, drafts, publishing, history, reverting and how soon players see it) is described in [ui-text.md](ui-text.md). The admin account and the accounts given `editor grant` can do it. The editor displays the most recent 200 versions of a text; an older known version ID can still be reverted using the console. The public endpoint exposes only registered current values and version numbers, never audit history or editor identities.

## Moderation queue

The web admin shell lists reports oldest first, with reporter, reported handle/content and table context. Filter by status and page through 100 reports at a time. Dismiss, warn, remove content and suspend require a preview and single-use confirmation. Their report resolution, source-content change/account ban and audit entry share one transaction. Warnings appear in the target account response and web account panel. Review reports within 24 hours. Console equivalents: `reports [status]` and `report <id> <dismiss|warn|remove|suspend> [note]`.

Admin game changes use the split-part store and preserve concurrent-write guards. Saved credentials are rechecked in the same core/chat write, so a revoked request cannot commit after a ban or Storyteller transfer. Audit records omit roles, private notes, night choices and credentials.

## Remote switches

**Remote switches** tab. Switches are stored per environment in `feature_flags` (`lib/flags/`). Workers cache them for about 30 seconds; the public subset is served at `/api/flags`, which the maintenance banner and setup screens poll.

- **on / off**: off affects new games and new requests only. A game captures switches when it starts: switched-off Rite puzzles leave its Rite (vigils are re-planned) and a switched-off script can't be started.
- **Puzzle games** (`rite.board`, `rite.grid`, `rite.ritual`, `rite.lab`): one switch for each game, in the Puzzle Room and the Night Rite alike. Off, the server refuses to make that puzzle in the Puzzle Room (`/api/puzzles`), a new Night Rite cannot use it and the Rules page leaves out its guide; turned on again, all of it comes back. The **Ritual of Divination** starts **off**; the others start on.
- **Puzzle Room** (`puzzle.souls`, `puzzle.seal`, `puzzle.spell`): one switch for each of Lost Souls, Seal of Warding and Spellcaster; all start **off**. Turn one on and the game is in the Puzzle Room with its campaign, and Spellcaster beside a game at a table too. Turned off again, nothing new opens, a puzzle in play can be finished, and what players have solved and saved is kept.
- **Night Rite** (`rite`): off, new games have no Night Rite. The Puzzle Room keeps every game that is on.
- **kill** (Night Rite and each puzzle): off, and running games end it. Killing the Rite closes it with no reward and a message. Killing one puzzle withdraws its unfinished vigils and the remaining vigils decide the Rite. Kills need a confirmation; running tables in this environment are notified immediately.
- **Online Play** (`online`): off refuses creating an online table and switching a table to online, and the **Online** choice is not offered; running online tables continue, and their Storytellers can still switch them to in person. Kill also turns it off at every running table, in any phase, with a message to the table; those tables play on in person until their Storytellers switch them back, once it is on again.
- **Voice at Online Play tables** (`online.voice`): starts **off**, and stays without effect where the voice service's address, key and secret are not set ([voice.md](voice.md#running-it)). Off, nobody can join voice; people who are in it stay until they move or leave. Kill puts everyone out at once. Text goes on either way.
- **AI Storyteller tables** (`ai`): starts **off**. Until it is turned on nobody can make a table the AI Storyteller runs. The Play page never offers one. Turned off again, no new table is made and no new game starts at an existing one; a game already running plays on, with neutral picks in place of scored ones. It has no kill.
- **Rated games need the AI Storyteller** (`ai.rated`): starts **off**, and any game may be rated. Turned on, a new game a person runs is never rated: its **Rated** switch is off, cannot be turned on and says “Rated games need the AI Storyteller.” Games the AI Storyteller runs are rated unless their organizer turns that off. It counts when a game starts; a running game keeps the value it started with, whichever way the switch goes. While `ai` is off no AI Storyteller game can start, so with this on no new game is rated. It has no kill.
- **AI Storyteller scored choices** (`ai.scoring`): starts on and matters only while `ai` is on. Turn it off first when a scored deal or clue looks wrong: tables stay open, new games are dealt and played on neutral picks among the legal options, and a game already running changes to them at its next step and stays that way until it ends. It has no kill.
- **AI Storyteller reads public claims** (`ai.text`): starts **off** and matters only while `ai` is on. On, an organizer can ask the players of an Online Play table the AI Storyteller runs to agree to it, and accounts in the test (`tester grant`) can; see [public-claims.md](public-claims.md). Turned off, every running table is told and stops at once, for the rest of its game. Claims themselves are messages and need no switch. It has no kill.
- **AI Storyteller lets public claims break near ties** (`ai.text.influence`): reserved and **off**. Turning it on does nothing until a release opens it ([public-claims.md](public-claims.md#when-it-may-change-a-clue)).
- **Accounts**: `signups` off refuses new accounts (existing sign-ins work); `guests` off refuses joining a table without an account.
- **Reserved** (push, shop, purchases): stored and audited now; the features that ship later enforce them.
- **Maintenance banner**: text, severity, optional _pause new games_ (refuses creating tables and starting games; running games continue).
- **App builds**: minimum/recommended build and optional update link per platform.

The production console also edits **staging** switches through the `STAGING_DB` binding (switches only); the staging console edits staging only. Edits made from production to staging are audited in production's log and reach staging tables on their next action (no immediate push).

## AI games

The **AI games** tab has the server play whole games by itself, with a coded CPU player in every seat and the AI Storyteller running the table ([ai-games.md](ai-games.md)). They need no switch and no key, and never touch a player's stats, ratings, history or puzzle scores.

- **New AI game**: the version, players, number of games and speed, the roles, the AI Storyteller's style, and how each CPU plays. A set of roles that does not fit the script's counts cannot be started, and the page names the team that is short or over. An archetype or skill on **Random** is drawn again for every game. **Table mix** sets the whole table at once: for 10 players with 2 Experts among Casual and Skilled ones, put Casual and Skilled in the mix and set Expert to 2. The **?** beside a setting says what it means, and **What the settings mean** has them all.
- **Several sets**: on New AI game, **Add another** starts a blank set and **Duplicate** copies the open one to change. Move, open or remove them in the list, up to 20. One button adds them all to the queue in that order, or none when one needs a change or the queue lacks room: the page opens that set and says why.
- **Run again** on a saved game, or **Run this set again** on a set, opens New AI game with its settings. **New deals** gives other games of the same kind. **The same deals** plays the old ones again, which shows what a change of style or bots does to the same tables. **Templates** keeps a setup under a name for every admin.
- **The queue** plays one set after another with the page closed. **Sets at once** says how many go on side by side. Set it to 1 to spread the work over a night. A new set waits when others are before it. Move, remove or clear the ones that wait, or pause the queue: what is playing goes on, and nothing else starts. It holds up to 2,000 games. A set that failed says why, and stays until you remove it. If the queue ever stands still, it starts again within the hour.
- **A running game** can be watched, paused, sped up, slowed down and stopped. It also goes on with the page closed. At **Fast** ten players take about half a minute and 20 about a minute and a half. Nobody can follow such a game: the page lists the results, and each log opens when its game is over. A change to or from Fast starts with the next game. A stopped game keeps its log and counts in no win rate.
- **The record** has the figures, the finished games and their logs. **Download** gives everything the filters show as one zip.
- **Delete** is permanent: the game leaves the list, the figures and later downloads. The audit log keeps that it was deleted. To delete many, tick them or choose filters and **Select all that match**. If it stops halfway, choose **Continue**.

Logs stay until an admin deletes the game or removes them. **Remove logs** keeps the game and every number, and frees the space. Download them first: a removed log cannot be brought back. One game takes about 15 KB of D1 with 5 players, 50 KB with 10 and up to 260 KB with 20.

## Verification and release checks

Run `npm run check` before committing. CI builds the Worker, runs every HTTP integration suite against isolated D1 and validates the Capacitor shell in `.github/workflows/mobile-ios.yml`. Admin integration uses an ephemeral Miniflare/D1 database with no deployed credentials or test-authentication endpoint; it covers provenance, privilege escalation, expired/revoked sessions, gameplay denial, confirmations, audit rollback, moderation, split-storage controls and text history.

Real Google sign-in and device interaction are exercised on configured staging. Staging OAuth callbacks and provider secrets are set up as in [staging-sign-in-setup.md](staging-sign-in-setup.md). Do not apply local fixture scripts to production.
