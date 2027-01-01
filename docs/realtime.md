# Live table backend

`GAME_TABLE` binds a SQLite-backed `GameTable` Durable Object in local,
staging and production environments. Its ID is `idFromName(code)`; the first
request initializes it near the Storyteller without a location hint. The
`gametable-v1` Wrangler migration creates the class. No D1 schema change is
needed beyond the existing split storage migration.

The object retains an assembled Game in memory and serializes whole
operations across awaits. Actions persist only changed SQLite parts before
replying. Each part is limited to 1 MB; rewind snapshots use Unicode-safe
chunks of at most 300 KB. HTTP routes authenticate D1 member credentials and
forward commands to the object. The object revalidates membership and account
restrictions once per operation against its seat cache: one D1 query
loads every credential, admin grant and seated account's role, ban and mute,
on connect, `hello`, an unknown credential, or after 30 seconds. Any D1 change
outside the object (ban, mute, seat removal, sign-out, account deletion, admin
revision, staging fixture) calls `notify(code)`, which drops the cache,
re-reads the D1 revision, reads the seats again and closes every socket whose
credential or seat is gone (code 1008) before it resolves, then pushes. A
mute keeps the socket and refuses chat from the reloaded seats. One check
(`refusal` in `lib/game/table-object/seats.ts`) decides an action, a connect
and a push alike: the credential's row, the observer grant matching the
actor, a linked seat whose account still exists, bans and admin accounts. An
admin's observer or sandbox credential holds only while the granting account
is still an unbanned admin (`grantor` in `SEATS_SQL`). Socket actions
make no D1 reads of members, accounts or the revision; HTTP reads and
actions, connects and `hello` reload the seats and check the revision as
before. The projection's version and credential
guards catch a change that arrives without `notify`. Stale versions only
reject dependent edits;
ordinary simultaneous player commands need no conflict retries.

Every accepted socket gets a `session` id of its own, kept in its
attachment and sent in the server's `hello` frame. An Online Play house
visit belongs to one such connection ([online-play.md](online-play.md)):
the object passes the id, the account's mute and the table's blocks to
Online Play commands itself (a client-sent `comms` field is dropped), and
ends visits and knocks whose connection is gone when a socket closes and
before each action and alarm. The seat's place in the house is then held
for 30 seconds; the table's alarm wakes at that time to release it. A new
socket of the seat returns to it with the `returnToHouse` command; a poll
never does.

