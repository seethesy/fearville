# Online Play

## Scope and ownership

Online Play lets a table that meets remotely talk inside Fearville. The
Storyteller chooses it when creating a table and switches between online and in
person in any phase; a table in person is untouched by anything on this page.
People may also talk aloud in the conversation they are in, where voice is on:
[voice.md](voice.md).
Players cannot switch, and a table the AI Storyteller runs keeps the choice its
maker made. A human Storyteller runs
the game either way: Online Play adds conversations, not automation.

Two kinds of conversation exist. The **Village Square** is public to the
whole table. **Houses** are small private conversations that exist only
during Discovery. A seat is in exactly one conversation at a time.

The server decides who may do what. Clients show what the view tells them and
never state their own access.

## Implementation map

| Path                                                                                         | Responsibility                                                                                                                                                                                        |
| -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lib/game/online.ts` → `online/access.ts`                                                    | `channelAccess` and `requireAccess`: join, receive, send, history and control for one seat in one channel                                                                                             |
| `lib/game/online/settle.ts`                                                                  | `settleOnline` (what holds after every change, a recall included), `endSessions` (a lost connection), the Discovery warning, the alarm times                                                          |
| `lib/game/online/commands.ts`                                                                | Commands that change who is where, and the Storyteller's controls (recall, closing a house, restricting chat); run inside `execute()` without a rewind snapshot or a decision entry                   |
| `lib/game/online/setting.ts`                                                                 | The switch between online and in person (`setOnline`), what a switch back finds (`Game.squareKept`)                                                                                                   |
| `lib/game/online/houses.ts`                                                                  | House rules as state: `place` (a move), `shutHouse` (one house ended), requests and cooldowns, `settleHouses` (one owner, held places, succession, closure)                                           |
| `lib/game/online/directory.ts`                                                               | `houseDirectory`: the `directory` of a seat's view during Discovery                                                                                                                                   |
| `lib/game/online/view.ts`                                                                    | `onlineView`: the `online` field of a seat's view                                                                                                                                                     |
| `lib/game/types/state.ts`                                                                    | `Game.online` (`OnlineState`), `House`, `HouseVisit`, `HouseReservation`, `newOnline()`; `SessionRecap.square`                                                                                        |
| `lib/game/table-object/comms.ts`                                                             | The table object's part: connection ids, the mute and blocks behind a request, ending visits whose connection is gone                                                                                 |
| `lib/game/house-return.ts`                                                                   | `returnStep`: when a tab asks for its held place back after a lost connection, and when it reports the place gone                                                                                     |
| `app/api/session/route.ts`                                                                   | `create` with `online: true` turns Online Play on (never for the sandbox)                                                                                                                             |
| `lib/flags/` (`online` switch)                                                               | Off refuses making a table online and switching one to online; kill turns it off at running tables                                                                                                    |
| `components/this-table.tsx`, `app/table/page/where-notice.tsx`                               | **In person** or **Online** in the Host a Table popup, the Storyteller's lobby and Controls; what a player's lobby says; the notice of a switch                                                       |
| `components/online/`, `app/styles/online.css`                                                | The Messages tab of an Online Play table (`online-messages.tsx`), the Village Square pane, the Discovery warning                                                                                      |
| `lib/game/online/text.ts`                                                                    | The text protocol: `text` and `textAck` frames, message ids and limits, how a reader merges pages and deliveries                                                                                      |
| `lib/game/online/claims.ts`, `listening.ts`, `components/online/claims.tsx`, `listening.tsx` | Deliberate claims in the Village Square of an AI Storyteller table, and the agreement to them being read ([public-claims.md](public-claims.md))                                                       |
| `lib/game/online/square-store.ts`                                                            | D1 `square_messages`: keep a message once, pages at the table and after play, the statements that remove an author's text                                                                             |
| `lib/game/table-object/square.ts`                                                            | The table object's part of text: authorize, keep, answer the sender, pass on; one page of what was said for a seat                                                                                    |
| `app/api/table/square/route.ts`                                                              | `GET /api/table/square`: a seat's page of the current game's Village Square                                                                                                                           |
| `app/api/social/recap/square/route.ts`                                                       | `GET /api/social/recap/square`: an account's page of a finished game's Village Square                                                                                                                 |
| `lib/game/socket-client.ts`, `hooks/use-table-socket.ts`                                     | `say` and the `text` listener on the table connection (`TextTransport`)                                                                                                                               |
| `lib/game/online/house-text.ts`                                                              | House text as decisions over who is where: the visit a message goes out on, who hears it, the ids a table remembers in memory                                                                         |
| `lib/game/online/proof.ts`                                                                   | The proof on each delivered copy of a house message, and `verifyDelivery`                                                                                                                             |
| `lib/game/table-object/house-text.ts`                                                        | The table object's part of house text: pass a message to the connections inside, prove each copy, keep nothing                                                                                        |
| `components/online/square-chat.tsx`, `text-feed.tsx`                                         | The conversation in the Village Square pane, for the Square or for the house the seat is in: the feed, catch-up, the composer or the status line                                                      |
| `components/online/square-transcript.tsx`                                                    | The Village Square of a finished game, read-only, under its recap in game history                                                                                                                     |
| `components/online/houses.tsx`, `house-requests.tsx`, `house-actions.ts`                     | The house directory in the Village Square pane, the requests to answer on every tab, and the hook that sends house commands                                                                           |
| `components/online/house-return.ts`                                                          | `useHouseReturn`: the tab that was inside returns by itself on its next connection                                                                                                                    |
| `lib/game/online/reports.ts`                                                                 | What a report from an Online Play table keeps: one Village Square message, one house message the table confirms, or a seat's conduct; one row per reporter and message                                |
| `lib/game/table-object/reports.ts`, `app/api/reports/route.ts`                               | `GameTable.report`: the seat's report at the table object; the route that authenticates the seat, limits the rate and passes it on                                                                    |
| `components/online/report.tsx`, `components/social/report-dialog.tsx`                        | **Report** on a message and **Report someone’s conduct**: the shared report dialog with the message, the reason, a note and what sending keeps                                                        |
| `components/online/table-controls.tsx`                                                       | The Storyteller's controls at the top of the Village Square pane: **Announce to the table**, **Call everyone to the Square** and **Open the houses again**, **Players’ chat** with Restrict and Lift  |
| `tests/online-access.test.ts`                                                                | The phase matrix for every script and identity, transitions, undo, the warning, lost connections                                                                                                      |
| `tests/table-place.test.ts`                                                                  | The switch in every phase, with players in houses, over an undo, a recap and the next game; who may use it                                                                                            |
| `tests/components/this-table.test.tsx`, `tests/browser/this-table.spec.ts`                   | The switch and what players see of it, by tap and by keyboard; the same between two devices                                                                                                           |
| `tests/online-harness.ts`, `online-integration.ts`                                           | A local Worker with table sockets: the creation setting, views, connection ids, the alarm-driven warning                                                                                              |
| `tests/square-text.test.ts`                                                                  | Frames, merging, who may speak, one copy per id, paging, blocks, reading after play, lifetime, account deletion                                                                                       |
| `tests/square-integration.ts`                                                                | Village Square text at a local Worker: delivery, retries, forged requests, catch-up, two games at one code, deletion                                                                                  |
| `tests/houses.test.ts`                                                                       | Houses as interleavings of commands: a table of 20, refused and simultaneous moves, requests, blocks, removal, succession, held places around their 30 seconds                                        |
| `tests/house-return.test.ts`                                                                 | A tab's decisions after a lost connection: asking once per new connection, a refresh, a place that was not kept                                                                                       |
| `tests/houses-integration.ts`                                                                | The same over real table sockets at a table of 20, with the alarm that expires a request and a held place                                                                                             |
| `tests/house-text.test.ts`                                                                   | House text as interleavings: what each tab holds, late packets, blocks, retries, an undo, the proof against tampering                                                                                 |
| `tests/house-text-integration.ts`                                                            | The same over real table sockets, with searches of every view, frame, D1 table, table storage file and log line                                                                                       |
| `tests/online-reports.test.ts`                                                               | Reports as decisions: what proves a house message, which Square message a seat may report, what a row keeps, a repeat, account deletion                                                               |
| `tests/online-reports-integration.ts`, `tests/online-table.ts`                               | Reports over real table sockets and the report route: one of three house messages kept, forged copies, a report racing an exit, the queue, deletion                                                   |
| `tests/online-controls.test.ts`                                                              | The Storyteller's controls as decisions: an announcement outside every channel, one house closed, the recall and what ends it, a restricted seat that moves and reconnects, forged and stale controls |
| `tests/controls-integration.ts`                                                              | The same at a table of 20 over real table sockets: simultaneous houses, visible entry, a lost connection, an announcement, closure, recall, a vote, Night, dawn and a recap with no house text        |
| `tests/browser/online-play.spec.ts`                                                          | The screens in a browser, a Storyteller on a PC and a player on a phone: the Village Square, a report cancelled, an announcement, the controls, a house talked in and closed                          |

## Behavior and invariants

### The setting

- `Game.online` is absent on a table in person, and a saved table without
  the field loads as one.
- It is chosen at creation (**In person** or **Online** in the Host a Table
  popup) and stays for every game at that table until the Storyteller switches
  it (`setOnline`, `lib/game/online/setting.ts`), in the lobby's **This table**
  panel or in Controls during a game. The Sandbox and a table the AI Storyteller
  runs refuse the command.
- A switch changes only the conversations. To in person, every house ends, what
  was said in one is gone, and the Village Square closes; roles, votes, night
  choices, timers and the Storyteller's messages stay as they are. To online,
  the Square opens, and houses during Discovery. A public log line and a short
  notice on every page (`app/table/page/where-notice.tsx`) say which it is. What
  depends on it follows with the next view: the Messages tab, the alarm at 0:00,
  puzzle sounds and the Storyteller's music.
- `Game.squareKept` holds the game's transcript id, its restricted seats and its
  voice mutes while the table is in person, so switching back in the same game
  opens the Square with everything said in it and both still in force, and the
  recap names it either way. It is in no view.
- A switch is not a decision: it takes no snapshot, enters no history, and undo or
  rewind leaves the table as the switch left it (`UNSAVED` in
  `lib/game/engine/phase.ts`).
  `returnToLobby` keeps it and gives the next game a new `transcript` id with
  no houses, visits or restrictions carried over. A finished game's recap
  keeps its own transcript id in `square`.
- Every script supports it, Plus versions included. The sandbox never has it.
- The `online` remote switch: **off** refuses creating a table with Online
  Play and switching one to online, and neither is offered; an online table goes
  on and can still be switched to in person. **Kill** also takes running tables
  to in person in any phase, with a public log line and a message to the table.
  The console tells every table that has Online Play, its lobby and its
  ended game included; a table it could not reach closes Online Play at its
  next action, alarm, text or read of the Square, each of which checks the
  switch first.

### Who

A participant is the Storyteller or a player still at the table. Living and
dead players are equal, also a dead player whose vote is spent. Guests count
like accounts. A removed player, an unknown seat and an admin observer have
no access anywhere: there are no spectators.

### Where and when

| Phase                              | Village Square                                   | Houses |
| ---------------------------------- | ------------------------------------------------ | ------ |
| Lobby, every day phase, game ended | Open: join, receive, send, history               | None   |
| Discovery                          | Open to seats that are not in a house            | Open   |
| Night                              | Closed; what was said stays readable (`history`) | None   |

- Inside a house the Square is shut for that seat: no delivery, no posting
  and no history until it returns. The same holds while the seat's place in
  a house is held after a lost connection.
- A house visit belongs to **one connection**. The seat's other tabs and
  devices, and any request over HTTP, are not in the house. Receiving,
  sending and control need the visit's own connection. `visits[seat].session`
  is the one record of who hears a house; a held place hears nothing.
- A house keeps nothing: `history` is always false there.
- Anyone may enter an unlocked house, except a guest its owner sent away; a
  locked one admits its owner, the Storyteller and a seat whose place is
  held there. The door (`control`)
  belongs to the owner alone, never to a visiting Storyteller. In the
  Square, `control` is the Storyteller's in every phase, also at night and
  while their own conversation is a house: it is the authority behind
  [the Storyteller's controls](#the-storytellers-controls) and gives no
  right to read, hear or speak anywhere.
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

- Leaving Discovery, by the Storyteller, the timer of a table the server
  runs, an undo or the game's end, closes every house and visit. Automatic
  and manual transitions give the same result.
- A seat that left the table visits nothing and has no place held; removing
  a player settles the table at once. A house lasts while a player is
  inside or its owner's place is held; the Storyteller alone does not keep
  one open.
- Rewind snapshots never hold `online`. An undo or rewind keeps the setting
  and sends everyone back to the Square; no house is restored. It ends a
  recall and keeps the restricted seats.
- While the Storyteller has called everyone to the Square there is no
  house, visit, held place or request, whatever tried to make one.
- A paused timer changes nothing.

### Connections

The table object gives each accepted socket a `session` id, stored on the
socket and sent in the server's `hello` frame. When a socket closes, and
before each action and alarm, visits and knocks whose connection is no
longer open are ended (`endSessions`); a visit's place is then held for 30
seconds ([Lost connections](#lost-connections)). Online Play commands skip
the stale-version check: who is where changes all the time and applies to
the table as it is.

### The Discovery warning

A timed Discovery warns the table once when 30 seconds remain: the table's
alarm wakes at that time, `online.warned` records it, and every seat's view
carries `online.warning` (the Storyteller's and a player's inside a house
too). Adding time takes the warning back in the same command
(`settleOnline`), so the alarm is set for the new last 30 seconds and the
table is warned again then. An untimed or paused Discovery never warns.

### Village Square text

Text is not game state. A message is never part of `Game`, a view, a recap,
a rewind snapshot, the log or a push, and no game command carries one. What
is said in the Village Square is kept in D1 `square_messages`, one row per
message under the game's `transcript` id: the author's seat, the author's
account when the seat has one, the words (at most 1,000 characters), the
time, and `seq`, the server's order. A message that is a deliberate claim
([public-claims.md](public-claims.md)) also keeps the claim, and the table
wrote its words. No name is kept: a reader names the
seat from the game or from the recap's players. A house keeps nothing:
text for a `house:` channel is passed on and never stored
([House text](#house-text)); `keepsText` says which channels are kept.

**Saying.** A connection sends `{ type: 'text', id, channel, transcript,
text }` on the table socket. The table object handles it outside the commit
path, on a queue of its own, so play never waits for a conversation and the
table's version does not move. For each frame it:

1. counts the request against the credential's text limit, 60 messages a
   minute in every conversation together (`TEXT_SEND_LIMIT`), kept in the
   table object's memory apart from the action limit;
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
frame. Steps 4 to 6 are the Village Square's; for a house the table keeps
no row and chooses the readers differently ([House text](#house-text)).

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
`square` (a game that was never online) answers an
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
actions, votes and phase changes go on. A message that was kept and then
could not be passed on still answers its sender as sent; the others read it
when they next catch up. Sending and reading check the `online` kill switch
first and close Online Play at the table when it is set, after which both
fail at `requireAccess`.

**On the screen.** The Village Square pane (`components/online/`) loads the
newest page when the tab is first opened and again after every reconnect,
listens for deliveries, and loads older pages on request. A draft stays in
the composer while its answer is outstanding or refused, and the next Send
of the same words reuses the id. Where the seat cannot speak (night, a
restricted seat, a muted account) the status line stands in the composer's
place. The view carries no mute, so the pane learns it from a page's
`muted` or a refused send; while it shows the mute and the seat reads the
Square, it asks for a page again each minute, so the composer returns when
the mute ends. An older page that answers after the newest page was loaded
again is dropped: paging back restarts from the new cursor, so no gap is
left in what the reader holds.

## Houses

Everything about a house is state in `Game.online`, changed by commands and
settled by `settleOnline`: who is inside (`visits`), whose place is held
after a lost connection (`reserved`), the houses with their owner, lock and
the guests sent away (`houses`), and the invitations and knocks waiting for
an answer (`requests`, with `cooldowns` after a decline). None of it holds
a word of what was said, none of it is in a rewind snapshot or a recap, and
all of it ends with Discovery.

### Moving

- A player opens a house with **Enter my house**. They own it, it starts
  locked and it carries their name ("Ada’s house"). A player owns one
  house, and is inside it for as long as they own it.
- Anyone at the table may walk into an unlocked house. A locked one admits
  its owner, the Storyteller, an accepted invitation and an approved knock.
  A house has no size limit: the whole table may gather in one.
- A move is made on one connection and the visit belongs to it, so a move
  needs the table socket; over HTTP it fails. A move that succeeds ends the
  old visit first and starts another one: a new id, the new connection,
  `since` set to now, nothing carried over. A move that fails, or arrives
  after its target closed, changes nothing.
- Leaving returns the seat to the Village Square, from any of the seat's
  connections. It gives up a held place too.
- A visit says nothing about voice. Voice follows the visit
  ([voice.md](voice.md)): it ends with it, and the next place starts with the
  microphone off.

### The door

Only the owner, inside on the visit's own connection (`control`), locks and
unlocks, invites, answers knocks and sends a guest to the Square. Locking
keeps everyone inside.

### Invitations and knocks

- The owner invites one or several players. An invitation shows the
  invitee who asks, the house and who is inside; nobody moves until they
  accept, on the connection that answers.
- A player knocks at a locked house. An approval admits the knocker on the
  connection that knocked. If the knocker has moved since (into or out of
  any house), the approval becomes an invitation they must accept instead
  of pulling them in.
- A request carries no text. One request may wait per player and house, of
  either kind. It expires after 30 seconds (`REQUEST_MS`); the table's
  alarm removes it, so both views change. After a decline the same request
  cannot be made again for 60 seconds (`REQUEST_COOLDOWN_MS`): a declined
  knocker cannot knock at that house, a declined owner cannot invite that
  player; the other side may still ask.
- No invitation or knock passes between two seats when either has blocked
  the other. The block is checked again when the request is answered. Among
  several invitees a blocked one is skipped without a reason. A muted
  account sends no request; it still moves and answers.
- A knock belongs to the connection that sent it and ends with it.
- Only the two seats a request concerns see it.

### Sending a guest away

The owner sends a guest to the Village Square. The guest is out at once and
is marked on that house (`removed`): they cannot walk in while it is
unlocked and cannot knock. An accepted invitation takes the mark away. The
Storyteller cannot be sent away.

### Succession and closing

When the owner's place is no longer in the house (they left, moved, left
the table, or lost the connection and did not return within 30 seconds),
the house passes to the player who has been inside longest (`since`; the
lower seat number first when two arrived together), never to the
Storyteller and never to a seat whose place is only held. It keeps its id,
its lock and the others' visits, takes the new owner's name, and records
whom it passed from (`handed`), which the view shows to those inside.
Requests made with the earlier owner are cancelled. With no player inside
and no owner's place held, the house closes, a visiting Storyteller and
every held place included. An earlier owner who uses **Enter my house**
opens a new house; the old one stays its new owner's.

### Lost connections

A visit ends the moment the table knows its connection is gone
(`endSessions`): the seat is in no conversation, on any connection. Its
place is **held** for 30 seconds (`RESERVE_MS`) in `reserved[seat]`, with
the house, the lost connection and the end time.

- The others continue: their visits are untouched, and every directory
  lists the seat in the house with `connected: false`. An owner's held
  place keeps the house theirs, with its lock; nobody holds the door
  meanwhile. Requests at the door keep waiting until they expire.
- Nothing is kept for the absent seat. A house has no history, and the
  seat's other tabs, its polls and the Village Square give it nothing.
- **Returning** is the `returnToHouse` command on a live connection that is
  not the lost one. It starts another visit in the same house (a new id,
  the new connection, `since` set to now), through the lock, and the owner
  has the door again. `was` names the connection the caller is coming back
  from and must match; the tab that was inside sends it by itself
  (`useHouseReturn`). Without `was`, any tab of the seat may take the place
  when its player presses **Continue here**. Walking in with `enterHouse`
  works the same while the place is held. A poll and the lost connection
  never restore anything.
- The same command takes over the seat's own visit from a connection the
  table has not yet noticed is gone (a network change). The old connection
  hears nothing from then on.
- **At 30 seconds** the table's alarm removes the held place. Succession or
  closing then runs as for any departure, and the seat is in the Village
  Square. A return after that fails and changes nothing: a successor keeps
  the house. A place that was returned to has no end time left to run out.
- Leaving, moving elsewhere, being sent to the Square, removal from the
  table, the house closing, the end of Discovery and an undo each end a
  held place at once. Noticing the same lost connection again, or the table
  waking again, never extends one.
- A held place gives no access at night or in any other phase: it does not
  outlive Discovery.
- The Storyteller's place is held the same way and never keeps a house open.
- A seat has a visit or a held place, never both, and a house has one owner
  throughout.
- A held place is in no voice, and a return starts with the microphone off. A
  failure of voice alone holds nothing and moves nobody.

### The Storyteller's visits

The Storyteller enters any house through its lock with the same command as
anyone. The visit is state like any other, so the change that lets them
hear the house is the change that lists them inside for every seat: there
is no way to listen that the directory does not show. A visit gives no
history and no owner's rights, and the Storyteller neither owns a house,
knocks, nor inherits one.

### House text

What is said in a house is read by the people inside at that moment, on
the connections their visits belong to, and by nobody else, ever. The
Storyteller is one of those people only while visiting.

**Nothing is kept.** A house message is never written to D1, to the table
object's storage, to the game, a view, a recap, a rewind snapshot, a
receipt, a log line, an error report or a push. It exists in the frames
the table sends when it is said and in the memory of the tabs that got
them. There is no history for a house and no catch-up: `history` is false
there for every seat, so a read of a `house:` channel fails. The one
exception is a message a reader reports: that message, and no other, is
written to the moderation queue ([Reports](#reports)).

**Saying.** The frame is the Village Square's, with the house as its
channel and the sender's visit: `{ type: 'text', id, channel:
'house:<id>', transcript, text, visit }`. After the same limit,
authentication and `requireAccess(..., 'send', context)` as any text
(`context.session` is the socket's own connection, so another tab of the
seat, a held place and HTTP cannot speak), the table:

1. checks that `visit` is the seat's current visit (`sendingVisit`). A
   frame written in an earlier visit, a late packet or a retry queued
   before the seat left and came back is refused, so nothing written for
   one audience lands in another;
2. gives the message its time. `seq` is that time, and each message's is
   later than the one before, so every reader has the same order;
3. picks the readers at that moment: every other open connection with
   `receive` on the house for its own connection id, whose seat has not
   blocked the author (`hearingVisit`). A reader who blocked the author
   gets nothing and the author is not told. The Village Square, another
   house, a seat's other tab, a held place and a Storyteller who is not
   inside get no text, preview, count, id or other sign that something
   was said;
4. sends each reader `{ type: 'text', channel, transcript, message }`
   where `message` also carries the reader's own `visit` and a `proof`.
   A reader whose visit ended while the proofs were made gets no late
   copy;
5. answers the sender with the same `textAck` as the Square's, without
   `visit` or `proof`.

The table's version does not move and nothing is written.

**Who still has a message.** Each reader has what was delivered during its
current visit and nothing else. A visit ends when the seat leaves, moves,
is sent to the Square, loses its connection, or the house closes or
Discovery ends; entering again, returning to a held place and taking a
visit over on a new connection are new visits, which start blank. A new
owner (succession) ends nobody's visit, so those who stayed keep what
they read; the sender's leaving takes nothing from them. When the last
reader leaves, no copy is left anywhere.

**Retries.** In memory only, the table remembers the ids each current
visit has sent (`HouseRelay`: ids and times, never words). The same id
again on the same visit is answered again, with the words the retry
itself carries, and passed on to nobody. An id another visit to the
house has sent is refused. The memory goes when a visit ends and when
the table sleeps; a retry is then a message of now, with the words it
carries now, to those inside now. No id ever brings back earlier words,
because the table has none. A reader holds each id once, as the first
copy it got (`mergeText`), so neither a repeated message nor a reuse of
an id, by another seat or by the author with other words, shows twice or
replaces what was read: the copy a reader holds stays reportable.

**The proof.** A reader who reports a message is the only one who still
has it. Each copy therefore carries an HMAC-SHA-256 over the transcript,
the house's channel, the message's id, order, author, time and words, and
the reader's seat and visit (`lib/game/online/proof.ts`). The key is
random, made the first time the table needs one and kept in a table of
its own (`proof_key`) in the table object's storage: it is not content,
is in no view and no D1 row, survives a reload of the game and goes when
the object's storage is deleted. `verifyDelivery(key, frame, seat)`
answers whether this table delivered that `text` frame to that seat; the
table object asks it for a report (`houseEvidence`), with its own key: any changed field, another seat as reader and
another table's key give false. It reads the frame and the key; the
table keeps nothing per message. A table that slept, or whose game was
reloaded, still confirms its copies; one whose storage was deleted
confirms none.

**On the screen.** While the seat is in a house on this connection, the
house's conversation stands under the directory in the Square's place
(`components/online/village-square.tsx`, `housePane` in `status.ts`). It
is the same component as the Square's (`SquareChat`), keyed by the visit
id and holding the messages, the draft and a send without its answer in
React state alone: no `sessionStorage`, `localStorage` or cache. A new
key is a blank conversation, so leaving, entering again, a reconnect, a
return to a held place, the house closing, the end of Discovery, an undo
and the Online Play kill switch each drop what was read and the draft. A
tab whose connection is down, the seat's other tabs and a seat whose
place is only held show no conversation. The tab takes only copies made
for its own visit (`hearsText`), sends its visit with every message, and
never sends again by itself. Putting the page away (a navigation, the
browser's back-forward cache) empties the conversation first.

**The game's own conversations.** Messages with the Storyteller,
announcements and the Medium's night channel reach a seat in a house as
at any table, and never enter a house.

### Commands

| Command          | Who                                 | Result                                                                           |
| ---------------- | ----------------------------------- | -------------------------------------------------------------------------------- |
| `enterOwnHouse`  | A player                            | Opens their house, locked, and moves them in                                     |
| `enterHouse`     | Anyone with `join`                  | Moves them into `house`                                                          |
| `leaveHouse`     | Anyone in a house, or held          | Back to the Village Square                                                       |
| `returnToHouse`  | A seat whose place is held          | Another visit in the same house, on this connection (`was`: the lost one)        |
| `lockHouse`      | The owner (`control`)               | Sets `locked`                                                                    |
| `inviteToHouse`  | The owner                           | One invitation per player in `players`                                           |
| `answerInvite`   | The invitee                         | `accept: true` moves them; otherwise declined, with a cooldown                   |
| `knockAtHouse`   | A player outside                    | A knock for the owner of `house`                                                 |
| `answerKnock`    | The owner                           | Admits the knocker, asks them to confirm, or declines                            |
| `sendToSquare`   | The owner                           | Ends the guest's visit and marks them                                            |
| `agreeListening` | A player at an AI Storyteller table | Records or takes back their own agreement ([public-claims.md](public-claims.md)) |

## The Storyteller's controls

The Storyteller acts on the table's conversations in view of everyone and
never from inside them: no control reads a house, joins one or brings
anything said in one to the Storyteller. Each is a command in
`lib/game/online/commands.ts`, checked in the engine against
`channelAccess(g, actor, 'square').control`, which only the Storyteller
has: a player, a house owner and an admin observer are refused, over the
socket and over HTTP, and no field of a command changes that. A control names the game it was made in (`transcript`); one left on
a screen from an earlier game at the table is refused. Like the house
commands they take no rewind snapshot and write no decision, log line,
message or recap entry.

| Command          | When                                 | Result                                                                                       |
| ---------------- | ------------------------------------ | -------------------------------------------------------------------------------------------- |
| `recallToSquare` | Discovery                            | Ends every house, visit, held place, invitation, knock and cooldown; sets `online.recalled`  |
| `reopenHouses`   | Discovery                            | Ends the recall; nothing comes back                                                          |
| `closeHouse`     | Discovery                            | Ends `house` with its visits, held places and requests; notes `online.closed` for its people |
| `restrictChat`   | Every phase of a game, not the lobby | Adds `player` (a player at the table) to `online.restricted`                                 |
| `unrestrictChat` | Every phase                          | Takes `player` off it, also after they left the table                                        |

**Announcements.** A table-wide announcement is the Storyteller's game
message to everyone (`chat` with `to: 'all'`), not a channel message: it
is in every seat's `messages` wherever the seat's conversation is, at
night too, it is never written to `square_messages` or sent in a `text`
frame, and it moves nobody and gives the Storyteller nothing back. A
player's `chat` goes to the Storyteller alone, so no player can make one.
It does not pass a block: a player who blocked the Storyteller's account
gets none of that account's messages, an announcement included, while
every control applies to that player as to anyone.
The screen shows each announcement of the game inside the conversation a
seat is reading, the Village Square or a house, by time among what was
said, as a full-width outlined bubble headed **Storyteller announcement**
(`announcements` and `feedEntries` in `components/online/status.ts`); an
announcement older than the oldest loaded Square message waits for that
page. A view carries a seat's latest 200 game messages, so in a very long
game the oldest announcements leave the log and stay in the
Storyteller/Players pane, which pages back. The Storyteller sends one
with **Announce to the table**, a dialog with one text field, and the
Storyteller/Players pane shows it as before.

**Recall.** `recallToSquare` puts everyone in the Village Square at once,
the Storyteller's own visit included, and leaves the phase, its timer and
the game untouched. While `online.recalled` is set every house command is
refused, so no house is opened or entered, no held place is returned to
and no old invitation or knock is answered; `settleOnline` removes
anything that would be a house. The recall ends with `reopenHouses`, when
the phase leaves Discovery by any route, and on an undo or rewind. Houses
opened afterwards are new ones: nothing from before returns. Every seat's
`directory` carries `recalled`, the directory says who called everyone
back, and the Storyteller gets **Open the houses again**.

**Closing one house.** `closeHouse` ends one house and leaves every other
house, visit and request as it was. Each player who was inside, or whose
place was held there, is in the Square with `directory.closed` naming the
owner until they next move. An old invitation, knock or held place cannot
open the house again; its owner may open a house, which is another one.
The Storyteller finds **Close house** on each house's row and **Close this
house** in a house they are visiting, behind a confirmation.

**Restricting chat.** A restricted player reads the Village Square and
houses and cannot write in them (`send` is false) for the rest of the
game: the list is by seat, so moving, another tab, a new connection, a new
day and an undo change nothing, and the next game at the table starts
without it. Messages with the Storyteller, role actions, votes and night
choices are not conversation text and stay. The restricted player is told
where the composer would be; the Storyteller's view lists every restricted
player (`control.restricted`) with **Lift**, also one who left the table;
no other seat's view says who is restricted. **Players’ chat** lists every
player with **Restrict chat** or **Lift**. A restriction is for a game in
play: in the lobby a player who leaves and joins again is a new seat, so
`restrictChat` is refused there and the buttons say why; the Storyteller
removes a player from the lobby instead.

**Voice.** Speaking to everyone and muting a player are controls of the same
kind: [The Storyteller's hand](voice.md#the-storytellers-hand). Like the others
they let the Storyteller hear nothing. A mute is apart from a chat restriction:
either can stand without the other.

## Reports

A participant reports one message, or a seat's conduct. A report is a row
in D1 `player_reports`, the moderation queue every other report uses
(`lib/admin/reports.ts`); only moderators read it. It is not game state:
no view, recap, history page, log line, push or frame to any seat holds a
report or says that one exists, and the reported seat is never told.

`POST /api/reports` checks the origin, counts the request against the
report limit (10 a minute per address) and authenticates the seat; the
table object then decides (`GameTable.report`). **The reporter is the
authenticated seat**, never a field of the request. A guest reports like
anyone, and a guest is reported like anyone: seats are kept as
`code:seat`, with the account beside it when the seat has one.

| Kind      | The request carries                                   | What is checked                                                                                                          | What is kept                                                     |
| --------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| `square`  | `transcript`, `messageId`                             | `requireAccess(..., 'history')` for the seat now; the row exists; the reporter has not blocked its author                | That row's words, author seat and account, and time              |
| `square`  | `game`, `messageId` (a signed-in account, after play) | The recap's permission (the game's Storyteller or one of its seats); the reader's blocks                                 | The same                                                         |
| `house`   | `frame`: the `text` frame the reporter received       | `verifyDelivery` with this table's key, for the reporter's seat, in the game in progress; the author is not the reporter | That message's words, author seat and time; the reporter's visit |
| `conduct` | `player`: the reported seat                           | Online Play is on; the reporter is a participant; the seat is another one at the table                                   | No content at all                                                |

Every report also keeps its reason, an optional note of up to 500
characters, the reporter's seat, the table's code, the game's
`transcript` and the time it was made. Nothing else: no second message,
no count, no thread, no recording.

**A house message.** The table kept nothing, so the reporter hands back
the copy it was delivered, and the table's proof decides
([The proof](#house-text)). A changed word, author, time, order, id,
visit, house or game, another seat's copy, the sender's own answer (which
has no proof), a copy from another table or an earlier game and anything
made up all fail with the same refusal, which says nothing about why. The
author cannot report their own message. **The visit need not still be
open.** The proof names the visit the copy was delivered on, and the
report records it; the table does not ask whether that visit is the
reporter's current one. A reader who chose a message and then left, was
sent away, lost the connection or saw Discovery end still reports it, so
a report racing an exit is never lost. The screen offers **Report** only
on the conversation it is showing and drops the conversation when the
visit ends; a report dialog that was already open keeps its one message
until it is closed.

**A Village Square message.** The client names the message; the table
reads that one row. A seat that cannot read the Square now (inside a
house, removed, an observer) reports nothing from it, a message from a
blocked author answers like one that does not exist, and at night the
day's text stays reportable as it stays readable.

**Conduct.** A written report about another seat at an Online Play table:
who, why and the reporter's own note. It carries no message and needs no
microphone or other device access. Nothing said aloud is recorded, so this is
also how something said in voice is reported.

**Once.** One reporter reports one message once: a unique index over the
reporter's seat, the transcript, the message's id and its time. A repeat
answers `{ already: true }` and keeps nothing new. Another reader's
report of the same message is its own row. Conduct reports have no
message to tell them apart, so each one is kept; the rate limit bounds
them.

**How long, and deletion.** A report is kept until a moderator resolves
it, and its row stays afterwards as every report's does. A moderator's
**Remove content** empties the report's copy; for a Village Square
message it also deletes the message from the Square. When the **author**
deletes their account, every report about them, or about a seat they
hold, loses the reported words, the seat, the name, the reporter's note
and the resolution: a reported house message is gone for good, since no
other copy exists. When the **reporter** deletes their account, their
account and seat and their note are removed from the report, and the
reported message stays for moderators. The admin audit of a moderator's
decision records a digest of the reported words for every kind of report
except a house message: of that, nothing outlasts the report itself.

**On the screen.** Every message that is not the reader's own carries
**Report** (`TextFeed`), in the Village Square, in a house and in a
finished game's Village Square. It opens the shared report dialog with
the message, the reason bubbles and a note; for a house message a line
before the send button says that this one message, and only this one,
will be kept for moderators after everyone has left the house. Cancel
sends nothing. After sending, the dialog says so and the message reads
**Reported**; the mark belongs to that copy (`reportMark`: its id and
time), not to a later message that uses the id again. **Report someone’s conduct** closes the pane, and each
other occupant of the house the viewer is in has **Report**; both open
the same dialog with a picker of the other seats and a line saying that
nothing is recorded.

## The view

`view().online` is `null` at a table in person, else:

| Field         | Meaning                                                                                                            |
| ------------- | ------------------------------------------------------------------------------------------------------------------ |
| `transcript`  | The Village Square transcript of the current game                                                                  |
| `place`       | `square`, `house` (inside, or held), or `none` (night, or not a participant)                                       |
| `square`      | `{ send, history }` for this seat now, and `claims` while it can make a claim                                      |
| `visit`       | This seat's own visit (`id`, `house`, `session`) or `null`                                                         |
| `reservation` | This seat's held place (`house`, `session`, `until`), when it has one                                              |
| `restricted`  | The Storyteller restricted this seat's chat for the game                                                           |
| `control`     | The Storyteller only: `restricted`, the players whose chat is restricted (`id`, `name`)                            |
| `warning`     | The Discovery warning is showing                                                                                   |
| `listening`   | A player only, where the organizer asked: whether public claims may be read ([public-claims.md](public-claims.md)) |
| `directory`   | Discovery only, for a participant: see below                                                                       |
| `voice`       | For a participant: who is in the voice of their own conversation ([voice.md](voice.md))                            |

`directory` is absent outside Discovery, so leaving Discovery clears it for
every seat. It holds:

| Field         | Meaning                                                                                                         |
| ------------- | --------------------------------------------------------------------------------------------------------------- |
| `square`      | The seats whose conversation is the Village Square (`id`, `name`)                                               |
| `houses`      | Each house: `id`, `name`, `owner`, `locked`, `occupants` (`id`, `name`, `storyteller`, `connected`), `door`     |
| `invitations` | Invitations waiting for the viewer's answer (`id`, `house`, `from`, `expires`)                                  |
| `knocks`      | Knocks at the viewer's own house (`id`, `from`, `expires`); the screen offers the answer only on the tab inside |
| `recalled`    | Present (`true`) while the Storyteller has called everyone to the Square                                        |
| `closed`      | The owner (`id`, `name`) of the house the Storyteller closed around the viewer, until the viewer next moves     |

`door` is what the viewer can do at that house: `inside`, `held` (their
place after a lost connection), `enter`, `knock`, `knocked` (waiting),
`invited`, `wait` (declined a moment ago) or `barred` (sent away).
`occupants` lists every seat whose place is in the house; `connected` is
false for one whose place is held. Someone inside or held also gets
`handed`, the owner the house passed on from; the owner inside gets
`guests`, every other player with the reason they cannot be invited now.
The directory names seats and houses only: no connection id of another
seat, no held place's end time, no request between other seats, nothing
said.

## Extension and verification

- A new command that changes who is where is a handler in
  `lib/game/online/commands.ts`; it reads its connection from the
  `CommsContext` it is given.
- A new control of the Storyteller's is an entry of `CONTROLS` there: the
  authority and the game it names are checked before any of them runs. It
  changes who may be where or who may speak, never what the Storyteller
  reads.
- A new transport (text, history, voice passes) asks `requireAccess` first
  and must keep working when it fails: votes, night actions and phase
  changes never wait for a conversation.
- Text for another channel uses the same frames, `TextTransport` and
  `SquareChat` (`channel`, `keeps` and its words are props). The channel is
  a parameter end to end; `keepsText` is the one place that says which
  channels are stored, and only the Village Square is.
- A new rule about houses goes into `settleHouses`, so it holds after every
  command, tick, undo and lost connection, not into each command.
- A transport that delivers what is said in a house asks
  `channelAccess(...).receive` for the socket's own connection: a held
  place, another tab and a poll get nothing.
- Anything that ends what a seat hears in a house (a recall, a closed
  house) does it by ending the visit: the conversation on the screen is
  keyed by the visit id and goes with it.
- A report of one house message hands the reader's own `text` frame to
  `GameTable.report`, which keeps only what `verifyDelivery` confirms
  with the table's own key. Nothing else may keep a house message.
- `npm run test:unit -- tests/online-access.test.ts tests/houses.test.ts
  tests/house-return.test.ts tests/square-text.test.ts
  tests/house-text.test.ts tests/online-reports.test.ts
  tests/online-controls.test.ts`; the integration
  suites run with the others in CI. One suite alone: `npx vinext build`,
  then `node --experimental-strip-types tests/square-integration.ts` (or
  `tests/houses-integration.ts`, `tests/house-text-integration.ts`,
  `tests/online-integration.ts`, `tests/online-reports-integration.ts`,
  `tests/controls-integration.ts`).
