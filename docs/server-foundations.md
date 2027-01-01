# Server foundations

Shared server helpers that most API routes use. Reuse these instead of writing
new auth, response, rate-limit or configuration code. Feature behaviour is
documented elsewhere; see [REPO_MAP.md](../REPO_MAP.md).

## Table credentials

**Use for** any route that acts for a seated player or the Storyteller.
Canonical implementation: [lib/game/store.ts](../lib/game/store.ts).

| Export                 | Contract                                                                                                                                                                                                                     |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `authMember(r)`        | Reads the `ct_session` cookie or `Authorization: Bearer` token, looks up its SHA-256 hash in D1 `members`, returns `{ actor, code }`. Admin table grants need the admin's own account session; observer grants are read-only |
| `auth(r)`              | `authMember` plus: not an observer, and the player has not departed                                                                                                                                                          |
| `authenticatedRead(r)` | `authMember` plus the table's current `game` and `version` from `GameTable`                                                                                                                                                  |

Reference consumer: [app/api/game/route.ts](../app/api/game/route.ts).

## HTTP helpers

**Use for** every API route and the `GameTable` Durable Object. Import from
[lib/http.ts](../lib/http.ts), which re-exports `lib/http/`. The
folder imports nothing from a `lib/<domain>/` folder, only `db/`
(`tests/http-imports.test.ts`), so accounts, admin and social code use it
without importing the game store.

| Export                                                           | File             | Contract                                                                                                                                     |
| ---------------------------------------------------------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `json(data, status?, headers?)`                                  | `response.ts`    | JSON with `Cache-Control: no-store, private` and `X-Content-Type-Options: nosniff`                                                           |
| `errorResponse(e, where?)`                                       | `response.ts`    | Classifies a thrown value (below). `where` is the `Request` (only its path is logged) or a label such as `'/api/flags'`                      |
| `logTableFault(e, place, table?)`                                | `response.ts`    | Logs what a background step of a live table threw, where no reply waits for it (below)                                                       |
| `checkOrigin(r)`                                                 | `response.ts`    | Rejects a cross-origin `Origin` header. Call first in write handlers                                                                         |
| `UserError(message, status?, code?)`, `requireThat(ok, message)` | `response.ts`    | A deliberate, player-facing failure (status 400 unless a 4xx is given; `code` goes in the body). `requireThat` throws one when `ok` is falsy |
| `hash(token)`                                                    | `credentials.ts` | Lowercase hex SHA-256; credentials are stored as hashes                                                                                      |
| `tokenOf(r)`                                                     | `credentials.ts` | Table credential: `Authorization: Bearer` header, else the `ct_session` (`cookieName`) cookie                                                |
| `readCookie(r, name)`                                            | `credentials.ts` | One cookie's value, or `''`                                                                                                                  |
| `limited(r, kind, limit)`, `limitedBy(id, kind, limit)`          | `rate-limit.ts`  | See [Rate limiting](#rate-limiting)                                                                                                          |

`errorResponse` classes, checked in this order:

| Thrown                                                                                                                               | Status                       | Body `error`                                                             | Logged                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `Error(RATE_LIMITED)` from `limited`/`limitedBy`                                                                                     | 429                          | `RATE_LIMITED`                                                           | No                                                                                                                 |
| `Error('FORBIDDEN' \| 'BANNED' \| 'ADMIN_GAMEPLAY' \| 'ADMIN_VIEW')`                                                                 | 403                          | Fixed text per code                                                      | No                                                                                                                 |
| `Error('AUTH')`                                                                                                                      | 401                          | Fixed session-expired text                                               | No                                                                                                                 |
| Message starts `D1_` or contains `SQLITE`                                                                                            | 503                          | Fixed "service unavailable" text                                         | `console.error` `database_error`: path, name, message                                                              |
| `SyntaxError` (malformed JSON body from `JSON.parse` or `Request.json()`)                                                            | 400                          | `INVALID_JSON`                                                           | `console.warn` `invalid_json`: path and name only (the message quotes the input)                                   |
| `UserError` (including `requireThat`), recognised by `name === 'UserError'` so one rebuilt by a Durable Object RPC call still counts | Its `status` (4xx), else 400 | The error message                                                        | No                                                                                                                 |
| Anything else: a plain `Error`, `TypeError`, `RangeError`, `DOMException`… or a non-`Error` value                                    | 500                          | `SERVER_ERROR` (`Server error. Try again.`), with `code: 'SERVER_ERROR'` | `console.error` `server_error`: requestId, path, name, message, stack (non-`Error` values: path and `typeof` only) |

Every error body carries a `requestId` (a fresh UUID), and each log entry
carries the same one, so a player's report finds its log line.

A step of a live table that has no reply to send (a push to its sockets, the
save after a reply, a turn of the AI Storyteller, the end of house visits, a
Village Square message passed on) calls `logTableFault` where it catches the
error, then carries on as it would. The entry has the shape of a request
fault's, so both are found by the same search: `server_error` (or
`database_error` for a `D1_ERROR`) with `requestId`, `path` (the step, such as
`GameTable.save`), `table` (the table's code), `name` and `stack`. The engine
and the views build messages from game data, so the entry and its stack leave
the message out; only a `D1_ERROR` keeps its own. Unlike `errorResponse` it
logs a `UserError` too, because no player is told of it. The AI Storyteller's
code stays pure: `directorTurn` hands back what it caught as `faults`, and the
table object logs them.

Socket acks (`lib/game/table-object/sockets.ts`) and stored action receipts
(`lib/game/table-object/actions.ts`) build their `error`/`status` through
`errorResponse`, so they follow the same classes. Log entries carry the URL
path only, never headers, query strings, tokens or request bodies. Staging and
production enable Workers Logs in `wrangler.jsonc` (`observability`), with
invocation logs off because they record full URLs.

**Constraints:** deliberate errors return their message to the client, so
never put hidden information in a `UserError`. Throw `UserError` (or call
`requireThat`) only for refusals a player or admin can act on; internal
invariants, configuration faults and platform failures (for example Durable
Object resets) stay plain `Error`s and answer 500. A `UserError` thrown in the
`GameTable` object keeps its meaning in the Worker that called it: RPC keeps
an error's `name` and own properties (enhanced error serialization, on from
the compatibility date in `wrangler.jsonc`), though not its class.

