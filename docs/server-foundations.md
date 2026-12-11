# Server foundations

Shared server helpers that most API routes use. Reuse these instead of writing
new auth, response, rate-limit or configuration code. Feature behaviour is
documented elsewhere; see [REPO_MAP.md](../REPO_MAP.md).

## Table credentials and responses

**Use for** any route that acts for a seated player or the Storyteller.
Canonical implementation: [lib/game/store.ts](../lib/game/store.ts).

| Export | Contract |
|---|---|
| `authMember(r)` | Reads the `ct_session` cookie or `Authorization: Bearer` token, looks up its SHA-256 hash in D1 `members`, returns `{ actor, code }`. Admin table grants (FEAR-158) need the admin's own account session; observer grants are read-only |
| `auth(r)` | `authMember` plus: not an observer, and the player has not departed |
| `authenticatedRead(r)` | `authMember` plus the table's current `game` and `version` from `GameTable` |
| `checkOrigin(r)` | Rejects a cross-origin `Origin` header. Call first in write handlers |
| `json(data, status?)` | JSON with `Cache-Control: no-store, private` |
| `errorResponse(e)` | Maps thrown errors: `AUTH` → 401; `FORBIDDEN`, `BANNED`, `ADMIN_*` → 403; D1/SQLite errors → 503 (logged, generic text); anything else → 400 with the error message |

**Constraint:** because `errorResponse` returns other error messages to the
client, never put hidden information in a thrown error.

Reference consumer: [app/api/game/route.ts](../app/api/game/route.ts).

## Account sessions

**Use for** signed-in account features (profile, friends, wallet, admin).
Canonical implementation: [lib/accounts/service.ts](../lib/accounts/service.ts).

- `accountAuth(r, real?)` returns the signed-in account or `null`. Throws
  `BANNED`. While an admin browses as another user (FEAR-158) it returns the
  viewed account and allows only `GET`/`HEAD`; pass `real = true` in admin
  endpoints that act as the admin.
- `requirePlayerRequest(r)` stops admin accounts from playing.

Provider setup: [account-setup.md](account-setup.md). Admin access:
[admin-runbook.md](admin-runbook.md).

## Rate limiting

`limited(r, kind, limit)` in [lib/game/store.ts](../lib/game/store.ts) counts
requests per client IP (`cf-connecting-ip`), `kind` and minute in D1
`rate_limits`, and throws once the count passes `limit`. AGENTS.md requires it
on every new write endpoint. Reference consumer:
[app/api/session/route.ts](../app/api/session/route.ts) (`'entry'`, 30/min).

## Database access

`database()` in [db/index.ts](../db/index.ts) returns the `DB` D1 binding.
Queries are hand-written SQL through `prepare().bind()`. The Drizzle schema
([db/schema.ts](../db/schema.ts)) defines tables and generates migrations
(`npm run db:generate`); migrations are additive ([deploy.md](deploy.md)).
Live game state is not read from D1 directly; use `table(code)` from
[lib/game/table-client.ts](../lib/game/table-client.ts)
([realtime.md](realtime.md)).

## Runtime environment and remote switches

- `runtimeEnvironment()` / `currentEnvironment()` in
  [lib/runtime/](../lib/runtime/config.ts) return `local`, `staging` or
  `production`.
- `stagingToolsAllowed()` / `stagingToolsEnabled()` (FEAR-12) gate `/staging`
  and `/api/staging`. They require `ENVIRONMENT` to be exactly `staging` or
  `local`; a missing or unknown value fails closed even though
  `runtimeEnvironment()` reports it as `local`. The explicit local signal
  comes from the top-level `vars` in `wrangler.jsonc` (`npm run dev`, local
  builds) and the `bindings` in `scripts/local-api-test-server.mjs`
  (integration suites).
- `environmentHeaders()` (FEAR-13) is the per-environment response header
  set that `worker.ts` applies; add response-wide headers there, not in
  routes. A route's own value for a header wins.
- Remote switches (FEAR-122): `SWITCHES` and helpers such as `enabled`,
  `riteEnabled`, `scriptEnabled` in [lib/flags/catalog.ts](../lib/flags/catalog.ts);
  `readFlags()` in [lib/flags/flags.ts](../lib/flags/flags.ts) caches rows for
  30 seconds per environment; game effects in
  [lib/flags/game.ts](../lib/flags/game.ts). Clients read
  `publicFlags` from `app/api/flags/route.ts`. Operating them:
  [admin-runbook.md](admin-runbook.md#remote-switches-fear-122).

## Verification

| Test | Covers |
|---|---|
| `tests/flags.test.ts`, `tests/switches-integration.mjs` | Switch catalog and admin flow |
| `tests/accounts.test.ts`, `tests/accounts-integration.mjs` | Account sessions |
| `tests/runtime-config.test.ts` | Environment selection, the staging tools gate and response headers |
| `tests/admin-integration.mjs`, `tests/concurrency-integration.mjs` | Authorization and credential guards (HTTP, CI) |

No unit test targets `limited()` or `errorResponse()` directly (searched
`tests/` for both names).
