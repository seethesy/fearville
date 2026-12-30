// The Storyteller's switch between online and in person: in every phase, with
// players in houses, what it leaves alone, what a switch back finds and who
// may use it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  newOnline,
  newPlayer,
  type Actor,
  type Command,
  type Game,
  type Phase,
} from '../lib/game/types.ts';
import { closeOnline } from '../lib/flags/game.ts';
import { decidedOn } from '../lib/game/concurrency.ts';
import { execute } from '../lib/game/engine.ts';
import { recapOf, returnToLobby } from '../lib/game/lobby.ts';
import { channelAccess, houseChannel, SQUARE } from '../lib/game/online.ts';
import { savedGameValue } from '../lib/game/saved-state.ts';
import { view } from '../lib/game/view.ts';
import { alarmDeadline } from '../lib/sound/alarm.ts';

const host: Actor = { id: 'host', host: true };
const player = (id: string): Actor => ({ id, host: false });
const PHASES: Phase[] = [
  'lobby',
  'night',
  'discovery',
  'discussion',
  'nomination',
  'defense',
  'voting',
  'dayReview',
  'ended',
];

/** An online table of five with a running timer, in one phase. */
function table(phase: Phase = 'discovery') {
  const g = newGame('PLACE', 'Storyteller');
  g.script = 'horrors';
  g.online = newOnline();
  g.players = Array.from({ length: 5 }, (_, i) => ({
    ...newPlayer(`Player ${i + 1}`, i + 1),
    id: `p${i + 1}`,
    role: i === 4 ? 'monster' : 'watchman',
    shown: i === 4 ? 'monster' : 'watchman',
  }));
  g.phase = phase;
  if (phase !== 'lobby') {
    g.night = g.day = 1;
    g.gameStartedAt = 1;
    g.deadline = 900_000;
    g.remaining = 900;
  }
  return g;
}
const send = (g: Game, who: string, command: Command, at: number) =>
  execute(
    g,
    who === 'host' ? host : player(who),
    { ...command, comms: { session: 's-' + who } },
    at,
  );
const go = (g: Game, online: boolean, at = 100) =>
  send(g, 'host', { action: 'setOnline', online }, at);
/** Everything a switch must leave as it is. */
function untouched(g: Game) {
  const { online: _, squareKept: __, log: ___, ...rest } = structuredClone(g);
  return rest;
}
const may = (g: Game, who: string, channel: string) =>
  channelAccess(g, who === 'host' ? host : player(who), channel, {
    session: 's-' + who,
  });

for (const phase of PHASES)
  void test(`in ${phase} the Storyteller switches both ways and only the conversations change`, () => {
    const g = table(phase);
    const transcript = g.online!.transcript;
    const before = untouched(g);

    go(g, false);
    assert.equal(g.online, undefined);
    assert.equal(view(g, player('p1'), 1, 100).online, null);
    assert.equal(may(g, 'p1', SQUARE).send, false);
    assert.equal(may(g, 'p1', SQUARE).history, false);
    assert.deepEqual(untouched(g), before);
    assert.deepEqual(
      [g.log.at(-1)!.text, g.log.at(-1)!.public],
      ['The Storyteller switched the table to in person.', true],
    );

    go(g, true, 200);
    assert.equal(g.online!.transcript, transcript);
    assert.equal(g.squareKept, undefined);
    assert.deepEqual(untouched(g), before);
    // The Square is closed at night alone, and to nobody but by the night.
    assert.equal(may(g, 'p1', SQUARE).send, phase !== 'night');
    assert.equal(
      view(g, player('p1'), 1, 200).online?.place,
      phase === 'night' ? 'none' : 'square',
    );
    assert.equal(g.log.length, 2);
  });

void test('in Discovery a switch to in person empties every house, and none of it comes back', () => {
  const g = table();
  send(g, 'p1', { action: 'enterOwnHouse' }, 10);
  send(g, 'p2', { action: 'enterOwnHouse' }, 11);
  const [first, second] = g.online!.houses.map((h) => h.id);
  send(g, 'p2', { action: 'lockHouse', locked: false }, 12);
  send(g, 'p3', { action: 'enterHouse', house: second }, 13);
  send(g, 'p4', { action: 'knockAtHouse', house: first }, 14);
  send(g, 'host', { action: 'enterHouse', house: first }, 15);
  g.ballots = [];
  const before = untouched(g);

  go(g, false);
  assert.deepEqual(untouched(g), before);
  for (const who of ['host', 'p1', 'p2', 'p3'])
    for (const house of [first, second])
      assert.deepEqual(
        [
          may(g, who, houseChannel(house)).send,
          may(g, who, houseChannel(house)).receive,
        ],
        [false, false],
      );
  for (const [who, command] of [
    ['p3', { action: 'enterOwnHouse' }],
    ['p1', { action: 'leaveHouse' }],
    ['host', { action: 'recallToSquare' }],
  ] as const)
    assert.throws(
      () => send(g, who, command, 101),
      /Online Play is off at this table/,
    );

  // Everyone is in the Square again; a house is opened anew.
  go(g, true, 200);
  assert.deepEqual(
    [g.online!.houses, g.online!.visits, g.online!.requests],
    [[], {}, undefined],
  );
  send(g, 'p1', { action: 'enterOwnHouse' }, 201);
  assert.notEqual(g.online!.houses[0].id, first);
});