## Account sessions

**Use for** signed-in account features (profile, friends, wallet, admin).
Canonical implementation: [lib/accounts/service.ts](../lib/accounts/service.ts).

- `accountAuth(r, real?)` returns the signed-in account or `null`. Throws
  `BANNED`. While an admin browses as another user it returns the
  viewed account and allows only `GET`/`HEAD`; pass `real = true` in admin
  endpoints that act as the admin.
- `requirePlayerRequest(r)` stops admin accounts from playing.

Provider setup: [account-setup.md](account-setup.md). Admin access:
[admin-runbook.md](admin-runbook.md).

## Rate limiting

`limited(r, kind, limit)` in [lib/http/rate-limit.ts](../lib/http/rate-limit.ts) counts
requests per client IP (`cf-connecting-ip`), `kind` and minute in D1
`rate_limits`, and throws `RATE_LIMITED` once the count passes `limit`;
`errorResponse` turns that into 429. `limitedBy(id, kind, limit)` does the same
keyed by a caller-chosen id (a credential hash or account id) instead of the
IP. Both call `countAttempt` in
[lib/http/rate-count.ts](../lib/http/rate-count.ts) (database passed in, unit
tested in `tests/rate-limit.test.ts`); the key is
`sha256(id:kind:minute)`. Each call costs one D1 write. AGENTS.md requires a
limit on every new write endpoint. Reference consumer:
[app/api/session/route.ts](../app/api/session/route.ts) (`'entry'`, 30/min).
Sign-in redirects share `'oauth'` (30/min per IP): `GET
/api/accounts/authorize` and both provider callbacks count before they read
or write `oauth_flows` ([lib/accounts/callback-safety.ts](../lib/accounts/callback-safety.ts),
which also caps Apple's form post at 16 KB and decides which callback failures
keep their text in the `?error=` redirect).

Per-identity limits:

- Table actions: `limitTableAction(actor, code)` in
  [lib/game/store.ts](../lib/game/store.ts), 600 a minute per player
  credential. `POST /api/game`, `POST /api/rite` and socket action frames
  share this one bucket; each transport counts its own actions once (the
  socket path calls the Durable Object directly, not the HTTP route).
  The table's Durable Object counts it in memory
  ([table-object/rate.ts](../lib/game/table-object/rate.ts)), not in D1, since
  a seat credential belongs to one table. Counts lost on eviction are
  acceptable: the limit guards against floods. Marking messages as read
  (`readMessages`) has a second, smaller budget there of 120 a minute
  (`READ_MARK_LIMIT`), so a page that repeats it leaves the rest for play. A
  mark the table already holds writes nothing and sends nobody a view.
