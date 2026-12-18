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
| `lib/game/online/houses.ts`                       | House rules as state: `place` (a move), requests and cooldowns, `settleHouses` (one owner inside, succession, closure)      |
| `lib/game/online/directory.ts`                    | `houseDirectory`: the `directory` of a seat's view during Discovery                                                         |
| `lib/game/online/view.ts`                         | `onlineView`: the `online` field of a seat's view                                                                           |
| `lib/game/types/state.ts`                         | `Game.online` (`OnlineState`), `House`, `HouseVisit`, `newOnline()`; `SessionRecap.square`                                  |
| `lib/game/table-object/comms.ts`                  | The table object's part: connection ids, the mute and blocks behind a request, ending visits whose connection is gone       |
| `app/api/session/route.ts`                        | `create` with `online: true` turns Online Play on (never for the sandbox)                                                   |
| `lib/flags/` (`online` switch)                    | Off refuses new Online Play tables; kill turns it off at running tables                                                     |
| `app/page.tsx`                                    | The **Online Play** checkbox under **Host a game**                                                                          |
| `components/online/`, `app/styles/online.css`     | The Messages tab of an Online Play table (`online-messages.tsx`), the Village Square pane, the Discovery warning            |
| `components/online/houses.tsx`, `house-requests.tsx`, `house-actions.ts` | The house directory in the Village Square pane, the requests to answer on every tab, and the hook that sends house commands |
| `tests/online-access.test.ts`                     | The phase matrix for every script and identity, transitions, undo, the warning, lost connections                            |
| `tests/online-harness.mjs`, `online-integration.mjs` | A local Worker with table sockets: the creation setting, views, connection ids, the alarm-driven warning                 |
| `tests/houses.test.ts`                            | Houses as interleavings of commands: a table of 20, refused and simultaneous moves, requests, blocks, removal, succession   |
| `tests/houses-integration.mjs`                    | The same over real table sockets at a table of 20, with the alarm that expires a request                                    |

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
- Anyone may enter an unlocked house, except a guest its owner sent away; a
  locked one admits its owner and the Storyteller. The door (`control`)
  belongs to the owner alone, never to a visiting Storyteller. In the
  Square, `control` is the Storyteller's.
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
before each action and alarm, visits and knocks whose connection is no
longer open are ended (`endSessions`). Online Play commands skip the stale-version check:
who is where changes all the time and applies to the table as it is.

### The Discovery warning

A timed Discovery warns the table once when 30 seconds remain: the table's
alarm wakes at that time, `online.warned` records it, and every seat's view
carries `online.warning` (the Storyteller's and a player's inside a house
too). Adding time takes the warning
back, and the table is warned again at the next 30 seconds. An untimed or
paused Discovery never warns.

## Houses

Everything about a house is state in `Game.online`, changed by commands and
settled by `settleOnline`: who is inside (`visits`), the houses with their
owner, lock and the guests sent away (`houses`), and the invitations and
knocks waiting for an answer (`requests`, with `cooldowns` after a
decline). None of it holds a word of what was said, none of it is in a
rewind snapshot or a recap, and all of it ends with Discovery.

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
  connections.
- Voice is not part of Online Play, so a visit has no microphone state.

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

When the owner is no longer inside (they left, moved, lost the connection or
left the table), the house passes to the player who has been inside longest
(`since`; the lower seat number first when two arrived together), never to
the Storyteller. It keeps its id, its lock and the others' visits, takes the
new owner's name, and records whom it passed from (`handed`), which the
view shows to those inside. Requests made with the earlier owner are
cancelled. With no player inside the house closes, a visiting Storyteller
included. An earlier owner who uses **Enter my house** opens a new house;
the old one stays its new owner's.

### The Storyteller's visits

The Storyteller enters any house through its lock with the same command as
anyone. The visit is state like any other, so the change that lets them
hear the house is the change that lists them inside for every seat: there
is no way to listen that the directory does not show. A visit gives no
history and no owner's rights, and the Storyteller neither owns a house,
knocks, nor inherits one.

### Commands

| Command          | Who                         | Result                                                        |
| ---------------- | --------------------------- | ------------------------------------------------------------- |
| `enterOwnHouse`  | A player                    | Opens their house, locked, and moves them in                  |
| `enterHouse`     | Anyone with `join`          | Moves them into `house`                                       |
| `leaveHouse`     | Anyone in a house           | Back to the Village Square                                    |
| `lockHouse`      | The owner (`control`)       | Sets `locked`                                                 |
| `inviteToHouse`  | The owner                   | One invitation per player in `players`                        |
| `answerInvite`   | The invitee                 | `accept: true` moves them; otherwise declined, with a cooldown |
| `knockAtHouse`   | A player outside            | A knock for the owner of `house`                              |
| `answerKnock`    | The owner                   | Admits the knocker, asks them to confirm, or declines         |
| `sendToSquare`   | The owner                   | Ends the guest's visit and marks them                         |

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
| `directory`  | Discovery only, for a participant: see below                         |

`directory` is absent outside Discovery, so leaving Discovery clears it for
every seat. It holds:

| Field         | Meaning                                                                                                   |
| ------------- | --------------------------------------------------------------------------------------------------------- |
| `square`      | The seats whose conversation is the Village Square (`id`, `name`)                                         |
| `houses`      | Each house: `id`, `name`, `owner`, `locked`, `occupants` (`id`, `name`, `storyteller`, `connected`), `door` |
| `invitations` | Invitations waiting for the viewer's answer (`id`, `house`, `from`, `expires`)                            |
| `knocks`      | Knocks at the viewer's own house (`id`, `from`, `expires`)                                                |

`door` is what the viewer can do at that house: `inside`, `enter`, `knock`,
`knocked` (waiting), `invited`, `wait` (declined a moment ago) or `barred`
(sent away). Someone inside also gets `handed`, the owner the house passed
on from; the owner inside gets `guests`, every other player with the reason
they cannot be invited now. The directory names seats and houses only: no
connection id of another seat, no request between other seats, nothing
said.

## Extension and verification

- A new command that changes who is where is a handler in
  `lib/game/online/commands.ts`; it reads its connection from the
  `CommsContext` it is given.
- A new transport (text, history, voice tokens) asks `requireAccess` first
  and must keep working when it fails: votes, night actions and phase
  changes never wait for a conversation.
- A new rule about houses goes into `settleHouses`, so it holds after every
  command, tick, undo and lost connection, not into each command.
- `npm run test:unit -- tests/online-access.test.ts tests/houses.test.ts`;
  the integration suites run with the others in CI.