void test('a restricted player stays restricted over a switch in the same game', () => {
  const g = table();
  send(
    g,
    'host',
    {
      action: 'restrictChat',
      player: 'p2',
      transcript: g.online!.transcript,
    },
    10,
  );
  go(g, false);
  go(g, true, 200);
  assert.equal(may(g, 'p2', SQUARE).send, false);
  assert.equal(may(g, 'p3', SQUARE).send, true);
});

void test('the same choice again changes nothing', () => {
  const g = table();
  const before = structuredClone(g);
  go(g, true);
  assert.deepEqual(g, before);
  go(g, false);
  const inPerson = structuredClone(g);
  go(g, false, 200);
  assert.deepEqual(g, inPerson);
});

void test('undo, rewind and the decision history know nothing of a switch', () => {
  const g = table('discussion');
  send(g, 'host', { action: 'pause' }, 50);
  const decisions = g.decisions?.length;
  go(g, false);
  assert.equal(g.history.length, 1);
  assert.equal(g.decisions?.length, decisions);
  send(g, 'host', { action: 'undo' }, 150);
  assert.equal(g.history.length, 0);
  assert.equal(g.online, undefined);

  // The other way round: the undone decision was made in person.
  send(g, 'host', { action: 'resume' }, 160);
  go(g, true, 170);
  const { transcript } = g.online!;
  send(g, 'host', { action: 'undo' }, 180);
  assert.equal(g.history.length, 0);
  assert.equal(g.online!.transcript, transcript);
  assert.equal(g.squareKept, undefined);
});

void test('the recap of a game that ended in person still names its Village Square', () => {
  const g = table('ended');
  const { transcript } = g.online!;
  go(g, false);
  assert.equal(recapOf(g, 200).square, transcript);
  returnToLobby(g, 300);
  assert.equal(g.recaps!.at(-1)!.square, transcript);
  // The next game at the table is in person too, and has a Square of its own.
  assert.equal(g.online, undefined);
  assert.equal(g.squareKept, undefined);
  go(g, true, 400);
  assert.notEqual(g.online!.transcript, transcript);
  // A table that was always in person has none.
  const always = table('ended');
  delete always.online;
  assert.equal('square' in recapOf(always, 1), false);
});

void test('the next game keeps an online table online', () => {
  const g = table('ended');
  go(g, false);
  go(g, true, 200);
  returnToLobby(g, 300);
  assert.ok(g.online);
});

void test('Online Play turned off by an admin leaves the same way back', () => {
  const g = table();
  const { transcript } = g.online!;
  assert.equal(closeOnline(g, 100), true);
  assert.equal(recapOf(g, 150).square, transcript);
  go(g, true, 200);
  assert.equal(g.online!.transcript, transcript);
});

void test('only the Storyteller of a table people run may switch it', () => {
  const g = table();
  assert.throws(
    () => send(g, 'p1', { action: 'setOnline', online: false }, 100),
    /Only the Storyteller can do that/,
  );
  assert.throws(
    () => send(g, 'host', { action: 'setOnline' }, 100),
    /Choose in person or online/,
  );
  assert.ok(g.online);

  const sandbox = table('lobby');
  delete sandbox.online;
  sandbox.sandbox = true;
  assert.throws(() => go(sandbox, true), /does not switch/);
  assert.equal(sandbox.online, undefined);

  const ai = table('lobby');
  ai.automatic = { organizer: 'p1', account: 'a' };
  assert.throws(() =>
    send(ai, 'p1', { action: 'setOnline', online: false }, 1),
  );
  assert.throws(() => go(ai, false));
  assert.ok(ai.online);
});

void test('a switch moves nothing another command is decided on, and is saved with the game', () => {
  const g = table('lobby');
  const decided = decidedOn(g);
  go(g, false);
  assert.equal(decidedOn(g), decided);
  assert.deepEqual(savedGameValue(g).squareKept, structuredClone(g.squareKept));
  // Nobody's view carries what a switch back needs.
  for (const who of [host, player('p1')])
    assert.equal(
      JSON.stringify(view(g, who, 1, 100)).includes(g.squareKept!.transcript),
      false,
    );
});

void test('a phone rings at 0:00 only while its table is in person', () => {
  const g = table('discussion');
  g.deadline = 1000;
  const rings = (at: number) =>
    alarmDeadline(view(g, player('p1'), 1, at)) !== null;
  assert.equal(rings(2000), false);
  go(g, false, 2000);
  assert.equal(rings(2001), true);
  go(g, true, 2002);
  assert.equal(rings(2003), false);
});
