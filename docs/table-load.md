# Staging table load test

A runner loads staging tables; it never targets production or deploys.
Use a dedicated **player-account** session on staging and provide it as
`FEAR_LOAD_ACCOUNT_TOKEN` in the process environment. Admin accounts cannot
create game tables. The `Staging table load test` workflow reads the
same named secret from the GitHub staging environment. An account session lasts
30 days and is never extended, so the secret has to be replaced each month: sign
the account in on staging again and store the new session. No credential belongs
in command arguments, source control, reports or logs.

## The workflow

`.github/workflows/load-table.yml` runs every Tuesday at 09:23 UTC with a small
load (2 tables, 18 players, 2 cycles) and can be started by hand with any load
(5 tables, 18 players and 3 cycles unless changed). Both apply the pass rule
[below](#the-runner). GitHub emails a failed scheduled run to whoever last
changed the schedule, and switches the schedule off after 60 days without
activity in the repository.

- **Where the numbers are.** The run's summary shows the round trip and fan-out
  percentiles, errors, reconnects and the build, beside those of the previous
  scheduled run while its result is still stored (`scripts/load-summary.mjs`).
  The JSON result is the `staging-table-load` artifact for 14 days.
- **No account.** Without the secret a scheduled run skips the load and leaves a
  notice. With an expired session it fails, and the summary says to replace it.

## The runner

```sh
node --experimental-strip-types scripts/load-table.mjs --url https://staging.fearville.app --tables 5 --players 18
```

Optional `--cycles` (default 3), `--bursts` (default 5) and `--output` control
duration and the JSON result path. Table creation is paced to respect the
30-per-minute entry and five-per-minute creation limits. All tables then play
concurrently, with nineteen authenticated sockets each. Bots claim seats,
deal roles, skip night character tasks, move every available vigil pattern,
send chat bursts, nominate and vote through day/night cycles. The host sends
announcements to all nineteen viewers for fan-out samples. Games are casual;
the runner returns and deletes its own tables after measurement.

Output is one summary table with p50/p95/p99 action RTT and push fan-out,
errors and reconnects. JSON retains individual timings, action categories,
build identity and sanitized failure categories. It excludes roles, private
messages, night choices, puzzle data and credentials. Action RTT is send to
ack. Fan-out is durable commit to the last viewer receiving that version or
a later coalesced version; a three-ping minimum-RTT clock estimate aligns
server and runner clocks. Clock estimates have roughly half a ping RTT of
uncertainty. Setup and cleanup actions are excluded from latency percentiles.

The runner exits unsuccessfully for rejected actions, incomplete scenarios,
cleanup errors or staging p95 RTT >=150 ms. Loopback runs report latency
without applying the staging threshold. Reconnects count only the measured
scenario; intentionally closing sockets during cleanup is excluded.
A run needs the server build that reports fan-out
metadata. For a manual acceptance run, record the staging run URL, source build,
runner location, RTT percentiles, error/reconnect counts and JSON artifact in
the load test's Linear issue. The five-table/19-seat acceptance result needs a US runner; local CI
validates the scenario but does not assert staging latency.

The CI integration smoke uses a loopback URL and the existing local account
fixture; it runs one table through two cycles, all four Rite patterns, and
cleanup. It cannot mutate staging or production.

The public API accepts seats up to the table's script cap (`maxPlayers()`:
Horrors of Fearville 10, Plus 20, Divine Celestials 18). The runner
switches tables above 10 players to Horrors of Fearville Plus before seating
them. `--players` accepts up to 20, Plus's cap: the Succubus, Plus's fourth
Haunt, lets 19- and 20-player Plus tables be dealt.
