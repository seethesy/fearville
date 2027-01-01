# Architecture overview

System boundaries, request paths and data ownership. Navigation lives in
[REPO_MAP.md](../REPO_MAP.md); detailed behaviour lives in the linked docs.

## Runtime

One Cloudflare Worker serves everything ([worker.ts](../worker.ts)):

| Path                                      | Handled by                                                                                                         |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `/.well-known/apple-app-site-association` | `lib/mobile/apple-association.ts`                                                                                  |
| `/api/table/socket` (WebSocket upgrade)   | `app/api/table/socket/route.ts`, forwarded to the table's Durable Object                                           |
| Everything else                           | vinext (`vinext/server/fetch-handler`): React server components under `app/` and HTTP APIs in `app/api/*/route.ts` |

The Worker also exports two Durable Object classes: `GameTable`
([lib/game/table-object.ts](../lib/game/table-object.ts)) and
`EnvironmentProbe` ([lib/runtime/probe.ts](../lib/runtime/probe.ts)).
`worker.ts` adds `environmentHeaders()` from
[lib/runtime/config.ts](../lib/runtime/config.ts) to every response except
WebSocket upgrades (101), without overriding a route's own value: the
security set (`X-Content-Type-Options: nosniff`, `Referrer-Policy`,
`Content-Security-Policy: frame-ancestors 'none'`, `X-Frame-Options: DENY`)
everywhere, `Strict-Transport-Security` on staging and production, and
`X-Robots-Tag` on staging. The app cannot be framed; the iOS shell loads it
top-level. There is no script or style CSP yet (RSC injects inline scripts).
Files that Workers Static Assets serves directly (built JS/CSS, `public/`) do
not pass through `worker.ts` and so lack these headers.

