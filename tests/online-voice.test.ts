// The rules of voice: who may be in which voice room, on which connection,
// and what every move at the table takes back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { beginNight, execute } from '../lib/game/engine.ts';
import { recapOf, returnToLobby } from '../lib/game/lobby.ts';
import {
  BROADCAST,
  emptyRoom,
  endedVoice,
  endSessions,
  endVoice,
  houseChannel,
  joinVoice,
  leaveVoice,
  meetInPerson,
  silenceVoice,
  SQUARE,
  type CommsContext,
} from '../lib/game/online.ts';
import { DEFAULT_FLAGS } from '../lib/flags/catalog.ts';
import { enforceKills } from '../lib/flags/game.ts';
import { view } from '../lib/game/view.ts';
import {
  newGame,
  newOnline,
  newPlayer,
  type Actor,
  type Command,
  type Game,
} from '../lib/game/types.ts';

const actor = (id: string): Actor => ({ id, host: id === 'host' });

/** An Online Play table in a timed Discovery: players p1 to p5. */
function table() {
  const g = newGame('VOICE', 'Storyteller');
  g.script = 'horrors';
  g.online = newOnline();
  g.players = Array.from({ length: 5 }, (_, i) => ({
    ...newPlayer(`Player ${i + 1}`, i + 1),
    id: `p${i + 1}`,
    role: 'watchman',
    shown: 'watchman',
  }));
  g.phase = 'discovery';
  g.night = g.day = 1;
  g.gameStartedAt = 1;
  g.deadline = 900_000;
  g.remaining = 900;
  return g;
}
const connection = (who: string): CommsContext => ({ session: 's-' + who });
let now = 1000;
const act = (g: Game, who: string, command: Command) =>
  execute(g, actor(who), { ...command, comms: connection(who) }, ++now);
const control = (g: Game, command: Command) =>
  act(g, 'host', { transcript: g.online!.transcript, ...command });
const join = (g: Game, who: string, channel = SQUARE, more = {}) =>
  joinVoice(g, actor(who), channel, { ...connection(who), ...more });
const grants = (g: Game) => g.online!.voice?.grants ?? [];
const inVoice = (g: Game) => grants(g).map((x) => `${x.seat}@${x.channel}`);
const houseOf = (g: Game, owner: string) =>
  houseChannel(g.online!.houses.find((h) => h.owner === owner)!.id);
/** What each seat's screen says about voice. */
const voiceOf = (g: Game, who: string) =>
  view(g, actor(who), 1, now).online!.voice!;
/** Run `change` and return what must end at the voice service for it. */
function ends(g: Game, change: () => unknown) {
  const before = structuredClone(g);
  change();
  return endedVoice(before, g);
}

void test('only a seat that hears a conversation, on that very connection, gets into its voice', () => {
  const g = table();
  act(g, 'p1', { action: 'enterOwnHouse' });
  const house = houseOf(g, 'p1');
  const refused = (who: string, channel: string, context: CommsContext) =>
    assert.throws(
      () => joinVoice(g, actor(who), channel, context),
      /not in that conversation/,
      `${who} got into ${channel}`,
    );
  refused('p2', house, connection('p2'));
  refused('host', house, connection('host'));
  refused('p1', SQUARE, connection('p1'));
  refused('p1', house, { session: 'another-tab' });
  refused('p2', SQUARE, {});
  refused('stranger', SQUARE, { session: 's' });
  refused('p2', 'house:unknown', connection('p2'));
  assert.throws(
    () =>
      joinVoice(
        g,
        { id: 'p2', host: false, observer: true },
        SQUARE,
        connection('p2'),
      ),
    /not in that conversation/,
  );
  assert.equal(g.online!.voice, undefined);

  const inside = join(g, 'p1', house);
  const outside = join(g, 'p2');
  assert.notEqual(inside.room, outside.room);
  assert.equal(inside.visit, g.online!.visits.p1.id);
  assert.equal(join(g, 'p3').room, outside.room);
  assert.deepEqual(inVoice(g), [`p1@${house}`, 'p2@square', 'p3@square']);
});

void test('every move ends the old place before a new one exists, and a return starts anew', () => {
  const g = table();
  const [p1, p2] = [join(g, 'p1'), join(g, 'p2')];
  assert.deepEqual(
    ends(g, () => act(g, 'p1', { action: 'enterOwnHouse' })),
    [{ room: p1.room, speaker: p1.speaker }],
  );
  const own = join(g, 'p1', houseOf(g, 'p1'));
  assert.deepEqual(
    ends(g, () => act(g, 'p1', { action: 'leaveHouse' })),
    [{ room: own.room, speaker: own.speaker }],
  );
  // Back in the Square, and not in its voice until p1 asks for it.
  assert.deepEqual(inVoice(g), ['p2@square']);
  const back = join(g, 'p1');
  assert.equal(back.room, p2.room);
  assert.notEqual(back.speaker, p1.speaker);

  // The same house again is another visit, with a voice of its own.
  act(g, 'p1', { action: 'enterOwnHouse' });
  const again = join(g, 'p1', houseOf(g, 'p1'));
  assert.notEqual(again.room, own.room);
});