Online Play text is a second kind of client frame on the same socket,
`text`, answered with `textAck` and passed on to other sockets as `text`
([online-play.md](online-play.md#village-square-text)). It is not an
action: the object handles it on a queue of its own, outside the commit
path, so it moves no version, writes no part, makes no projection and never
delays a command. It counts on a per-credential limit of its own
(`TEXT_SEND_LIMIT`) and authenticates the seat against the seat cache.
Village Square messages are rows in D1 `square_messages`, written before anyone is told; a failed write
answers the sender alone. A message to a house is passed on to the sockets
whose own connection is inside the house at that moment and is written
nowhere: not to D1, the object's storage, a log or a push
([online-play.md](online-play.md#house-text)). The object's memory holds
only the ids and times of what each current visit sent, and its storage
holds one random key per table (table `proof_key`, apart from the game's
parts) that signs each delivered copy. The client's connection (`say` in
`lib/game/socket-client.ts`) never replays a text and never reconnects
because of one: a lost answer is a refusal, and the sender's retry carries
the same id.

`voice` is the third kind of client frame ([voice.md](voice.md)): a connection
asks for a place in its conversation's voice, or gives it up. Unlike text it
changes the table: the place is part of the game's state, so it goes through the
commit path and every view that shows it leaves before the answer does. The
answer holds the pass and goes to the asking connection alone. It counts on a
limit of its own (`VOICE_LIMIT`). No sound passes over this socket.

D1 retains a compatibility projection for admin/account transactions, lobby
indexes, recaps and existing social queries. Its core JSON is written only
when changed, and only changed parts are copied. A durable projection intent
and unique write ID recover interrupted commits. Administrative revisions
invalidate the object's cache and reload redacted snapshots, so deletion,
moderation and host transfer remain effective. Results, MVP and ranked locks
remain idempotent D1 operations after object persistence. Replacing these remaining compatibility consumers can retire the projection in a later migration.

An ordinary socket action replies (ack and push) once the
object's own storage commit is done; the projection and result sync follow in
the object's queue. The pending projection lists the history entries whose
rewind snapshot D1 does not hold yet (`projection.snapshots`); the flush
reads their text back from the object's storage, so an object evicted and
reloaded before the flush still writes them to `session_snapshots`. HTTP actions, alarms and `notify` commits still write D1
before replying. Commits made before it runs join the pending projection (same write ID,
original base revision, newest state), so D1 is written once and in order.
Only commits that wait for D1 add their actor's credential guard; a
background commit is already applied and pushed, and revocations reach the
object through `notify`, so one revoked seat cannot void the other commits
that joined the projection. Socket commits D1 can still refuse, or whose
results other pages read at once, also wait: ranked seat changes,
seat removal, and anything that enters or leaves the ended phase, MVP votes and
return to lobby (`waitReason` in `table-object/persistence.ts`). They flush
what is pending first, so a refusal discards only their own change. A failed
background write keeps its durable intent for the 2-second alarm; an admin
revision found by it is imported and pushed to every seat. The refused commits
were already pushed, so the table then moves to a version above them (and
writes that version to D1) rather than back to D1's, drops their receipts and
sends full views, so every client takes the reload. HTTP requests,
connects, `hello` and `notify` flush pending intents before they read. Pushes
compare against the object's version, since D1 can lag behind it. A woken
object restores from its own storage only; the D1 copy it diffs
against, so only changed parts are written, is read when the next projection
runs.

Explicit lobby deletion clears the object immediately. Every other table is
deleted once everyone has left it ([below](#a-table-that-everyone-has-left)).
Finished account records survive table deletion.

### A table that everyone has left

A table is open while the page of a player or the Storyteller has it open: by a
socket, a hibernated one included, or by asking `GET /api/game` (or the Rite's
route) or acting over HTTP while it has none. An admin who watches does not
count, the home page asking for its seat (`GET /api/session`) does not, and
nothing the table does by itself does: a timer, a Night Rite turn, a turn of the
AI Storyteller. The time runs from the moment the last page closed its
connection, or from the last request of a page without one.

| The table                                      | Is deleted after         |
| ---------------------------------------------- | ------------------------ |
| A lobby, or a finished game                    | 30 minutes (`LEFT_IDLE`) |
| A game in progress, whoever or whatever runs it | 3 hours (`LEFT_GAME`)   |

Opening the table stops the countdown, and the next one starts from the
beginning. Timers go on meanwhile, so an AI Storyteller's game can end with
nobody there: it then has 30 minutes from its end, within its 3 hours
(`goneAt`).

`lib/game/table-object/presence.ts` keeps one row in the object's storage, apart
from the game's parts (table `presence`): the last moment somebody was known to
be there, and whether a page was connected then. It is written when the first
page connects, when the last one goes, and at most once in 45 seconds
(`ASKED_LATELY`) for pages that ask over HTTP, however many they are; between
writes the exact time is in memory. An object that left memory therefore counts
from at most 45 seconds before the last request, and to the second after a
closed connection. Reading the table still changes no version and no part.

- **The alarm** is also set for the end of the countdown. While a page is
  connected the object looks again every 5 minutes (`LOOK_AGAIN`): a restart
  (a deploy, say) can end connections without a close event, and the time they
  ended is then unknown. The countdown starts when the table notices, so it is
  never early, and at most 5 minutes late when none of the pages comes back.
- **Deleting** (`left.ts`) first writes what the table still owes D1: the
  projection, pending results, a finished game's record if it somehow has none
  and a recap that only the table holds. While D1 refuses, the table stays.
  One D1 batch then records the closure and deletes the session with its seats,
  credentials, parts, snapshots, invitations and rated-game locks, and the
  object ends its voice rooms, closes what is connected (an admin's page) and
  deletes its storage.
- **The closure** (`lib/game/closures.ts`) lets every old credential, the
  Storyteller's included, and the table's code be told why it is gone:
  `GET /api/game` and `GET /api/session` answer 401 with
  `reason: 'everyoneLeft'`, and the preview of an invite link answers 404 with
  the same sentence. It lasts as long as the last credential would have.
- **The hourly cleanup** (`lookAtTables` in `lib/runtime/expiry.ts`) asks up to
  100 tables of D1, chosen at random, to look for themselves (`lookIfLeft`). It
  finds tables whose object holds no mark yet, or whose alarm was lost. A table
  without a mark is never deleted at once: nobody can say when it was left, so
  its countdown starts then.
- **After 30 days without a change** the alarm reads the seats of the connected
  pages again and closes those whose credential has lapsed (`retainAt`), so a
  forgotten page cannot keep a table for good.

`isHere(table, seat)` in `presence.ts` says whether a seat has the table open
now on any device. An admin's AI games have no visitors and are not deleted this
way: a run's object holds no table and D1 no session for it.

`npm run check` covers storage size, Unicode snapshot recovery and operation
serialization. CI's HTTP suites use Miniflare with a SQLite Durable Object
binding and exercise all existing game flows, 18-player load bursts,
simultaneous votes and 19 accepted Rite/chat commands.

Night-choice expiry, optional Rite deadlines and the phase timers of a table
the server runs use one alarm scheduled to the earliest pending deadline. A
phase with a human Storyteller waits at 0:00 for them, so its deadline sets no
alarm. GET does not tick or save the game.
Alarm processing catches up expired phases and turns, commits and schedules
the next deadline; a persisted clock watermark prevents repeatedly waking
for a view-only expiry. Failed D1 synchronization also schedules a retry.
The watermark moves only with a write that reached the object's storage
(`lib/game/table-object/timer.ts`): an alarm whose commit failed leaves it
where it was, so the next alarm handles the same deadline again.

An automatic table ([ai-storyteller.md](ai-storyteller.md#automatic-play))
gets its server turns in the same queue: after each committed action and
on the alarm, one commit per step, with the server's own state written in
the table object's metadata by the same transaction. The alarm is also set
for the next turn that is due on the clock, so the game moves on with every
device closed. A reload from D1 drops what the server decided on the
revisions that were thrown away.

An object named `ai:<run id>` holds no table. It plays an admin's AI games on
its own alarm and storage tables ([ai-games.md](ai-games.md#runs)): `alarm()`
in `lib/game/table-object/host.ts` hands it over before any table work.

Night Rite remains open through the night with manual turns by default.
Storytellers can enable timed mode in setup: the puzzle
window defaults to 90 seconds after the character-task window, board/lab turns
last five seconds and laboratory ballots expire after fifteen seconds.
Sandbox tables remain untimed. Countdown displays use server deadlines and
the measured server clock offset.

The idle HTTP suite verifies advancement with no polling or sockets. Fake
clock tests cover exact deadline boundaries and catch-up. Cloudflare alarm
delivery is at least once; the 250 ms accuracy target needs measurement in
staging and on phones and is not a guaranteed platform delivery SLA.

`GET /api/table/socket?code=…` authenticates the existing seat cookie or bearer
header, checks the origin and code, and upgrades to the table object. It uses
`acceptWebSocket` and serialized viewer attachments, which survive hibernation.
The hello frame contains the source build ID and API version. Every committed
change queues a per-viewer push; hashes exclude version/clock metadata and
suppress unchanged content. Membership, ban and admin restrictions are checked
again before sending. Blocking filters chat before paging and hashing. Both use the object's seat cache (members, accounts and blocks), so an
action reply and its push read no D1 rows; blocking or unblocking someone at
the same table calls `notify`, and a credential missing from a cache older
than the push is re-checked against D1 once before its socket closes. A
cache load that was running when `notify` dropped the cache serves only its
own caller and is not kept. Attaching an account to a seat notifies the table
too. The acting socket always gets the push for its own commit, even when its
view did not change, since it waits for that version.

Clients that connect with `deltas=1` (the web client does) receive
`{type: 'delta', version, base, serverNow, ops, cause?, committedAt?}` instead
of a whole view when that is smaller: `ops` turn the view the socket last
received (`base`) into its new filtered view (`lib/game/view-delta.ts`). The
change is computed per viewer after filtering, so hidden-information rules are
unchanged. Full views still arrive on connect, `hello`, after hibernation and
for clients without the flag. A client whose version is not `base`, or that
cannot apply the change, sends `hello` for a full view. Applying a change keeps
the identity of unchanged parts of the view, so memoized components skip
re-rendering. One vote at an 18-player table pushes about 1% of the bytes of
full views.

Web table state uses `useTableSocket`. Action responses and push frames follow
the same version ordering; fallback polls run at 30 seconds when the socket is
down, with bounded reconnect backoff and a foreground refresh. An action goes
over the socket only while the socket is open (`TableConnection.isOpen()`:
the handshake finished and it has not closed). At any other moment
(connecting, reconnecting, a network that blocks WebSockets) it is posted to
`POST /api/game` or `POST /api/rite` at once, and so is every `keepalive`
request, which is sent as the page goes away (`sendTableAction` in
`lib/game/table-transport.ts`). An action already sent on a socket that then
dropped still waits to be resent on the next one. HTTP actions also serve
older clients. Live clients send
`{type: 'action', id, command}` and receive `{type: 'ack', id, ok, error?}`.
A command with `viewByPush: true` (the web client sends it on every
socket action) gets an ack with only `ok`, `error`, `status`, `summary`,
`version`, `serverNow` and `committedAt`, and takes the new view from the
push, so the actor receives it once. The table screen keeps the action
pending until a view at the ack's version arrives, and fetches it over HTTP if
the push is 1.5 seconds late. Commands without the flag (older pages and
shells, HTTP, Rite actions) keep the full reply in `data`.
The latest 100 receipts per seat persist atomically with the game commit;
HTTP `requestId` shares the same receipts, so losing an ack never applies a
retried command twice. Rejections retain their original result too. A
receipt keeps at most 240 characters of the summary or error, and all
receipts together stay under 400 KB of the metadata row: past that the
oldest receipt of the seat holding the most goes
(`lib/game/table-object/receipts.ts`). A `preview` command writes no receipt
and reads none, so the real command can follow under the same `requestId`; it
pushes nothing, so its ack always carries the reply in `data`.
Night Rite predicts only the acting player's slides, pours, grid marks and
altar picks. A rejected ack clears the prediction, reveals the latest server
view and shows the refusal ([night-rite.md](night-rite.md)).
On the table screen the tapped control shows a pressed look and
"Sending…" with a spinner until its ack, for one-tap controls and the dialog's
Apply button alike. Pending state is per control key
(`app/table/page/pending.ts`): unrelated controls stay usable, while
Storyteller phase, timer and night-task controls share one key (the first to
land would invalidate the others' phase token), as do Claim/Leave Seat. Seat
corrections (edit, status, character assignment) pend per seat. The socket
still sends one action at a time. A player's own vote and nomination show as
cast immediately and their dialog closes; a rejection rolls the prediction
back, flashes Town Square red, plays the error cue and shows the server's
error. Other rejected actions clear their pending state and show the error as
before; a 409 still refreshes the view.
Escape moves hand off immediately; optional timed turns still expire by alarm.
Night Rite consumes the same pushed game view.
Sandbox shows request round-trip time and the arrival time of the matching
push after send, using a request ID without including credentials in URLs.
Friends, invites and presence polling is unchanged.

Reconnect starts after socket close/error. The page coming back also wakes
the connection (`wakeOnReturn` in `lib/game/table-transport.ts`): becoming
visible, the network returning and a native resume, each heard once through
`onLifecycle`, and a page restored from the back-forward cache. Window focus
wakes only a connection that is not open, so switching back to a window
with a live table sends nothing and reconnects nothing. Retry delays grow
from 250 ms to at most 5 s
with jitter. Resume and Retry replace a socket that is not open at once. An
open socket is first sent `{type:'ping', id}`: a `pong` within two seconds
keeps it (replacing a live socket would end an Online Play house visit on
every window switch), silence replaces it, since a backgrounded phone can
report OPEN for a dead socket. Either way the view is fetched once. A tab
that was inside a house asks for its place back on the new socket
(`components/online/house-return.ts`).
The client sends `hello` with `lastVersion`, receives a full authorized view
and fresh `serverNow`, then resends pending actions in order using their
original ids. Rejected stale actions remain visible in the initiating form
(a player's own vote or nomination, whose dialog has closed, is rolled back
with the error instead).
One second without a caught-up socket shows Reconnecting; fifteen seconds
shows Offline and Retry. Server controls and Rite moves stay disabled during
recovery. Reconnection reuses the existing HttpOnly seat cookie.

Socket frames and the current web client defer archived chat/decision
transcripts; opening a player's recap fetches that game's full detail through
the authenticated table recap endpoint. This prevents past heavy-chat games
from enlarging every routine push. Older native HTTP clients retain their full
recap response; the compact mode and deferred-detail fields are additive.

CI opens nineteen actual Miniflare sockets, checks each payload against its
authorized `view()`, verifies private information and notes stay private, tests
hash suppression for unrelated viewers, and closes a revoked seat's socket.
Fake transports test disconnection, 30-second fallback, backoff, recovery and
stale-frame rejection; `tests/table-transport.test.ts` covers where an
action goes and what wakes the connection. Physical phone latency and background-app checks remain
part of the separate playtest tickets.
