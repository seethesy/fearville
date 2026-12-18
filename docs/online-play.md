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
| `tests/online-access.test.ts`                     | The phase matrix for every script and identity, transitions, undo, the warning, lost connections                            |
| `tests/online-harness.mjs`, `online-integration.mjs` | A local Worker with table sockets: the creation setting, views, connection ids, the alarm-driven warning                 |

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
too). It says nothing about who is where. Adding time takes the warning
back, and the table is warned again at the next 30 seconds. An untimed or
paused Discovery never warns.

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

A view never names another seat's place.

## Extension and verification

- A new command that changes who is where is a handler in
  `lib/game/online/commands.ts`; it reads its connection from the
  `CommsContext` it is given.
- A new transport (text, history, voice tokens) asks `requireAccess` first
  and must keep working when it fails: votes, night actions and phase
  changes never wait for a conversation.
- `npm run test:unit -- tests/online-access.test.ts`; the integration suite
  runs with the others in CI.