void test('a lost connection, a recall, a closed house, a removed player and the Night end voice', () => {
  const guests = () => {
    const g = table();
    act(g, 'p1', { action: 'enterOwnHouse' });
    act(g, 'p1', { action: 'lockHouse', locked: false });
    const house = g.online!.houses.find((h) => h.owner === 'p1')!.id;
    act(g, 'p2', { action: 'enterHouse', house });
    join(g, 'p1', houseChannel(house));
    join(g, 'p2', houseChannel(house));
    join(g, 'p3');
    join(g, 'host');
    return { g, house };
  };
  const live = (...lost: string[]) =>
    new Set(
      ['host', 'p1', 'p2', 'p3', 'p4', 'p5']
        .filter((who) => !lost.includes(who))
        .map((who) => 's-' + who),
    );
  {
    const { g, house } = guests();
    endSessions(g, live('p2', 'p3'), ++now);
    assert.deepEqual(inVoice(g), [`p1@house:${house}`, 'host@square']);
  }
  {
    const { g } = guests();
    control(g, { action: 'recallToSquare' });
    assert.deepEqual(inVoice(g), ['p3@square', 'host@square']);
  }
  {
    const { g, house } = guests();
    control(g, { action: 'closeHouse', house });
    assert.deepEqual(inVoice(g), ['p3@square', 'host@square']);
  }
  {
    const { g } = guests();
    beginNight(g, ++now);
    act(g, 'host', { action: 'extend', seconds: 15 });
    assert.deepEqual(inVoice(g), []);
    assert.throws(() => join(g, 'p3'), /not in that conversation/);
    assert.throws(() => join(g, 'host', BROADCAST), /not speaking/);
  }
});

void test('a seat has one place in voice: a second tab takes it over, and only its own connection gives it up', () => {
  const g = table();
  const first = join(g, 'p1');
  const second = joinVoice(g, actor('p1'), SQUARE, { session: 'tab' });
  assert.deepEqual(
    grants(g).map((x) => x.speaker),
    [second.speaker],
  );
  assert.equal(second.room.length, 36);
  assert.notEqual(second.speaker, first.speaker);
  assert.equal(leaveVoice(g, actor('p1'), 's-p1', SQUARE), false);
  assert.equal(leaveVoice(g, actor('p2'), 'tab', SQUARE), false);
  assert.equal(leaveVoice(g, actor('p1'), 'tab', SQUARE), true);
  assert.equal(g.online!.voice, undefined);
});

void test('a muted player hears and is not heard: not after a move, a return, another tab or a forged request', () => {
  const g = table();
  const speaking = join(g, 'p1');
  join(g, 'p2');
  assert.equal(speaking.speak, true);
  assert.deepEqual(
    ends(g, () => control(g, { action: 'muteVoice', player: 'p1' })),
    [{ room: speaking.room, speaker: speaking.speaker }],
  );
  const listens = (channel = SQUARE, session = 's-p1') => {
    const grant = joinVoice(g, actor('p1'), channel, { session });
    assert.equal(grant.speak, false, `heard in ${channel} on ${session}`);
  };
  listens();
  listens(SQUARE, 'another-tab');
  act(g, 'p1', { action: 'enterOwnHouse' });
  listens(houseOf(g, 'p1'));
  act(g, 'p1', { action: 'leaveHouse' });
  listens();
  // Text is apart from it, as a restriction of text is apart from voice.
  assert.equal(voiceOf(g, 'p1').speak, false);
  control(g, { action: 'restrictChat', player: 'p2' });
  assert.equal(join(g, 'p2').speak, true);

  for (const who of ['p1', 'p2'])
    for (const action of [
      'muteVoice',
      'unmuteVoice',
      'muteEveryone',
      'unmuteEveryone',
    ])
      assert.throws(
        () =>
          act(g, who, {
            action,
            player: 'p1',
            transcript: g.online!.transcript,
          }),
        /Only the Storyteller/,
      );
  assert.throws(
    () =>
      act(g, 'host', { action: 'muteVoice', player: 'p2', transcript: 'old' }),
    /earlier game/,
  );

  // Lifting it activates nothing: the place stays one that only listens.
  const kept = grants(g).find((x) => x.seat === 'p1')!;
  assert.deepEqual(
    ends(g, () => control(g, { action: 'unmuteVoice', player: 'p1' })),
    [],
  );
  assert.equal(grants(g).find((x) => x.seat === 'p1')!.speak, false);
  assert.equal(voiceOf(g, 'p1').speak, true);
  const again = join(g, 'p1');
  assert.equal(again.speak, true);
  assert.notEqual(again.speaker, kept.speaker);
});

