# Voice at Online Play tables

## Scope and ownership

At an Online Play table people can talk aloud in the conversation they are in:
the Village Square, or one house during Discovery
([online-play.md](online-play.md)). Voice is always optional. Everything at the
table works without it, and it never decides anything in the game.

Sound goes from a player's device to a LiveKit server and from there to the
listeners. **It never comes to Fearville's own servers**, which hand out passes
and end them. Nothing said is recorded, written down or measured, by us or on
the devices.

Voice needs three things, and is not offered or refuses to start without them:

1. The switch **Voice at Online Play tables** (`online.voice`), which starts off.
2. `VOICE_URL`, `VOICE_API_KEY` and `VOICE_API_SECRET` in the Worker's
   environment.
3. A service that refuses a pass once it was ended. The table checks that
   before the first pass and again every ten minutes, and ten seconds after a
   failed answer.

[voice-trial.md](voice-trial.md) has what was measured, what it costs, why
LiveKit was chosen and what is still untested.

## Implementation map

| Path                                                                         | Responsibility                                                                                                                                                           |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `lib/game/online/voice.ts`                                                   | The rules: who may hear and speak in which room (`voiceAccess`), places (`joinVoice`, `leaveVoice`), what ends (`settleVoice`, `endedVoice`), `voiceView`                |
| `lib/game/online/commands.ts`                                                | The Storyteller's mutes: `muteVoice`, `unmuteVoice`, `muteEveryone`, `unmuteEveryone`                                                                                    |
| `lib/game/types/state.ts`                                                    | `VoiceState` and `VoiceGrant` in `Game.online.voice`                                                                                                                     |
| `lib/game/table-object/voice.ts`                                             | The table object's part: the `voice` frame, the pass, and ending rights at the service until it confirms (`TableMeta.voiceEnds`)                                         |
| `lib/voice/provider.ts`                                                      | The service, spoken to from the server only: a pass, an end, whether ended passes are refused                                                            |
| `lib/voice/frames.ts`                                                        | The `voice` frames on the table connection, and `VoiceTransport`                                                                                                         |
| `lib/voice/call.ts`, `line.ts`, `table.ts`                                   | A person's call in the browser, apart from React: where to be, microphone, deafen, mutes, broadcast; one connection kept where it is wanted; what it reads from the view |
| `lib/voice/room.ts`, `livekit-room.ts`, `options.ts`                         | One room as the call needs it, and LiveKit's client behind it, loaded when somebody first joins voice; the sound settings                                                |
| `hooks/use-voice.tsx`, `app/table/page/live-table.tsx`                       | The call for the table page (`VoiceProvider`, `useVoice`, `useCallView`), over every tab                                                                                 |
| `components/online/voice-panel.tsx`, `voice-settings.tsx`, `voice-words.ts`  | Voice in the Village Square pane, its settings, and every sentence about where voice stands                                                                              |
| `components/online/voice-bar.tsx`, `talk-button.tsx`                         | The bar on every other tab, and the button that turns a microphone on or holds it open                                                                                   |
| `components/online/voice-controls.tsx`                                       | The Storyteller's broadcast and mutes                                                                                                                                    |
| `app/styles/voice.css`                                                       | The styles of all of these                                                                                                                                               |
| `scripts/voice-trial/`                                                       | Both checks against a real LiveKit server: the trial of the service (`run.mjs`), whose results [voice-trial.md](voice-trial.md) has, and the whole app in 21 browsers (`table.mjs`)                                                                                         |
| `tests/online-voice.test.ts`, `voice-provider.test.ts`, `voice-call.test.ts` | The rules, the passes and requests to the service, and the call, as interleavings of moves, losses and late answers                                                      |
| `tests/table-object/voice.test.ts`                                           | The table object with a service that can fail: passes, ends, retries, a restart, a table that is deleted                                                                 |
| `tests/components/voice.test.tsx`                                            | The screens with a stand-in for the service, by touch and keyboard, at phone width                                                                                       |
| `tests/controls-integration.ts`                                              | The Storyteller's mutes at a table of 20 with no voice service at all                                                                                                    |

## Behavior and invariants

### Who hears whom

- A voice room belongs to one conversation. A seat has a place in it only while
  it hears that conversation's text (`channelAccess(...).receive`): the same
  phases, the same house visit, the same connection. A second tab, a held place
  and a request over HTTP get none.
- The **broadcast** is a room of its own. Only the Storyteller speaks in it and
  they receive nothing through it. Everyone who has joined voice hears it over
  their own conversation, and those who have not are told that it is going on.
- A seat has one place in voice. Joining on another tab or device takes it over,
  and the first one says so.
- A place carries random ids: one for the room and one for the speaker. The
  service is given those two and nothing else: no seat, name, table code, role
  or phase. A new place always has a new speaker id, and a broadcast a new room.
- People see the arrival before they can be heard. The table sends every view
  that shows it before it hands over the pass. A Storyteller who visits a house
  is listed in it before they hear it.