The Worker's `scheduled()` handler runs once an hour (the cron trigger in
`wrangler.jsonc`, the same in every environment) and deletes lapsed D1 rows:
`pruneExpired` in [lib/runtime/expiry.ts](../lib/runtime/expiry.ts). It asks
up to 100 live tables whether everyone has left them
([realtime.md](realtime.md#a-table-that-everyone-has-left)), then
sees that the queue of AI games moves ([ai-games.md](ai-games.md#the-queue)) and
carries on for up to 20 seconds with saved AI games that need a new score
([ai-games.md](ai-games.md#enjoyment)). One job that fails holds up none of the
others ([lib/runtime/cron.ts](../lib/runtime/cron.ts)). There is no other
scheduled work; table timers are Durable Object alarms
([realtime.md](realtime.md)).

Bindings ([wrangler.jsonc](../wrangler.jsonc), local:
[wrangler.local.json](../wrangler.local.json)):

| Binding                                                  | Purpose                                                                                                                                                                                                                     |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DB` (D1)                                                | Accounts, members/credentials, social records, admin, flags, text, compatibility copy of tables. Schema: [db/schema.ts](../db/schema.ts); migrations: [drizzle/](../drizzle/)                                               |
| `GAME_TABLE` (Durable Object)                            | One `GameTable` per room code (`idFromName(code)`), the authoritative live game. An admin's AI games run in objects of the same class named `ai:<run id>` ([ai-games.md](ai-games.md#runs)). See [realtime.md](realtime.md) |
| `ENVIRONMENT_PROBE` (Durable Object, staging/production) | Infrastructure reachability check used by `/api/health`                                                                                                                                                                     |
| `STAGING_DB` (D1, production only)                       | Lets production admins edit staging remote switches only (`lib/flags/flags.ts`)                                                                                                                                             |

Environments are `local`, `staging` and `production`, selected by the
`ENVIRONMENT` variable (`lib/runtime/config.ts`). Local development sets
`ENVIRONMENT=local` explicitly (top-level `vars` in `wrangler.jsonc`, and the
integration test server's bindings); the staging tools refuse a missing or
unknown value. Deploys run only in CI:
[deploy-pipeline.md](deploy-pipeline.md), [cloudflare-deploy.md](cloudflare-deploy.md).

The browser sends crash reports straight to Sentry, the one outside service it
posts to besides the voice service a player joins ([voice.md](voice.md)); `SENTRY_BROWSER_DSN` turns them on per environment
([crash-reports.md](crash-reports.md)).

## Clients

- **Web**: the same Worker renders the hub (`app/page.tsx` and sibling routes)
  and the live table (`app/table/page.tsx`).
- **iOS**: a Capacitor shell in [mobile/](../mobile/README.md) loads the hosted
  web UI; native features go through `lib/native/` bridges. Decision record:
  [mobile-shell-decision.md](mobile-shell-decision.md). There is no Android shell yet.
  Event sounds and the soundtrack play from the web layer in the
  shell as in Safari, and need no native change
  ([mobile.md](mobile.md#sound)).

Moving between the app's pages keeps the document, the root layout and its
providers (`lib/page-change.ts`, `components/page-changes.tsx`). The
framework's router fetches the next page and has no time limit of its own, so
a change that shows nothing within `CHANGE_LIMIT`, fails, or gets an answer
from another build loads the page in full once. The router keeps no page
answers (`staleTimes` in `next.config.ts`), so each move to another page
checks the build.

The table page keeps a WebSocket to the table (`hooks/use-table-socket.ts`,
`lib/game/socket-client.ts`) and falls back to polling `GET /api/game`
(`FALLBACK_POLL_MS`); leaving the page closes it and ends the polling. Actions post to `POST /api/game` or travel over the
socket.

## Live table request path

```text
client ─► app/api/game/route.ts ─► authMember()      (lib/game/store.ts, D1 members)
                                └► table(code)         (lib/game/table-client.ts)
                                    └► GameTable DO    (lib/game/table-object/)
                                        ├ execute()    (lib/game/engine.ts → script modules)
                                        ├ persist parts (lib/game/object-storage.ts, parts.ts)
                                        ├ D1 projection (lib/game/part-store.ts)
                                        └ tableView()  (lib/game/visible-view.ts → view.ts)
```

1. The route authenticates the member credential against D1 (cookie
   `ct_session` or bearer token) and resolves admin observer grants.
2. The `GameTable` object serializes whole operations (`lib/game/serial.ts`),
   revalidates membership against its seat cache (`table-object/seats.ts`,
   dropped by `notify(code)` on any outside D1 change), runs the command through the engine and persists
   only changed SQLite parts before replying.
3. Each viewer receives a filtered view built by `lib/game/view.ts`; hidden
   information never leaves the server unfiltered.

The table object is tested in the Workers runtime itself, with direct access
to its storage, alarm and sockets ([testing.md](testing.md#table-object-tests)),
and over HTTP and WebSocket by the integration suites.

Details, retention, alarms and the D1 compatibility projection:
[realtime.md](realtime.md). Domain map: [game-engine.md](game-engine.md).

## Data ownership

| Data                                         | Owner                                                                                                                 | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Live game state (`Game`)                     | `GameTable` Durable Object storage                                                                                    | Split into parts (`lib/game/parts.ts`); D1 keeps a projection for admin, lobby indexes, recaps and social queries                                                                                                                                                                                                                                                                                                                                                         |
| Membership credentials                       | D1 `members`                                                                                                          | Stored as SHA-256 hashes; see [features.md](features.md)                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Closed-table tombstones                      | D1 `lobby_closures` (`lib/game/closures.ts`)                                                                          | Hashes of seated credentials whose lobby the Storyteller closed or whose table everyone had left, and the code of the latter, kept until the credentials would expire, so `GET /api/game` can answer 401 with `reason: 'lobbyClosed'` or `'everyoneLeft'`                                                                                                                                                                                                                 |
| Village Square text (Online Play)            | D1 `square_messages` (`lib/game/online/square-store.ts`)                                                              | Never part of `Game`, views, recaps or snapshots. Written by the table object outside the commit path; kept per game transcript as long as the table or the participant recap exists (D1 triggers): [online-play.md](online-play.md#village-square-text)                                                                                                                                                                                                                  |
| House text (Online Play)                     | Nobody: the table object passes it on (`lib/game/table-object/house-text.ts`)                                         | Held only by the browsers inside the house, for their own visit. Never in `Game`, views, D1, object storage, snapshots, recaps, logs or pushes, except the one message a reader reports, which the table confirms it delivered and copies to D1 `player_reports` for moderators ([online-play.md](online-play.md#reports)). The object's storage holds one random key per table (`proof_key`) that signs each delivered copy: [online-play.md](online-play.md#house-text) |
| Voice (Online Play)                          | Sound: the LiveKit service, in transit only. Who may hear and speak: `Game.online.voice` (`lib/game/online/voice.ts`) | Sound goes from device to service to device and never reaches the Worker, D1, storage or a log. A place is in no recap or rewind snapshot. What still has to end at the service is in the table object's own storage (`TableMeta.voiceEnds`): [voice.md](voice.md)                                                                                                                                                                                                        |
| Observations of public talk (AI Storyteller) | Memory of the `GameTable` object (`lib/game/signals/observe.ts`)                                                      | Only while every player agreed. In no storage, log, view or D1 row; gone when the object sleeps. No game depends on them in this release: [public-claims.md](public-claims.md#when-it-may-change-a-clue)                                                                                                                                                                                                                                                                  |
| Accounts, identities, sessions               | D1 (`lib/accounts/`)                                                                                                  | Google/Apple OIDC: [account-setup.md](account-setup.md)                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Phones that get notifications                | D1 `push_devices` (`lib/push/`)                                                                                       | One push token for each sign-in on an iPhone; ends with the sign-in: [mobile.md](mobile.md#push-notifications)                                                                                                                                                                                                                                                                                                                                                            |
| Game records, ratings, friends, invites      | D1 (`lib/social/`)                                                                                                    | Survive table deletion: [social-system.md](social-system.md)                                                                                                                                                                                                                                                                                                                                                                                                              |
| Trust wallet, cosmetics                      | D1 (`lib/trust/`)                                                                                                     | [trust-economy.md](trust-economy.md)                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Puzzle Room attempts, saves and challenges   | D1 `puzzle_attempts`, `puzzle_visits`, `spell_letters`, `puzzle_saves`, `puzzle_challenges`                           | Apart from live tables; a guest's belong to a hashed browser id: [night-rite.md](night-rite.md#attempts-the-clock-and-pausing)                                                                                                                                                                                                                                                                                                                                            |
| Admin audit, flags, feedback                 | D1 (`lib/admin/`, `lib/flags/`, `lib/feedback/`)                                                                      | [admin-runbook.md](admin-runbook.md), [feedback-forms.md](feedback-forms.md)                                                                                                                                                                                                                                                                                                                                                                                              |
| AI games (admin only)                        | D1 `ai_runs`, `ai_games`, `ai_game_seats`, `ai_game_logs` (`lib/ai-games/`)                                           | A game that is on lives in its run's own object and reaches D1 when it ends. No account, member or real table is involved: [ai-games.md](ai-games.md#runs)                                                                                                                                                                                                                                                                                                                |
| Personal data inventory                      | —                                                                                                                     | [privacy-data-inventory.md](privacy-data-inventory.md)                                                                                                                                                                                                                                                                                                                                                                                                                    |

## Game scripts

The engine depends on the [ScriptRules contract](../lib/game/engine/script.ts).
It never imports a concrete script. The public game entry points load
[the registration module](../lib/game/scripts.ts), which maps each version to
its plugin. The table stores only its existing script id. Every operation
looks up the rules for that table, so switching tables or restoring a saved
game requires no change to storage.

A script supplies setup checks, initial state, night tasks, legal choices,
resolution, death and vote effects, day actions, controls, view fields and
win conditions. Both scripts reuse the queue and curse helpers in
`lib/game/rules/`. To add a script, implement the contract in its own folder
and register its versions in `scripts.ts`. Keep imports inside the script or
point them at shared helpers. Never import another script or the registration
module there. The import check in `npm run check` rejects these dependencies
and runtime cycles. The isolation test loads each plugin with the other
script and registration module unavailable.

## Constraints

**Enforced by code or CI**

- Server authority: clients send commands; the engine validates every rule and
  permission (`requireThat` in `lib/game/engine/shared.ts`).
- Write endpoints check origin (`checkOrigin`) and rate limits from
  `lib/http.ts`. Per client IP (`limited`): session entry/create, table
  previews (`GET /api/session/preview`, 30 a minute, counted apart from
  joining), social, feedback, reports, tutorials, presence, OAuth start/exchange,
  opening a puzzle and the staging seed. Per player credential: table
  actions over `POST /api/game`, `POST /api/rite` and the socket, 600 a minute
  in one shared bucket counted in memory by the table's Durable Object
  (`limitTableAction`, `table-object/rate.ts`; no D1 write), of which at most
  120 may mark messages as read. Per account: `POST /api/accounts`
  (60 a minute) and `POST /api/push` (20). Per account or guest: play in the Puzzle Room. Per client IP
  and account: admin requests (through `requireAdmin`). Not limited: `DELETE /api/session` (clears a cookie)
  and the Apple OAuth callback. Over the limit returns 429.
- `npm run check` (oxlint with type errors, the affected unit tests, repo
  map), and CI, which adds `tsc`, every unit test and the integration suites
  ([testing.md](testing.md)).

**Conventions (from [AGENTS.md](../AGENTS.md), reviewed, not mechanically enforced)**

- Hidden information stays out of other players' views, push payloads, logs
  and error reports.
- Migrations are additive; API and view-model changes add optional fields.
- Generated files carry a `GENERATED` header and are regenerated, not edited.