void test('muting everyone covers whoever joins later, spares the Storyteller, and lifts apart from single mutes', () => {
  const g = table();
  join(g, 'p1');
  join(g, 'host');
  control(g, { action: 'muteVoice', player: 'p2' });
  control(g, { action: 'muteEveryone' });
  assert.deepEqual(inVoice(g), ['host@square']);
  assert.equal(join(g, 'p1').speak, false);
  assert.equal(join(g, 'p3').speak, false);
  assert.equal(join(g, 'host').speak, true);
  assert.deepEqual(voiceOf(g, 'host').control, {
    everyone: true,
    muted: [{ id: 'p2', name: 'Player 2' }],
    joined: ['p1', 'p3'],
  });
  control(g, { action: 'unmuteEveryone' });
  assert.equal(join(g, 'p1').speak, true);
  assert.equal(join(g, 'p2').speak, false);
  // An account that may not communicate is heard nowhere either.
  assert.equal(join(g, 'p3', SQUARE, { muted: true }).speak, false);
});

void test('a mute lasts the game: through a table that meets in person for a while, and not into the next game', () => {
  const g = table();
  assert.throws(() => {
    const lobby = table();
    lobby.phase = 'lobby';
    control(lobby, { action: 'muteVoice', player: 'p1' });
  }, /once the game has started/);
  control(g, { action: 'muteVoice', player: 'p1' });
  join(g, 'p2');
  const closed = ends(g, () => meetInPerson(g));
  assert.equal(closed.length, 1);
  act(g, 'host', { action: 'setOnline', online: true });
  assert.deepEqual(inVoice(g), []);
  assert.equal(join(g, 'p1').speak, false);
  g.phase = 'ended';
  returnToLobby(g, ++now);
  assert.equal(g.online!.voice, undefined);
});

void test('the broadcast: everyone in voice may listen wherever they are, and the Storyteller hears nobody', () => {
  const g = table();
  for (const who of ['p1', 'p2']) {
    act(g, who, { action: 'enterOwnHouse' });
    join(g, who, houseOf(g, who));
  }
  join(g, 'p3');
  const own = join(g, 'host');
  const listen = (who: string) => join(g, who, BROADCAST);
  assert.throws(() => listen('p1'), /not speaking to everyone/);
  assert.equal(voiceOf(g, 'p1').broadcast, undefined);

  const speaking = join(g, 'host', BROADCAST);
  assert.equal(speaking.speak, true);
  assert.notEqual(speaking.room, own.room);
  for (const who of ['p1', 'p2', 'p3']) {
    assert.equal(voiceOf(g, who).broadcast, speaking.speaker);
    const heard = listen(who);
    assert.equal(heard.room, speaking.room);
    assert.equal(heard.speak, false);
  }
  // Whoever is not in voice is told and hears nothing.
  assert.throws(() => listen('p4'), /not speaking to everyone/);
  // Each keeps the place in their own conversation, with nobody's houses told.
  assert.equal(grants(g).length, 8);
  assert.deepEqual(
    voiceOf(g, 'host').here.map((x) => x.seat),
    ['p3', 'host'],
  );

  // A listener who moves loses both, and the others go on.
  act(g, 'p1', { action: 'leaveHouse' });
  assert.equal(grants(g).filter((x) => x.seat === 'p1').length, 0);
  // Leaving one's own conversation leaves the broadcast to the Storyteller,
  // and takes it from a listener.
  leaveVoice(g, actor('p2'), 's-p2', houseOf(g, 'p2'));
  leaveVoice(g, actor('host'), 's-host', SQUARE);
  assert.deepEqual(inVoice(g), ['p3@square', 'host@broadcast', 'p3@broadcast']);
  join(g, 'host');
  // Letting go ends it for everyone in it; the next broadcast is another room.
  const { room, speaker } = speaking;
  const listener = grants(g).find((x) => x.room === room && !x.speak)!.speaker;
  assert.deepEqual(
    ends(g, () => leaveVoice(g, actor('host'), 's-host', BROADCAST)),
    [
      { room, speaker },
      { room, speaker: listener },
    ],
  );
  assert.ok(grants(g).some((x) => x.seat === 'host'));
  assert.notEqual(join(g, 'host', BROADCAST).room, speaking.room);
});