- Account writes: `POST /api/accounts`, 60 a minute per account
  (`'account-write'`).
- Puzzle Room: `POST /api/puzzles/attempts` with `play`, 240 a minute per
  account or guest (`'puzzle-play'`); its other actions count per client IP
  (`'puzzle-open'`, 40). `POST /api/puzzles/saves`, 60 a minute per account
  (`'puzzle-saves'`).

## Database access

`database()` in [db/index.ts](../db/index.ts) returns the `DB` D1 binding.
Queries are hand-written SQL through `prepare().bind()`. The Drizzle schema
([db/schema.ts](../db/schema.ts)) defines tables and generates migrations
(`npm run db:generate`); migrations are additive ([deploy.md](deploy.md)).
Live game state is not read from D1 directly; use `table(code)` from
[lib/game/table-client.ts](../lib/game/table-client.ts)
([realtime.md](realtime.md)).

Rows that lapse carry an `expires` time in milliseconds, and every read
checks it, so a lapsed row is already dead before anything deletes it.
`pruneExpired(db, now)` in [lib/runtime/expiry.ts](../lib/runtime/expiry.ts)
deletes them hourly from the Worker's `scheduled()` handler: account
sessions, OAuth flows, native sign-in codes, rate-limit windows, closed-table
records, admin confirmations, table credentials, and puzzle attempts and
visits, plus the admin views and admin table grants left without their
session, credential or table. A new table with an `expires` column joins
`EXPIRING_TABLES` there and gets an index on that column. Live tables carry no
such time: each one's object decides when it was left long enough
([realtime.md](realtime.md#a-table-that-everyone-has-left)).

## Runtime environment and remote switches

- `runtimeEnvironment()` / `currentEnvironment()` in
  [lib/runtime/](../lib/runtime/config.ts) return `local`, `staging` or
  `production`.
- `stagingToolsAllowed()` / `stagingToolsEnabled()` gate `/staging`
  and `/api/staging`. They require `ENVIRONMENT` to be exactly `staging` or
  `local`; a missing or unknown value fails closed even though
  `runtimeEnvironment()` reports it as `local`. The explicit local signal
  comes from the top-level `vars` in `wrangler.jsonc` (`npm run dev`, local
  builds) and the `bindings` in `scripts/local-api-test-server.mjs`
  (integration suites).
- `environmentHeaders()` is the per-environment response header
  set that `worker.ts` applies; add response-wide headers there, not in
  routes. A route's own value for a header wins.
- Remote switches: `SWITCHES` and helpers such as `enabled`,
  `riteEnabled`, `scriptEnabled` in [lib/flags/catalog.ts](../lib/flags/catalog.ts);
  a switch is on with no stored row unless its catalog entry sets
  `initial: 'off'`, and `state()` is the one place that reads it;
  `readFlags()` in [lib/flags/flags.ts](../lib/flags/flags.ts) caches rows for
  30 seconds per environment and answers with the defaults when they were
  never read; `knownFlags()` answers null then, for a caller that must not
  act on a default; `puzzleGameOn`, `puzzleGamesOn` (the Night Rite's) and
  `roomGamesOn` (all the Puzzle Room shows) say which puzzle games
  are on, on the server and in the client, and ignore the Night Rite's own
  switch, which the Puzzle Room does not depend on; game effects in
  [lib/flags/game.ts](../lib/flags/game.ts). Clients read
  `publicFlags` from `app/api/flags/route.ts`. Operating them:
  [admin-runbook.md](admin-runbook.md#remote-switches).

## Verification

| Test                                                                | Covers                                                             |
| ------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `tests/flags.test.ts`, `tests/switches-integration.ts`              | Switch catalog and admin flow                                      |
| `tests/accounts.test.ts`, `tests/accounts-integration.ts`           | Account sessions                                                   |
| `tests/runtime-config.test.ts`                                      | Environment selection, the staging tools gate and response headers |
| `tests/admin-integration.ts`, `tests/concurrency-integration.ts`    | Authorization and credential guards (HTTP, CI)                     |
| `tests/http-response.test.ts`                                       | `errorResponse` classes, status, text and log entries              |
| `tests/rate-limit.test.ts`                                          | Rate-limit counting, keys, per-credential isolation, 429           |
| `tests/rate-limits-integration.ts`, `tests/accounts-integration.ts` | 429 for HTTP table-action and account-write bursts (CI)            |
