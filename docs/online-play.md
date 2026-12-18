# Online Play

## Scope and ownership

Online Play lets a table that meets remotely talk inside Fearville. It is a
choice the Storyteller makes when creating a table; every other table plays
in person and is untouched by anything on this page. A human Storyteller runs
the game either way: Online Play adds conversations, not automation.

Two kinds of conversation exist. The **Village Square** is public to the
whole table. **Houses** are small private conversations that exist only
during Discovery. A seat is in exactly one conversation at a time.

The server decides who may do what. Clients show what the view tells them and
never state their own access.

## Implementation map

| Path                                              | Responsibility                                                                                                              |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `lib/game/online.ts` → `online/access.ts`         | `channelAccess` and `requireAccess`: join, receive, send, history and control for one seat in one channel                   |
| `lib/game/online/settle.ts`                       | `settleOnline` (what holds after every change), `endSessions`, the Discovery warning and its alarm time                     |
| `lib/game/online/commands.ts`                     | Commands that change who is where; run inside `execute()` without a rewind snapshot or a decision entry                     |
| `lib/game/online/view.ts`                         | `onlineView`: the `online` field of a seat's view                                                                           |
| `lib/game/types/state.ts`                         | `Game.online` (`OnlineState`), `House`, `HouseVisit`, `newOnline()`; `SessionRecap.square`                                  |
| `lib/game/table-object/comms.ts`                  | The table object's part: connection ids, the mute and blocks behind a request, ending visits whose connection is gone       |
| `app/api/session/route.ts`                        | `create` with `online: true` turns Online Play on (never for the sandbox)                                                   |
| `lib/flags/` (`online` switch)                    | Off refuses new Online Play tables; kill turns it off at running tables                                                     |
| `app/page.tsx`                                    | The **Online Play** checkbox under **Host a game**                                                                          |
| `components/online/`, `app/styles/online.css`     | The Messages tab of an Online Play table (`online-messages.tsx`), the Village Square pane, the Discovery warning            |
| `lib/game/online/text.ts`                         | The text protocol: `text` and `textAck` frames, message ids and limits, how a reader merges pages and deliveries           |
| `lib/game/online/square-store.ts`                 | D1 `square_messages`: keep a message once, pages at the table and after play, the statements that remove an author's text  |
| `lib/game/table-object/square.ts`                 | The table object's part of text: authorize, keep, answer the sender, pass on; one page of what was said for a seat          |
| `app/api/table/square/route.ts`                   | `GET /api/table/square`: a seat's page of the current game's Village Square                                                 |
| `app/api/social/recap/square/route.ts`            | `GET /api/social/recap/square`: an account's page of a finished game's Village Square                                       |
| `lib/game/socket-client.ts`, `hooks/use-table-socket.ts` | `say` and the `text` listener on the table connection (`TextTransport`)                                             |
| `components/online/square-chat.tsx`, `text-feed.tsx` | The conversation in the Village Square pane: the feed, catch-up, the composer or the status line                        |
| `components/online/square-transcript.tsx`         | The Village Square of a finished game, read-only, under its recap in game history                                           |
| `tests/online-access.test.ts`                     | The phase matrix for every script and identity, transitions, undo, the warning, lost connections                            |
| `tests/online-harness.mjs`, `online-integration.mjs` | A local Worker with table sockets: the creation setting, views, connection ids, the alarm-driven warning                 |
| `tests/square-text.test.ts`                       | Frames, merging, who may speak, one copy per id, paging, blocks, reading after play, lifetime, account deletion            |
| `tests/square-integration.mjs`                    | Village Square text at a local Worker: delivery, retries, forged requests, catch-up, two games at one code, deletion       |

## Behavior and invariants

### The setting

- `Game.online` is absent on a table in person. Tables saved before the
  setting existed load without it, so they stay in person.
- It is set once, at creation, and stays for every game at that table.
  `returnToLobby` keeps it and gives the next game a new `transcript` id with
  no houses, visits or restrictions carried over. A finished game's recap
  keeps its own transcript id in `square`.
- Every script supports it, Plus versions included. The sandbox never has it.
- The `online` remote switch: **off** refuses creating a table with Online
  Play (the checkbox is hidden); **kill** removes `Game.online` from running
  tables in any phase, with a public log line and a message to the table.

### Who

