# Privacy data inventory

Source for Apple's **App Privacy** questionnaire, Google Play's **Data safety**
form and the in-app privacy page (`app/privacy/page.tsx`). Update this file in
the same PR as any change that collects, shares or retains new data.

No advertising, no tracking across apps or websites, no data sold, no data
shared with third parties for their own purposes. Data is processed by the
hosting provider (Cloudflare Workers + D1) on Fearville's behalf.

## Collected today

| Data | Where (table / field) | Purpose | Linked to user | Store category (Apple / Google) | Retention | On account deletion |
|---|---|---|---|---|---|---|
| Email address (from Google/Apple; may be an Apple relay address) | `accounts.email` | Account recovery, admin allowlist | Yes (account) | Contact info: Email / Personal info: Email | While the account exists | Deleted |
| Display name from provider | `accounts.name` | Default name | Yes | Contact info: Name / Personal info: Name | While the account exists | Deleted |
| Provider user ID (Google/Apple subject) | `identities.id` | Sign-in | Yes | Identifiers: User ID / Personal info: User IDs | While the account exists | Deleted |
| Apple refresh token (encrypted) | `identities.refresh_token` | Revoke Sign in with Apple on deletion | Yes | Not displayed | While the account exists | Revoked with Apple, then deleted |
| Handle | `accounts.handle` | Friend search | Yes | Identifiers: User ID / Personal info: User IDs | While the account exists | Deleted |
| Profile: lobby name, avatar choice or uploaded photo (small JPEG), death animation, settings | `account_profiles` | Profile and table appearance | Yes | User content: Photos / Photos and videos: Photos | While the account exists | Deleted |
| Presence (last seen, online visibility) | `account_profiles.last_seen`, `online_visible` | Friends' online status | Yes | Usage data: Product interaction / App activity | Overwritten on each visit; shown online for 90 s | Deleted |
| Privacy settings | `account_settings` | Who can see stats/history, send requests and invites | Yes | Not a collected-data category (app functionality setting) | While the account exists | Deleted |
| Friends, requests, blocks | `friendships` | Social features | Yes | Other user content / App activity: Other user-generated content | While the account exists | Deleted |
| Table invitations | `session_invites` | Invite friends to a table | Yes | Other user content | 24 hours | Deleted |
| Game records: seat name, character, team, result, XP, Elo, MVP votes | `games`, `game_players` | Stats, progression, recaps | Yes, while linked | Gameplay content / App activity: Other actions | Indefinite (other players' history) | Seat becomes "Former player", account link removed |
| Session recaps (seat names, roles, decisions, revealed notes and chat) | `games.recap`, `sessions.state.recaps` | Post-game recap for participants | Yes, while linked | Other user content / Messages: Other in-app messages | Indefinite | Name, photo, notes and messages removed |
| Storyteller ratings given: stars and optional comment | `storyteller_ratings` | Storyteller feedback | Yes | Other user content | 14-day edit window, then kept | Stars kept anonymously, comment deleted |
| Storyteller ratings received | `storyteller_ratings` | Storyteller stats | Yes | Other user content | While the account exists | Deleted |
| Live table state: seat name, role, votes, night choices, private notes, chat | `sessions.state`, `session_parts`, `session_snapshots` | Run the game | Linked via saved seat while signed in | Gameplay content; Messages: Other in-app messages | Until the table is closed | Hosted tables deleted; player seats renamed "Former player", photos, notes and messages removed, including rewind snapshots |
| Village Square messages at Online Play tables: the words, the author's seat and account link, time | `square_messages` | Public text chat for the table; participants reread it during the game and, when signed in, from the game's recap | Yes while the seat is linked to an account; a guest's by seat only | Other user content / Messages: Other in-app messages | With the table while the game is live, then as long as the game's participant recap; text of a game without a recap is deleted when the table closes | The account's messages are deleted in every game; other players' messages stay |
| House messages at Online Play tables (private text inside a Discovery house) | Not stored, with one exception: a message that someone who received it reports (next row). The table passes each message to the people inside the house when it is sent; it stays on their screens until their visit ends | Private talk during Discovery | Not kept, so there is nothing to link, unless reported | Other user content / Messages: Other in-app messages (handled in transit only) | None: no table, log, snapshot, recap or notification holds the words. The table keeps a random signing key (no personal data) until it closes | Nothing to delete, apart from a reported message (next row) |
| Player reports: reason, optional note, reporter/target links (account, and the seat as table code and seat id), handle or message snapshot, resolution. From an Online Play table: one Village Square message or one house message (its words, author seat, time and the reporter's visit id), or a conduct report with no content; the table's code and the game's transcript id | `player_reports` | Moderate abuse. Read by moderators only: never shown to a player or the Storyteller, and the reported player is not told | Yes while account/seat links exist | Other user content | Retained for moderation: kept until a moderator resolves it, after which the row stays and **Remove content** empties its snapshot. A reported house message exists nowhere else. One report per reporter and message | Reports the account made: its account and seat links and its note are removed; the reported message stays for moderators. Reports about the account, or about a seat it holds: name, seat, content snapshot (the reported house or Village Square message included), the reporter's note and the resolution text are removed. Anonymous metadata (kind, reason, table code, times) is retained |
| Seat credentials (hashed) | `members.token_hash`, `account_seats` | Rejoin a seat | Yes | Identifiers: Device or other IDs | 30 days | Deleted |
| Sign-in sessions (hashed) | `account_sessions` | Stay signed in | Yes | Identifiers | 30 days | Deleted |
| Tutorial progress and What's new entries read (`whats-new:<date>`) | `tutorial_progress` | Show each tutorial once; unread dot on Help | Yes | Usage data: Product interaction | While the account exists | Deleted |
| Admin XP adjustments and granted items | `admin_progression`, `account_items` | Administrative progression and ownership | Yes | Gameplay content | While the account exists | Deleted by cascade |
| Administrative audit metadata, decisions and reasons | `admin_audit` | Hold administrative actions accountable | Restricted; account targets are one-way references | Other user content | Retained, append-only | Direct player names/emails and hidden game fields are not copied into the log; operational metadata and moderator reasons remain |
| Published UI text and its versions | `ui_text_versions` | Live official text and rollback | Editor's admin ID | Other user content | Retained, append-only | Official published text remains |
| IP address (hashed with action and minute) | `rate_limits.key` | Abuse prevention | No | Not stored in a linkable form | About 2 minutes | n/a |

Guests: a random seat credential (hashed) plus whatever they type at the table
(name, notes, chat, Village Square messages). Nothing is linked to an identity.
It expires with the seat, except Village Square messages of a recorded game,
which stay under the seat's name in that game's recap for its participants,
and a message of theirs that someone reported, which stays in the report
under the seat's name and id until a moderator removes it. A guest's own
reports keep the seat id as the reporter.

### Feedback forms

Answers to feedback and bug report forms (star ratings, choices, free text, optional contact email in bug reports), with the account id or an anonymous random guest id, app version and platform. Bug reports also keep public table details (code, phase, day/night, script, player count) and client diagnostics (build, OS, connection, request ids). Never roles, alignments, notes or chat. Kept with no time limit; deleted with the account. Store forms: User content (Customer support, Other user content), Contact info (Email, optional).

## Planned (update this file when each ships)

| Data | Ticket | Notes for the store forms |
|---|---|---|
| Crash and error data (Sentry): stack traces, app version, platform, table code, phase. Never tokens, chat, notes or role info | Sentry | Diagnostics: Crash data, Performance data. Linked: no (no user ID sent) |
| Problem reports with optional screenshot and contact email | Report a problem | User content: Customer support; Contact info: Email (optional) |
| Push device tokens (APNs/FCM) | Push notifications | Identifiers: Device ID. Deleted with the account |
| Purchase records (trust ledger, Stripe/Apple/Google receipts) | Shop and purchases | Purchases: Purchase history. Keep only what refunds and tax require, unlinked from personal data on deletion |

## Deletion

- In-app: **Account → Settings → Delete account** on web and in the apps (type DELETE).
- Web: https://fearville.app/delete-account (the URL for Google Play's account-deletion field).
- Code: `lib/accounts/deletion.ts`. Test: `tests/account-deletion-integration.mjs`.