void test('a broadcast started again, on another device too, leaves no listener in the old room', () => {
  const g = table();
  for (const who of ['p1', 'p2', 'p3']) join(g, who);
  const first = join(g, 'host', BROADCAST);
  for (const who of ['p1', 'p2']) join(g, who, BROADCAST);
  let again = first;
  const ended = ends(g, () => {
    again = join(g, 'host', BROADCAST, { session: 'phone' });
  });
  assert.deepEqual(
    ended.map((x) => x.room),
    [first.room, first.room, first.room],
  );
  assert.deepEqual(inVoice(g), [
    'p1@square',
    'p2@square',
    'p3@square',
    'host@broadcast',
  ]);
  for (const who of ['p3', 'p1', 'p2'])
    assert.equal(join(g, who, BROADCAST).room, again.room);
});

void test('a Storyteller whose account may not communicate listens, and cannot broadcast', () => {
  const g = table();
  const muted = { muted: true };
  assert.equal(join(g, 'host', SQUARE, muted).speak, false);
  assert.throws(
    () => join(g, 'host', BROADCAST, muted),
    /Communication is muted for this account/,
  );
  assert.deepEqual(inVoice(g), ['host@square']);
});

void test('a broadcast ends with the Storyteller’s connection, a recall leaves it, and Night ends it', () => {
  const g = table();
  act(g, 'p1', { action: 'enterOwnHouse' });
  join(g, 'p1', houseOf(g, 'p1'));
  join(g, 'p2');
  join(g, 'host', BROADCAST);
  join(g, 'p1', BROADCAST);
  join(g, 'p2', BROADCAST);
  control(g, { action: 'recallToSquare' });
  assert.deepEqual(inVoice(g), ['p2@square', 'host@broadcast', 'p2@broadcast']);
  const lost = structuredClone(g);
  endVoice(lost, new Set(['s-p1', 's-p2']));
  assert.deepEqual(inVoice(lost), ['p2@square']);
  beginNight(g, ++now);
  act(g, 'host', { action: 'extend', seconds: 15 });
  assert.deepEqual(inVoice(g), []);
});

void test('a view names only the voice of the seat’s own conversation', () => {
  const g = table();
  act(g, 'p1', { action: 'enterOwnHouse' });
  const hidden = join(g, 'p1', houseOf(g, 'p1'));
  const shown = join(g, 'p2');
  control(g, { action: 'muteVoice', player: 'p3' });
  for (const who of ['p2', 'p4', 'host']) {
    const seen = view(g, actor(who), 1, now);
    const text = JSON.stringify(seen);
    assert.ok(!text.includes(hidden.speaker), `${who} sees another house`);
    assert.ok(!text.includes(hidden.room) && !text.includes(shown.room));
    assert.deepEqual(seen.online!.voice!.here, [
      { seat: 'p2', speaker: shown.speaker },
    ]);
    // Who is muted is the Storyteller's knowledge and that player's own.
    assert.equal('control' in seen.online!.voice!, who === 'host');
  }
  assert.equal(voiceOf(g, 'p3').speak, false);
  assert.deepEqual(voiceOf(g, 'p1').here, [
    { seat: 'p1', speaker: hidden.speaker },
  ]);
});

void test('nothing of voice is in the recap, the log or a saved copy of the game', () => {
  const g = table();
  const place = join(g, 'p1');
  control(g, { action: 'muteVoice', player: 'p2' });
  join(g, 'host', BROADCAST);
  const said = JSON.stringify([g.log, g.history, g.messages, recapOf(g, now)]);
  for (const word of [place.room, place.speaker, 'muted'])
    assert.ok(!said.includes(word), word);
});

void test('ends are worked out from any two states, whatever moved between them', () => {
  const g = table();
  const [a, b] = [join(g, 'p1'), join(g, 'p2')];
  assert.deepEqual(endedVoice(g, g), []);
  assert.deepEqual(endedVoice(undefined, g), []);
  assert.deepEqual(
    endedVoice(g, undefined),
    [a, b].map(({ room, speaker }) => ({ room, speaker })),
  );
  assert.deepEqual(
    ends(g, () => endVoice(g, new Set(['s-p1', 's-p2']), ['p2'])),
    [{ room: b.room, speaker: b.speaker }],
  );
  assert.equal(emptyRoom(g, 'unknown'), false);
  assert.equal(emptyRoom(g, a.room), true);
  assert.notEqual(join(g, 'p1').room, a.room);
  assert.equal(silenceVoice(g), true);
  assert.equal(silenceVoice(g), false);
});

void test('the switch kills voice alone, and Online Play takes voice along', () => {
  const state = (key: string) => ({
    ...DEFAULT_FLAGS,
    switches: { ...DEFAULT_FLAGS.switches, [key]: 'kill' as const },
  });
  for (const [key, online] of [
    ['online.voice', true],
    ['online', false],
  ] as const) {
    const g = table();
    join(g, 'p1');
    assert.equal(enforceKills(g, state(key), ++now), true);
    assert.equal(!!g.online, online);
    assert.equal(g.online?.voice, undefined);
  }
});