A participant is the Storyteller or a player still at the table. Living and
dead players are equal, also a dead player whose vote is spent. Guests count
like accounts. A removed player, an unknown seat and an admin observer have
no access anywhere: there are no spectators.

### Where and when

| Phase                                             | Village Square                                   | Houses |
| ------------------------------------------------- | ------------------------------------------------ | ------ |
| Lobby, every day phase, game ended                | Open: join, receive, send, history               | None   |
| Discovery                                         | Open to seats that are not in a house            | Open   |
| Night                                             | Closed; what was said stays readable (`history`) | None   |

- Inside a house the Square is shut for that seat: no delivery, no posting
  and no history until it returns.
- A house visit belongs to **one connection**. The seat's other tabs and
  devices, and any request over HTTP, are not in the house. Receiving,
  sending and control need the visit's own connection.
- A house keeps nothing: `history` is always false there.
- Anyone may enter an unlocked house; a locked one admits its owner and the
  Storyteller. The door (`control`) belongs to the owner alone, never to a
  visiting Storyteller. In the Square, `control` is the Storyteller's.
- A muted account and a seat the Storyteller restricted keep reading and
  listening; only `send` is false.
- Direct messages with the Storyteller, announcements and the Medium's night
  channel are not Online Play channels and work as at any table.

### Requests

Every transport passes a request through `requireAccess(g, actor, request,
need, context)`. The request names its channel and the game's `transcript`;
a request from an earlier game at the same table fails, whatever the
connection. `context` (`CommsContext`) is stated by the table object, never
by the client: the connection id, whether the account is muted, and the
table's block pairs. A `comms` field sent by a client is dropped.

### Changes of state

`settleOnline` runs after every `execute()` and on every tick, so no path
has to remember to revoke access:

- Leaving Discovery, by a timer, the Storyteller, an undo or the game's end,
  closes every house and visit. Automatic and manual transitions give the
  same result.
- A seat that left the table visits nothing. A house lasts while a player
  is inside; the Storyteller alone does not keep one open.
- Rewind snapshots never hold `online`. An undo or rewind keeps the setting
  and sends everyone back to the Square; no house is restored.
- A paused timer changes nothing.

### Connections

The table object gives each accepted socket a `session` id, stored on the
socket and sent in the server's `hello` frame. When a socket closes, and
before each action and alarm, visits whose connection is no longer open are
ended (`endSessions`). Online Play commands skip the stale-version check:
who is where changes all the time and applies to the table as it is.

### The Discovery warning

A timed Discovery warns the table once when 30 seconds remain: the table's
alarm wakes at that time, `online.warned` records it, and every seat's view
carries `online.warning` (the Storyteller's and a player's inside a house
too). Adding time takes the warning
back, and the table is warned again at the next 30 seconds. An untimed or
paused Discovery never warns.

### Village Square text

Text is not game state. A message is never part of `Game`, a view, a recap,
a rewind snapshot, the log or a push, and no game command carries one. What
is said in the Village Square is kept in D1 `square_messages`, one row per
message under the game's `transcript` id: the author's seat, the author's
account when the seat has one, the words (at most 1,000 characters), the
time, and `seq`, the server's order. No name is kept: a reader names the
seat from the game or from the recap's players. A house keeps nothing, so
text for a `house:` channel has nowhere to go and is refused after the
access check (`keepsText`).

**Saying.** A connection sends `{ type: 'text', id, channel, transcript,
text }` on the table socket. The table object handles it outside the commit
path, on a queue of its own, so play never waits for a conversation and the
table's version does not move. For each frame it:

1. counts the request on the credential's action limit;
2. authenticates the seat as the table knows it now (a removed player and a
   revoked credential say nothing);
3. asks `requireAccess(g, actor, request, 'send', context)`;
4. keeps the row, with the authenticated seat as its author. Nothing the
   client sent names the author, and every field a frame adds is dropped;
5. answers the sender with `{ type: 'textAck', id, ok, message }`, or with
   `ok: false`, `error`, `status`, and `muted: true` when the reason is the
   account's mute;
6. passes `{ type: 'text', channel, transcript, message }` to every other
   open connection whose seat has `receive` at that moment and has not
   blocked the author. The sender's other tabs get it like anyone else.

A frame whose `id` is not a UUID closes the socket, like any invalid table
frame.

