# Admin console

## Enable access

Apply all pending D1 migrations in order, including `0009_colossal_wind_dancer.sql` and `0010_immutable_admin_history.sql`, before releasing this server. Use the deployment's existing migration process; do not run the local fixture scripts against production. Migration 0009 adds roles, moderation, session provenance, XP adjustments, item ownership, audit records, UI text versions and one-use confirmations. Migration 0010 makes audit and text history immutable.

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
| `testers`, `tester grant/revoke <account>`          | List, add to or take out of the closed test in which the AI Storyteller may read public claims ([public-claims.md](public-claims.md)). Revoking stops the reading at every table the account sits at                                              |

Ban, reset and endgame first show the proposed change. Confirmation uses a five-minute, single-use token bound to the admin session, command and previewed state. If the target changes, preview again. The console supports Up/Down command history and retains responses during the session. Privileged accounts cannot be moderation or progression targets.

Removing an active player uses the engine's departed-player semantics, clears pending choices and the current Rite, and invalidates saved rewind snapshots. Removing the host cancels the game. Storyteller transfer removes the incoming account's active player seat if necessary; the new host resumes through saved lobbies. Neutral notices describe administrative intervention without exposing command details.

## Audit and text editing

Successful command mutations and their audit entry commit in the same D1 transaction. Failed audit insertion rolls back the mutation. Accepted command errors and confirmation previews are also recorded. Authentication failures are rejected before command execution. Database triggers prevent updating or deleting audit and text-version rows. Audit filters support action, target and date range, with 100-row pages. Treat audit contents as privileged account data and retain database backups under the normal operational policy.

Enable **Edit text** in the admin shell. Click a registered text sample, edit its value, then save, reset to default, or preview/revert a version. React renders values as plain text in browsers and mobile shells. Named placeholders such as `{count}` must be preserved exactly. Concurrent saves fail with a reload instruction instead of silently replacing another edit. Reset and revert append versions; they never rewrite history. The editor displays the most recent 200 versions; an older known version ID can still be reverted using the console.

The initial registry covers main-menu copy, navigation, lobby/game tab labels, player counts, the footer and walkthrough titles/steps. Rules content, role definitions and arbitrary player-generated text are outside this initial registry. Add stable keys in `lib/ui-text/registry.ts`, wire the shared web UI consumers. Never reuse a retired key; legacy native-specific keys remain reserved for compatibility with saved text versions.

Active web and iPhone clients ask for published text when a page loads, when it is shown again and every 30 seconds while it is visible (every 5 seconds in edit mode), so a published edit reaches other open pages within about 60 seconds. Offline clients retain the last loaded values or bundled defaults. The public endpoint exposes only registered current values and version numbers, never audit history or editor identities.

## Moderation queue

The web admin shell lists reports oldest first, with reporter, reported handle/content and table context. Filter by status and page through 100 reports at a time. Dismiss, warn, remove content and suspend require a preview and single-use confirmation. Their report resolution, source-content change/account ban and audit entry share one transaction. Warnings appear in the target account response and web account panel. Review reports within 24 hours. Console equivalents: `reports [status]` and `report <id> <dismiss|warn|remove|suspend> [note]`.

Admin game changes use the split-part store and preserve concurrent-write guards. Saved credentials are rechecked in the same core/chat write, so a revoked request cannot commit after a ban or Storyteller transfer. Audit records omit roles, private notes, night choices and credentials.

## Remote switches

**Remote switches** tab. Switches are stored per environment in `feature_flags` (`lib/flags/`). Workers cache them for about 30 seconds; the public subset is served at `/api/flags`, which the maintenance banner and setup screens poll.

- **on / off**: off affects new games and new requests only. A game captures switches when it starts: switched-off Rite puzzles leave its Rite (vigils are re-planned) and a switched-off script can't be started.
- **Puzzle games** (`rite.board`, `rite.grid`, `rite.ritual`, `rite.lab`): one switch for each game, in the Puzzle Room and the Night Rite alike. Off, the server refuses to make that puzzle in the Puzzle Room (`/api/puzzles`), a new Night Rite cannot use it and the Rules page leaves out its guide; turned on again, all of it comes back. The **Ritual of Divination** starts **off**; the others start on.
- **Puzzle Room** (`puzzle.souls`, `puzzle.seal`): Lost Souls and Seal of Warding, off. They have no puzzles yet: turned on, the Puzzle Room shows the game and the server refuses to open one. Leave them off in production.
- **Night Rite** (`rite`): off, new games have no Night Rite. The Puzzle Room keeps every game that is on.
- **kill** (Night Rite and each puzzle): off, and running games end it. Killing the Rite closes it with no reward and a message. Killing one puzzle withdraws its unfinished vigils and the remaining vigils decide the Rite. Kills need a confirmation; running tables in this environment are notified immediately.
- **Online Play** (`online`): off refuses creating a table with Online Play (the Play page never offers it); running Online Play tables continue. Kill also turns it off at every running table, in any phase, with a message to the table; those tables play on in person and do not get it back.
- **AI Storyteller tables** (`ai`): starts **off**. Until it is turned on nobody can make a table the AI Storyteller runs. The Play page never offers one. Turned off again, no new table is made and no new game starts at an existing one; a game already running plays on, with neutral picks in place of scored ones. It has no kill.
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

- **New AI game**: the version, players, number of games and speed, the roles, the AI Storyteller's style, and how each CPU plays. A set of roles that does not fit the script's counts cannot be started, and the page names the team that is short or over.
- **A running game** can be watched, paused, sped up, slowed down and stopped. It also goes on with the page closed. A stopped game keeps its log and counts in no win rate.
- **The record** has the figures, the finished games and their logs. **Download** gives everything the filters show as one zip.
- **Delete** is permanent: the game leaves the list, the figures and later downloads. The audit log keeps that it was deleted.

Logs stay until they are deleted. One game takes about 15 KB of D1 with 5 players, 50 KB with 10 and up to 260 KB with 20.

## Verification and release checks

Run `npm run check` before committing. CI builds the Worker, runs every HTTP integration suite against isolated D1 and validates the Capacitor shell in `.github/workflows/mobile-ios.yml`. Admin integration uses an ephemeral Miniflare/D1 database with no deployed credentials or test-authentication endpoint; it covers provenance, privilege escalation, expired/revoked sessions, gameplay denial, confirmations, audit rollback, moderation, split-storage controls and text history.

Real Google sign-in and device interaction are exercised on configured staging. Staging OAuth callbacks and provider secrets are set up as in [staging-sign-in-setup.md](staging-sign-in-setup.md). Do not apply local fixture scripts to production.