### What ends a place

Leaving voice, moving to another conversation, being sent away, a recall, a
closed house, a block, removal from the table, a lost connection, Night, the end
of Discovery, a mute of someone who may speak, a switch to in person, the kill
switch and a restored backup each end it.

- `settleVoice` runs after every command, tick and undo and drops each right the
  new state no longer allows. Nothing that moves a seat has to think of voice.
- Every write compares the places before and after it (`endedVoice`) and keeps
  what ended in the table's storage until the service confirms it. The alarm
  asks again after a failure or a restart. After two failures for one speaker
  the others are moved to a new room, which that speaker has no pass for. While
  one try runs, the alarm only stands by for a restart.
- A table that is deleted takes its storage with it, so its last ends are tried
  three times and then dropped. Every device hangs up with the table's
  connection. Only changed clients could stay in such a room, with each other.
- A pass works for 60 seconds and only to connect. Ending a place also makes the
  service refuse every pass it was given, so a saved one is useless at once.
  This goes speaker by speaker. Closing a whole room refuses nobody's pass, and
  one that has not run out would open the room again.
- Blocks end nobody's place: the two still share the Square. The blocked
  person's sound is not received on the device of whoever blocked them, and a
  block does not silence the Storyteller's broadcast.
- An ended place is never mended. The device asks for a new one, and every new
  place starts with the microphone off.

### On the device

- Joining is one tap. From then on voice follows the person's conversation until
  they leave it, and comes back by itself after a lost connection or a night.
- **The microphone is off on every arrival** and only the person turns it on. The
  device opens the microphone then and closes it when it goes off, so the
  browser's own mark for a used microphone is right. On every tab but Messages,
  and on the page that ends a game, the bar with the button stays in view while
  it is on.
- What a person had is over at once when their conversation changes, before the
  new one begins. An answer that comes too late is dropped.
- **Hold to talk** (a setting) keeps it on only while the button, or Space or
  Enter on it, is held. Losing the focus, the window or the conversation is a
  release.
- **Deafen** stops all hearing and the microphone. Undone, only the hearing
  returns. **Mute for me** and the volume, behind **Adjust**, are for one person
  on one device and are gone when the page is.
- A device that will not give a microphone still listens. Without the service, a
  microphone or permission, everything can be written.

### The Storyteller's hand

- **Speak to everyone** starts and stops a broadcast. It works without joining
  voice, turns their own microphone in the conversation off, and never starts
  again by itself.
- **Mute** takes away a player's right to speak in every conversation, on every
  connection, for the rest of the game. They still hear. It is apart from the
  chat restriction. It can be given once the game has started, because in the
  lobby a player who leaves and joins again is a new seat; **Mute every player**
  works there too. Lifting a mute turns no microphone on.
- Only the Storyteller sees who is muted; the player is told on their own screen.

## Running it

Set `VOICE_URL` (`wss://…`), `VOICE_API_KEY` and `VOICE_API_SECRET` as Worker
secrets in each environment, then turn on the switch. A `ws://` address is
accepted only where `ENVIRONMENT` is `local`. A server of our own needs
`token_revocation` on, which is not how LiveKit ships, and Redis for its records:
without Redis a restart forgets who was removed, and the app cannot see that.

Turning the switch off gives no new places. Whoever is in voice goes on until
they move, leave or lose their connection, and the Storyteller can still mute
them. Kill puts everyone out at once. Neither touches text.

The iOS app asks for the microphone with the words in its `Info.plist`. A build
made before that text was there should refuse one and still listen, which is
untested.

Our logs hold no sound, pass, room or speaker id. A failure at the service is
not logged with its answer.

## Extension and verification

- A new way to move a seat needs nothing for voice, as long as it ends in
  `settleOnline`.
- A new service implements `VoiceProvider` and `VoiceRoom`. It must be able to
  refuse an ended pass that has not run out, and `revokes` must prove that.
- Anything that would read, keep or count what is said is another feature and
  needs its own agreement from the players.
- `npm run test:unit -- tests/online-voice.test.ts tests/voice-provider.test.ts
  tests/voice-call.test.ts`, `npm run test:table-object -- voice`,
  `npm run test:components -- voice`.
- Against a real server, the service alone:
  [Run it again](voice-trial.md#run-it-again). The app itself, after
  `npm run build` and the local database are in place:
  `LIVEKIT_SERVER=… node --experimental-strip-types scripts/voice-trial/table.mjs [folder for pictures]`.
  It opens a table of 20 players and a Storyteller, each in a browser page of
  their own that sends one tone, and reads which tones every page plays: moves
  in mid-sentence, houses at the same time, a changed client, the Storyteller's
  visit, broadcast and mutes, closing a house, a recall, a stopped service, Night
  and dawn, and what is left in the database and the log afterwards. It takes
  about two minutes and runs by hand only. It cannot say anything about iPhones,
  real microphones or real networks.