**One copy.** `id` is the sender's own id for the message and stays the same
on every retry. The same id from the same seat with the same words is the
message already kept: it is acknowledged again and passed on to nobody. The
same id from another seat or with other words fails. The connection never
sends a text again by itself and a text never starts a reconnect; a sender
whose answer was lost says it again with the same id, or finds the message
in the next page it loads.

**Order.** The queue keeps one message at a time and D1 numbers them, so
`seq` is the order for every reader, also for sends that arrive together.

**Reading back at the table.** `GET /api/table/square?transcript=&before=`
needs `history` and answers `{ items, before, send, muted }`: up to 50
messages older than the cursor, oldest first, the cursor of the next page
back (`null` at the start of the transcript), and whether this seat may
speak now. A seat's first page, its page after a reconnect and its page
after returning from a house are the same request without a cursor; the
reader merges pages and deliveries by `id` and sorts by `seq`
(`mergeText`, `refreshText`). The request names the current game's
transcript: a seat credential reads no earlier game. A seat in a house, a
removed player and an observer get nothing; at night the day's text stays
readable.

**Reading after play.** A finished game's recap holds its transcript id in
`square`. `GET /api/social/recap/square?id=<game>&before=` gives a signed-in
account the same pages under the permission of the recap itself: the game's
Storyteller account or an account that held a seat in it. Anyone else gets
404, and a guest has no reading after the table closes. A recap without
`square` (a game in person, or one saved before transcripts) answers an
empty page and stays readable. Two games at one code have two transcript
ids, so neither a page nor a delivery crosses from one to the other.

**Blocks.** A seat never gets text from a seat it blocked: not live, not in
a page at the table (the table's block pairs), not after play (the reader's
blocks against the accounts of the game's seats). Blocked authors are left
out before a page is cut, so pages stay full and cursors lose nothing.

**How long.** A transcript lasts as long as something can show it: the
table while its game runs, then the participant recap. Two D1 triggers
enforce it on every deletion path: deleting a table (`sessions`) removes
the text of transcripts no recap holds, and deleting a recorded game
(`games`) removes its transcript once the table is gone. Deleting an
account removes the text it wrote in every Village Square, by account and
by the seats it held, and leaves everyone else's
(`deleteAuthorStatements`, part of `lib/accounts/deletion.ts`).

**Failure.** A refused or failed text answers only its sender. When D1
cannot keep a message the sender gets a 503 `textAck` and may retry;
actions, votes and phase changes go on. The `online` kill switch removes
`Game.online`, after which sending and reading fail at `requireAccess`.

**On the screen.** The Village Square pane (`components/online/`) loads the
newest page when the tab is first opened and again after every reconnect,
listens for deliveries, and loads older pages on request. A draft stays in
the composer while its answer is outstanding or refused, and the next Send
of the same words reuses the id. Where the seat cannot speak (night, a
restricted seat, a muted account) the status line stands in the composer's
place. The view carries no mute, so the pane learns it from a page's
`muted` or a refused send.

## The view

`view().online` is `null` at a table in person, else:

| Field        | Meaning                                                              |
| ------------ | -------------------------------------------------------------------- |
| `transcript` | The Village Square transcript of the current game                    |
| `place`      | `square`, `house`, or `none` (night, or not a participant)           |
| `square`     | `{ send, history }` for this seat now                                |
| `visit`      | This seat's own visit (`id`, `house`, `session`) or `null`           |
| `restricted` | The Storyteller restricted this seat's chat for the game             |
| `warning`    | The Discovery warning is showing                                     |

## Extension and verification

- A new command that changes who is where is a handler in
  `lib/game/online/commands.ts`; it reads its connection from the
  `CommsContext` it is given.
- A new transport (text, history, voice tokens) asks `requireAccess` first
  and must keep working when it fails: votes, night actions and phase
  changes never wait for a conversation.
- Text for another channel uses the same frames, `TextTransport` and
  `SquareChat` (`channel`, `keeps` and its words are props). The channel is
  a parameter end to end; `keepsText` is the one place that says which
  channels are stored, and only the Village Square is.
- `npm run test:unit -- tests/online-access.test.ts` and
  `tests/square-text.test.ts`; the integration suites run with the others
  in CI. One suite alone: `npx vinext build`, then
  `node --experimental-strip-types tests/square-integration.mjs`.
