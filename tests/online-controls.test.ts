// The Storyteller's controls over an Online Play table's conversations: an
// announcement to the whole table, the recall to the Village Square,
// closing one house, and restricting and restoring one player's chat.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  newOnline,
  newPlayer,
  type Actor,
  type Command,
  type Game,
} from '../lib/game/types.ts';
import {
  beginNight,
  execute,
  nightChoiceTask,
  tick,
} from '../lib/game/engine.ts';
import {
  channelAccess,
  endSessions,
  houseChannel,
  onlineView,
  SQUARE,
  type CommsContext,
} from '../lib/game/online.ts';
import { visibleMessages } from '../lib/game/feed.ts';
import { recapOf, returnToLobby } from '../lib/game/lobby.ts';
import { view } from '../lib/game/view.ts';
import type { TextMessage } from '../lib/game/online/text.ts';
import {
  announcements,
  chatRows,
  directoryNotice,
  feedEntries,
} from '../components/online/status.ts';

const host: Actor = { id: 'host', host: true };
const actor = (id: string): Actor =>
  id === 'host' ? host : { id, host: false };

/** An Online Play table in a timed Discovery: players p1 to pN. */
function table(count = 8) {
  const g = newGame('CONTROL', 'Storyteller');
  g.script = 'horrors';
  g.online = newOnline();
  g.players = Array.from({ length: count }, (_, i) => ({
    ...newPlayer(`Player ${i + 1}`, i + 1),
    id: `p${i + 1}`,
    role: 'vigilante',
    shown: 'vigilante',
  }));
  g.phase = 'discovery';
  g.night = g.day = 1;
  g.gameStartedAt = 1;
  g.deadline = 900_000;
  g.remaining = 900;
  return g;
}

/** One command from a seat on its usual connection (`s-<seat>`). */
const send = (
  g: Game,
  who: string,
  command: Command,
  at: number,
  context: CommsContext = { session: 's-' + who },
) => execute(g, actor(who), { ...command, comms: context }, at);

/** A control as the Storyteller's client sends it: naming the game. */
const control = (
  g: Game,
  command: Command,
  at: number,
  who = 'host',
  context?: CommsContext,
) =>
  send(g, who, { transcript: g.online!.transcript, ...command }, at, context);

const seats = (g: Game) => [
  'host',
  ...g.players.filter((p) => !p.departed).map((p) => p.id),
];
const houseOf = (g: Game, owner: string) =>
  g.online!.houses.find((h) => h.owner === owner)!;
const request = (g: Game, player: string, owner: string) =>
  g.online!.requests?.find((r) => r.player === player && r.owner === owner);
const directory = (g: Game, who: string, at: number) =>
  onlineView(g, actor(who), at)!.directory!;
/** What a seat may do in a conversation on its usual connection. */
const access = (g: Game, who: string, channel: string, session = 's-' + who) =>
  channelAccess(g, actor(who), channel, { session });
const sessionsBut = (g: Game, ...lost: string[]) =>
  new Set(
    seats(g)
      .filter((s) => !lost.includes(s))
      .map((s) => 's-' + s),
  );

/**
 * Three houses at once. Player 1's, locked: Player 2 inside by invitation,
 * Player 6 invited and not yet answering, Player 8 turned away a moment ago.
 * Player 3's, locked: Player 4 let in after a knock, Player 7 knocking.
 * Player 5's, unlocked: the Storyteller visiting. Player 8 in the Square.
 */
function scene() {
  const g = table();
  send(g, 'p1', { action: 'enterOwnHouse' }, 10);
  send(g, 'p1', { action: 'inviteToHouse', players: ['p2', 'p6'] }, 11);
  send(
    g,
    'p2',
    {
      action: 'answerInvite',
      request: request(g, 'p2', 'p1')!.id,
      accept: true,
    },
    12,
  );
  send(g, 'p8', { action: 'knockAtHouse', house: houseOf(g, 'p1').id }, 13);
  send(
    g,
    'p1',
    {
      action: 'answerKnock',
      request: request(g, 'p8', 'p1')!.id,
      accept: false,
    },
    14,
  );
  send(g, 'p3', { action: 'enterOwnHouse' }, 15);
  send(g, 'p4', { action: 'knockAtHouse', house: houseOf(g, 'p3').id }, 16);
  send(
    g,
    'p3',
    {
      action: 'answerKnock',
      request: request(g, 'p4', 'p3')!.id,
      accept: true,
    },
    17,
  );
  send(g, 'p7', { action: 'knockAtHouse', house: houseOf(g, 'p3').id }, 18);
  send(g, 'p5', { action: 'enterOwnHouse' }, 19);
  send(g, 'p5', { action: 'lockHouse', locked: false }, 20);
  send(g, 'host', { action: 'enterHouse', house: houseOf(g, 'p5').id }, 21);
  assert.deepEqual(Object.keys(g.online!.visits).sort(), [
    'host',
    'p1',
    'p2',
    'p3',
    'p4',
    'p5',
  ]);
  assert.equal(g.online!.requests!.length, 2);
  assert.equal(g.online!.cooldowns!.length, 1);
  return g;
}

/** Everything about the game that a control must leave alone. */
const play = (g: Game) =>
  JSON.stringify({
    phase: g.phase,
    day: g.day,
    night: g.night,
    deadline: g.deadline,
    remaining: g.remaining,
    history: g.history.length,
    log: g.log.length,
    messages: g.messages.length,
    players: g.players,
  });

const CONTROLS: Command[] = [
  { action: 'recallToSquare' },
  { action: 'reopenHouses' },
  { action: 'closeHouse', house: '' },
  { action: 'restrictChat', player: 'p8' },
  { action: 'unrestrictChat', player: 'p8' },
];

void test('an announcement reaches every seat wherever its conversation is, outside every channel, and gives the Storyteller nothing back', () => {
  const g = scene();
  const before = structuredClone(g.online);
  execute(
    g,
    host,
    { action: 'chat', to: 'all', text: 'Two minutes left.' },
    30,
  );
  // Nobody moved and the Storyteller joined nothing: who is where is as it
  // was, and holds no words.
  assert.deepEqual(g.online, before);
  assert.equal(JSON.stringify(g.online).includes('Two minutes'), false);
  for (const who of seats(g)) {
    const notes = announcements(view(g, actor(who), 1, 31).messages);
    assert.deepEqual(
      notes.map((n) => n.text),
      ['Two minutes left.'],
      `${who} reads the announcement`,
    );
  }
  // The Storyteller hears the one house they are visibly in and no other.
  for (const house of g.online!.houses) {
    const visiting = house.owner === 'p5';
    assert.equal(access(g, 'host', houseChannel(house.id)).receive, visiting);
    for (const who of seats(g))
      assert.equal(
        directory(g, who, 31)
          .houses.find((h) => h.id === house.id)!
          .occupants.some((o) => o.storyteller),
        visiting,
        `${who} sees where the Storyteller is`,
      );
  }
  // A player cannot make one: their message to "all" goes to the
  // Storyteller alone, in their own name.
  execute(
    g,
    actor('p8'),
    { action: 'chat', to: 'all', text: 'Everyone out!' },
    32,
  );
  const forged = g.messages.at(-1)!;
  assert.deepEqual([forged.from, forged.to], ['p8', 'host']);
  for (const who of seats(g)) {
    const seen = visibleMessages(g, actor(who));
    assert.equal(
      seen.some((m) => m.text === 'Everyone out!'),
      who === 'p8' || who === 'host',
    );
    assert.equal(announcements(seen).length, 1);
  }
  // At night the Storyteller still announces, and no player speaks.
  g.phase = 'night';
  execute(g, host, { action: 'chat', to: 'all', text: 'Sleep well.' }, 40);
  for (const who of seats(g)) {
    assert.deepEqual(
      announcements(visibleMessages(g, actor(who))).map((n) => n.text),
      ['Two minutes left.', 'Sleep well.'],
    );
    assert.equal(access(g, who, SQUARE).send, false);
  }
});

void test('a conversation’s log shows announcements among what was said, by time, and never ahead of text not yet loaded', () => {
  const said = [
    { id: 'm1', seq: 1, from: 'p1', text: 'a', at: 10 },
    { id: 'm2', seq: 2, from: 'p2', text: 'b', at: 30 },
  ] satisfies TextMessage[];
  const notes = [
    { id: 'n0', text: 'early', at: 5 },
    { id: 'n1', text: 'between', at: 20 },
    { id: 'n2', text: 'same instant', at: 30 },
    { id: 'n3', text: 'late', at: 40 },
  ];
  const keys = (...args: Parameters<typeof feedEntries>) =>
    feedEntries(...args).map((entry) => entry.key);
  assert.deepEqual(keys(said, notes), [
    'a:n0',
    'm:m1',
    'a:n1',
    'm:m2',
    'a:n2',
    'a:n3',
  ]);
  // Earlier text remains to be loaded: an older announcement waits with it.
  assert.deepEqual(keys(said, notes, true), [
    'm:m1',
    'a:n1',
    'm:m2',
    'a:n2',
    'a:n3',
  ]);
  // A house, where nothing was said yet, still shows the table's.
  assert.equal(keys([], notes).length, 4);
  assert.deepEqual(keys(said, []), ['m:m1', 'm:m2']);
  // Only what the Storyteller sent to everyone is an announcement.
  assert.deepEqual(
    announcements([
      { id: '1', from: 'host', to: 'all', text: 'yes', at: 1, kind: 'chat' },
      { id: '2', from: 'host', to: 'p1', text: 'no', at: 2, kind: 'chat' },
      { id: '3', from: 'p1', to: 'host', text: 'no', at: 3, kind: 'chat' },
      { id: '4', from: 'system', to: 'all', text: 'no', at: 4, kind: 'info' },
      {
        id: '5',
        from: 'host',
        to: 'all',
        text: 'no',
        at: 5,
        kind: 'correction',
      },
    ]),
    [{ id: '1', text: 'yes', at: 1 }],
  );
});

void test('closing one house ends it with its visits, held places and requests, tells its people why, and leaves every other house as it was', () => {
  const g = scene();
  // Player 2's connection is lost: their place in Player 1's house is held.
  endSessions(g, sessionsBut(g, 'p2'), 22);
  assert.equal(g.online!.reserved!.p2.house, houseOf(g, 'p1').id);
  const closed = houseOf(g, 'p1').id;
  const invitation = request(g, 'p6', 'p1')!.id;
  const others = JSON.stringify(
    g.online!.houses.filter((h) => h.owner !== 'p1'),
  );
  const otherVisits = JSON.stringify(
    Object.entries(g.online!.visits).filter(([seat]) => seat !== 'p1'),
  );
  const knock = JSON.stringify(request(g, 'p7', 'p3'));
  const before = play(g);
  const summary = control(g, { action: 'closeHouse', house: closed }, 23);
  assert.match(summary, /Player 1’s house is closed/);
  assert.equal(play(g), before, 'the game itself did not move');
  // The house is gone with its visit, its held place, its invitation and
  // its cooldown; the other two are exactly as they were.
  assert.equal(
    g.online!.houses.some((h) => h.id === closed),
    false,
  );
  assert.equal(g.online!.visits.p1, undefined);
  assert.equal(g.online!.reserved, undefined);
  assert.equal(request(g, 'p6', 'p1'), undefined);
  assert.equal(g.online!.cooldowns, undefined);
  assert.equal(JSON.stringify(g.online!.houses), others);
  assert.equal(JSON.stringify(Object.entries(g.online!.visits)), otherVisits);
  assert.equal(JSON.stringify(request(g, 'p7', 'p3')), knock);
  for (const who of seats(g)) {
    const seen = onlineView(g, actor(who), 24)!;
    assert.deepEqual(seen.directory!.square.map((s) => s.id).sort(), [
      'p1',
      'p2',
      'p6',
      'p7',
      'p8',
    ]);
    // Those who were inside are told whose house was closed; nobody else.
    const told = who === 'p1' || who === 'p2';
    assert.equal(seen.directory!.closed?.id, told ? 'p1' : undefined, who);
    assert.equal(
      directoryNotice(seen, who, who === 'host'),
      who === 'p1'
        ? 'The Storyteller closed your house. You are in the Village Square, and you can open a house again.'
        : who === 'p2'
          ? 'The Storyteller closed Player 1’s house. You are in the Village Square.'
          : '',
    );
    // Nothing of the closed house is left to read, hear or enter.
    for (const session of ['s-' + who, undefined])
      assert.deepEqual(
        channelAccess(g, actor(who), houseChannel(closed), { session }),
        {
          join: false,
          receive: false,
          send: false,
          history: false,
          control: false,
        },
      );
  }
  // Nothing old opens it again: the invitation, the held place, the door.
  assert.throws(
    () =>
      send(
        g,
        'p6',
        { action: 'answerInvite', request: invitation, accept: true },
        25,
      ),
    /invitation is no longer open/,
  );
  assert.throws(
    () =>
      send(g, 'p2', { action: 'returnToHouse' }, 25, { session: 's-p2-new' }),
    /no longer held/,
  );
  assert.throws(
    () => send(g, 'p2', { action: 'enterHouse', house: closed }, 25),
    /house has closed/,
  );
  assert.throws(
    () => control(g, { action: 'closeHouse', house: closed }, 25),
    /house has closed/,
  );
  // The owner opens a house again as any player can: another house, empty
  // of everyone and everything from before. The note goes when they move.
  send(g, 'p1', { action: 'enterOwnHouse' }, 26);
  const again = houseOf(g, 'p1');
  assert.notEqual(again.id, closed);
  assert.deepEqual(
    directory(g, 'p3', 27)
      .houses.find((h) => h.id === again.id)!
      .occupants.map((o) => o.id),
    ['p1'],
  );
  assert.equal(directory(g, 'p1', 27).closed, undefined);
  assert.equal(directory(g, 'p2', 27).closed?.id, 'p1');
  // The Storyteller can close the house they are visiting, and is then in
  // the Square with everyone who was inside.
  control(g, { action: 'closeHouse', house: houseOf(g, 'p5').id }, 28);
  assert.equal(g.online!.visits.host, undefined);
  assert.equal(g.online!.visits.p5, undefined);
  assert.equal(directory(g, 'host', 29).closed, undefined);
  assert.equal(directory(g, 'p5', 29).closed?.id, 'p5');
});

void test('a recall ends every house, visit, held place, invitation, knock and cooldown without moving the phase or its timer, and no house opens until the Storyteller says so', () => {
  const g = scene();
  endSessions(g, sessionsBut(g, 'p4'), 22);
  const old = {
    house: houseOf(g, 'p1').id,
    open: houseOf(g, 'p5').id,
    invitation: request(g, 'p6', 'p1')!.id,
    knock: request(g, 'p7', 'p3')!.id,
  };
  const before = play(g);
  const summary = control(g, { action: 'recallToSquare' }, 23);
  assert.match(summary, /Everyone is in the Village Square/);
  assert.equal(play(g), before, 'the phase and its timer did not move');
  const online = g.online!;
  assert.deepEqual(online.houses, []);
  assert.deepEqual(online.visits, {});
  for (const key of ['reserved', 'requests', 'cooldowns', 'closed'] as const)
    assert.equal(online[key], undefined, key);
  assert.equal(online.recalled, true);
  // The clock runs on and ends Discovery when it would have.
  assert.equal(tick(g, 24), false);
  assert.equal(g.deadline, 900_000);
  for (const who of seats(g)) {
    const seen = onlineView(g, actor(who), 24)!;
    assert.equal(seen.place, 'square');
    assert.equal(seen.visit, null);
    assert.equal(seen.directory!.recalled, true);
    assert.deepEqual(seen.directory!.houses, []);
    assert.equal(seen.directory!.square.length, 9);
    assert.match(
      directoryNotice(seen, who, who === 'host'),
      who === 'host'
        ? /^You called everyone to the Village Square/
        : /^The Storyteller has called everyone to the Village Square/,
    );
    // Everyone reads and speaks in the Square again.
    assert.equal(access(g, who, SQUARE).send, true);
  }
  // While it lasts no house is opened, entered or returned to, and no old
  // invitation or knock is answered, by anyone on any connection.
  const attempts: [string, Command][] = [
    ['p1', { action: 'enterOwnHouse' }],
    ['p8', { action: 'enterOwnHouse' }],
    ['p2', { action: 'enterHouse', house: old.house }],
    ['p8', { action: 'enterHouse', house: old.open }],
    ['host', { action: 'enterHouse', house: old.open }],
    ['p4', { action: 'returnToHouse' }],
    ['p6', { action: 'answerInvite', request: old.invitation, accept: true }],
    ['p3', { action: 'answerKnock', request: old.knock, accept: true }],
    ['p7', { action: 'knockAtHouse', house: old.house }],
    ['p1', { action: 'inviteToHouse', players: ['p2'] }],
  ];
  for (const [who, command] of attempts)
    for (const session of ['s-' + who, 's-' + who + '-new'])
      assert.throws(
        () => send(g, who, command, 25, { session }),
        /called everyone to the Village Square/,
        `${who} ${command.action}`,
      );
  assert.deepEqual(online.houses, []);
  assert.deepEqual(online.visits, {});
  // Calling again changes nothing; opening the houses brings nothing back.
  control(g, { action: 'recallToSquare' }, 26);
  assert.match(control(g, { action: 'reopenHouses' }, 27), /open again/);
  assert.equal(online.recalled, undefined);
  assert.equal(directory(g, 'p1', 28).recalled, undefined);
  assert.deepEqual(online.houses, []);
  assert.throws(
    () =>
      send(
        g,
        'p6',
        { action: 'answerInvite', request: old.invitation, accept: true },
        28,
      ),
    /invitation is no longer open/,
  );
  assert.throws(
    () =>
      send(g, 'p4', { action: 'returnToHouse' }, 28, { session: 's-p4-new' }),
    /no longer held/,
  );
  assert.throws(
    () => send(g, 'p2', { action: 'enterHouse', house: old.house }, 28),
    /house has closed/,
  );
  // A house opened now is a new one, and the Storyteller's entry into it
  // is listed for everyone as before.
  send(g, 'p1', { action: 'enterOwnHouse' }, 29);
  assert.notEqual(houseOf(g, 'p1').id, old.house);
  send(g, 'host', { action: 'enterHouse', house: houseOf(g, 'p1').id }, 30);
  for (const who of seats(g))
    assert.deepEqual(
      directory(g, who, 31).houses[0].occupants.map((o) => [
        o.id,
        o.storyteller,
      ]),
      [
        ['p1', false],
        ['host', true],
      ],
    );
});

void test('a recall lasts until the Storyteller opens the houses, Discovery ends or a decision is undone', () => {
  const ways: [string, (g: Game) => void][] = [
    ['the timer', (g) => void tick(g, 900_000)],
    [
      'the Storyteller moving on',
      (g) => void execute(g, host, { action: 'advance' }, 200),
    ],
    [
      'an undo',
      (g) => {
        execute(g, host, { action: 'extend', seconds: 30 }, 90);
        control(g, { action: 'recallToSquare' }, 95);
        execute(g, host, { action: 'undo' }, 200);
      },
    ],
  ];
  for (const [name, leave] of ways) {
    const g = scene();
    control(g, { action: 'recallToSquare' }, 50);
    // Time passing and other commands keep the houses shut.
    tick(g, 60);
    execute(g, host, { action: 'chat', to: 'p1', text: 'A word.' }, 61);
    assert.equal(g.online!.recalled, true, name);
    leave(g);
    assert.equal(g.online!.recalled, undefined, name);
    assert.deepEqual(g.online!.houses, [], name);
    if (g.phase !== 'discovery') {
      // Outside Discovery there is no recall to make or to end.
      for (const action of ['recallToSquare', 'reopenHouses'])
        assert.throws(
          () => control(g, { action }, 201),
          /only during Discovery/,
          name,
        );
      continue;
    }
    send(g, 'p1', { action: 'enterOwnHouse' }, 201);
    assert.equal(g.online!.houses.length, 1, name);
  }
  // Whatever put a house on a recalled table, settling takes it away.
  const g = scene();
  const kept = structuredClone(g.online!);
  control(g, { action: 'recallToSquare' }, 50);
  Object.assign(g.online!, kept, { recalled: true });
  tick(g, 51);
  assert.deepEqual(g.online!.houses, []);
  assert.deepEqual(g.online!.visits, {});
  assert.equal(g.online!.requests, undefined);
});

void test('a restricted player reads and cannot write, wherever they go and however they connect, and still messages the Storyteller and votes', () => {
  const g = scene();
  const before = play(g);
  control(g, { action: 'restrictChat', player: 'p2' }, 30);
  // Restricting twice is the same restriction.
  control(g, { action: 'restrictChat', player: 'p2' }, 30);
  assert.deepEqual(g.online!.restricted, ['p2']);
  assert.equal(play(g), before);
  const speaks = (who: string, channel: string, session?: string) =>
    access(g, who, channel, session).send;
  const reads = (who: string, channel: string, session?: string) =>
    access(g, who, channel, session).receive;
  // In the house they are in: reads, cannot write. Player 1 beside them can.
  const first = houseChannel(houseOf(g, 'p1').id);
  assert.deepEqual([reads('p2', first), speaks('p2', first)], [true, false]);
  assert.deepEqual([reads('p1', first), speaks('p1', first)], [true, true]);
  // Moving: back to the Square, into another house, into their own.
  send(g, 'p2', { action: 'leaveHouse' }, 31);
  assert.deepEqual([reads('p2', SQUARE), speaks('p2', SQUARE)], [true, false]);
  assert.equal(access(g, 'p2', SQUARE).history, true);
  send(g, 'p2', { action: 'enterHouse', house: houseOf(g, 'p5').id }, 32);
  const open = houseChannel(houseOf(g, 'p5').id);
  assert.deepEqual([reads('p2', open), speaks('p2', open)], [true, false]);
  send(g, 'p2', { action: 'enterOwnHouse' }, 33);
  const own = houseChannel(houseOf(g, 'p2').id);
  assert.deepEqual([reads('p2', own), speaks('p2', own)], [true, false]);
  // Another tab or device of the seat: not in the house, and cannot write.
  assert.deepEqual(
    [reads('p2', own, 's-p2-tab'), speaks('p2', own, 's-p2-tab')],
    [false, false],
  );
  // Reconnecting: the place is held, then taken up on a new connection.
  endSessions(g, sessionsBut(g, 'p2'), 34);
  assert.equal(speaks('p2', own), false);
  send(g, 'p2', { action: 'returnToHouse' }, 35, { session: 's-p2-new' });
  assert.deepEqual(
    [reads('p2', own, 's-p2-new'), speaks('p2', own, 's-p2-new')],
    [true, false],
  );
  // Taking the house over from another tab changes nothing either.
  send(g, 'p2', { action: 'enterHouse', house: houseOf(g, 'p2').id }, 36, {
    session: 's-p2-tab',
  });
  assert.equal(speaks('p2', own, 's-p2-tab'), false);
  // The restricted player is told; the Storyteller sees the list with the
  // way to lift it; no other seat's view says who is restricted.
  for (const who of seats(g)) {
    const seen = view(g, actor(who), 1, 37).online!;
    assert.equal(seen.restricted, who === 'p2', who);
    assert.deepEqual(
      seen.control,
      who === 'host'
        ? { restricted: [{ id: 'p2', name: 'Player 2' }] }
        : undefined,
      who,
    );
    if (who !== 'host' && who !== 'p2')
      assert.equal(JSON.stringify(seen).includes('"restricted":true'), false);
  }
  // An admin observer of the Storyteller's view gets no control either.
  assert.equal(
    onlineView(g, { id: 'host', host: true, observer: true }, 37)!.control,
    undefined,
  );
  // Leaving Discovery, a new day and an undone decision keep it.
  execute(g, host, { action: 'extend', seconds: 30 }, 38);
  execute(g, host, { action: 'undo' }, 39);
  assert.deepEqual(g.online!.restricted, ['p2']);
  g.phase = 'nomination';
  g.remaining = 120;
  g.deadline = null;
  execute(g, actor('p1'), { action: 'nominate', target: 'p3' }, 40);
  assert.equal(speaks('p2', SQUARE), false);
  assert.equal(speaks('p1', SQUARE), true);
  // What is not ordinary chat stays: a vote, and a word with the
  // Storyteller in both directions.
  g.phase = 'voting';
  g.deadline = 100_000;
  g.remaining = 60;
  execute(g, actor('p2'), { action: 'vote', yes: true }, 41);
  assert.equal(g.active?.votes.p2, true);
  execute(g, actor('p2'), { action: 'chat', to: 'host', text: 'Why?' }, 42);
  execute(g, host, { action: 'chat', to: 'p2', text: 'Be kind.' }, 43);
  assert.deepEqual(
    visibleMessages(g, actor('p2'))
      .filter((m) => m.kind === 'chat')
      .map((m) => m.text),
    ['Why?', 'Be kind.'],
  );
  // Lifted: the player writes again at once. Lifting twice is harmless.
  assert.match(
    control(g, { action: 'unrestrictChat', player: 'p2' }, 44),
    /Player 2 can write again/,
  );
  control(g, { action: 'unrestrictChat', player: 'p2' }, 44);
  assert.equal(g.online!.restricted, undefined);
  assert.equal(speaks('p2', SQUARE), true);
  assert.deepEqual(view(g, host, 1, 45).online!.control, { restricted: [] });
  // Restricting needs a player at the table; the Storyteller is not one.
  for (const player of ['host', 'nobody', '', undefined, 7])
    assert.throws(
      () => control(g, { action: 'restrictChat', player }, 46),
      /Choose a player at the table/,
    );
  // A restriction ends with the game: the next one starts without it.
  control(g, { action: 'restrictChat', player: 'p2' }, 47);
  g.players[2].departed = true;
  control(g, { action: 'restrictChat', player: 'p4' }, 47);
  // A player who left stays on the Storyteller's list, where it can be lifted.
  assert.deepEqual(
    chatRows(g.players, view(g, host, 1, 48).online!.control!.restricted)
      .filter((row) => row.restricted)
      .map((row) => row.id),
    ['p2', 'p4'],
  );
  g.players[1].departed = true;
  assert.deepEqual(
    chatRows(g.players, view(g, host, 1, 48).online!.control!.restricted).map(
      (row) => [row.id, row.restricted],
    ),
    [
      ['p1', false],
      ['p2', true],
      ['p4', true],
      ['p5', false],
      ['p6', false],
      ['p7', false],
      ['p8', false],
    ],
  );
  control(g, { action: 'unrestrictChat', player: 'p2' }, 49);
  assert.deepEqual(g.online!.restricted, ['p4']);
  g.phase = 'ended';
  returnToLobby(g, 50);
  assert.equal(g.online!.restricted, undefined);
});

void test('a restricted player still makes their night choice', () => {
  const g = newGame('CHOICE', 'Storyteller');
  g.online = newOnline();
  g.players = ['basilisk', 'detective', 'doctor', 'watchman', 'monster'].map(
    (r, i) => ({ ...newPlayer('Player ' + (i + 1), i + 1), role: r, shown: r }),
  );
  const chooser = g.players[0];
  beginNight(g, 2);
  control(g, { action: 'restrictChat', player: chooser.id }, 2);
  assert.equal(access(g, chooser.id, SQUARE).send, false);
  const task = nightChoiceTask(g, chooser.id)!;
  execute(
    g,
    actor(chooser.id),
    {
      action: 'nightChoice',
      task: task.key,
      round: task.round,
      target: g.players[3].id,
    },
    3,
  );
  assert.equal(g.nightChoices![task.key].target, g.players[3].id);
  // At night the Storyteller still restricts and lifts.
  control(g, { action: 'restrictChat', player: g.players[1].id }, 4);
  control(g, { action: 'unrestrictChat', player: chooser.id }, 5);
  assert.deepEqual(g.online!.restricted, [g.players[1].id]);
});

void test('only the Storyteller runs a control: a player, a house owner, an observer and a forged command change nothing', () => {
  const g = scene();
  const house = houseOf(g, 'p3').id;
  const commands = CONTROLS.map((c) =>
    c.action === 'closeHouse' ? { ...c, house } : c,
  );
  g.online!.restricted = ['p8'];
  const before = JSON.stringify(g);
  const forgers: [string, Actor, CommsContext | undefined][] = [
    ['a player in the Square', actor('p8'), { session: 's-p8' }],
    ['an owner inside their house', actor('p3'), { session: 's-p3' }],
    ['a guest inside a house', actor('p4'), { session: 's-p4' }],
    ['a restricted player', actor('p8'), undefined],
    ['an observer of a seat', { id: 'p1', host: false, observer: true }, {}],
    [
      'an observer of the Storyteller’s view',
      { id: 'host', host: true, observer: true },
      { session: 's-host' },
    ],
  ];
  for (const [name, who, comms] of forgers)
    for (const command of commands)
      for (const extra of [
        {},
        // Fields a client might add to look like the Storyteller.
        { host: true, storyteller: true, control: true, actor: 'host' },
      ]) {
        assert.throws(
          () =>
            execute(
              g,
              who,
              {
                ...command,
                ...extra,
                transcript: g.online!.transcript,
                comms,
              },
              40,
            ),
          /Only the Storyteller can do that/,
          `${name}: ${command.action}`,
        );
        assert.equal(JSON.stringify(g), before, `${name}: ${command.action}`);
      }
  // A player who left the table has no seat to act from at all.
  g.players[7].departed = true;
  assert.throws(
    () => control(g, { action: 'recallToSquare' }, 41, 'p8'),
    /no longer available/,
  );
  // A table played in person has no such controls.
  const plain = table();
  delete plain.online;
  for (const command of commands)
    assert.throws(
      () => execute(plain, host, command, 42),
      /Online Play is off/,
    );
});

void test('a control names the game it was made in and the house it closes: one left over from before changes nothing', () => {
  const g = scene();
  const house = houseOf(g, 'p3').id;
  const commands = CONTROLS.map((c) =>
    c.action === 'closeHouse' ? { ...c, house } : c,
  );
  const before = JSON.stringify(g);
  for (const command of commands)
    for (const transcript of [undefined, '', 'an-earlier-game', 7]) {
      assert.throws(
        () => send(g, 'host', { ...command, transcript }, 40),
        /belongs to an earlier game/,
        command.action,
      );
      assert.equal(JSON.stringify(g), before);
    }
  // The table returns to the lobby and plays again: a control the old
  // screen still offers is for the game that is over.
  const earlier = g.online!.transcript;
  control(g, { action: 'restrictChat', player: 'p8' }, 41);
  g.phase = 'ended';
  returnToLobby(g, 42);
  assert.notEqual(g.online!.transcript, earlier);
  for (const command of commands)
    assert.throws(
      () => send(g, 'host', { ...command, transcript: earlier }, 43),
      /belongs to an earlier game/,
    );
  assert.equal(g.online!.restricted, undefined);
  // In the lobby a player who leaves and joins again is a new seat, so a
  // restriction there would hold nobody: it is refused, with what to do.
  g.phase = 'lobby';
  assert.throws(
    () => control(g, { action: 'restrictChat', player: 'p1' }, 43),
    /once the game has started/,
  );
  assert.equal(g.online!.restricted, undefined);
  // Outside Discovery there are no houses to recall or close; a player's
  // chat is restricted and restored in every phase of a game.
  for (const phase of [
    'night',
    'discussion',
    'nomination',
    'voting',
    'ended',
  ] as const) {
    g.phase = phase;
    for (const action of ['recallToSquare', 'reopenHouses', 'closeHouse'])
      assert.throws(
        () => control(g, { action, house }, 44),
        /only during Discovery/,
        `${action} in ${phase}`,
      );
    control(g, { action: 'restrictChat', player: 'p1' }, 44);
    assert.deepEqual(g.online!.restricted, ['p1'], phase);
    control(g, { action: 'unrestrictChat', player: 'p1' }, 44);
    assert.equal(g.online!.restricted, undefined, phase);
  }
});

void test('the Storyteller keeps the controls inside a house, with a held place, on any connection and over HTTP', () => {
  for (const context of [
    { session: 's-host' },
    { session: 's-host-new' },
    {},
    undefined,
  ]) {
    // Visiting a house.
    let g = scene();
    assert.equal(access(g, 'host', SQUARE).join, false);
    assert.equal(channelAccess(g, host, SQUARE, context).control, true);
    control(g, { action: 'restrictChat', player: 'p1' }, 40, 'host', context);
    control(g, { action: 'recallToSquare' }, 41, 'host', context);
    assert.deepEqual(g.online!.visits, {});
    assert.deepEqual(g.online!.restricted, ['p1']);
    // With the place held after the Storyteller's own connection dropped.
    g = scene();
    endSessions(g, sessionsBut(g, 'host'), 40);
    assert.ok(g.online!.reserved?.host);
    control(
      g,
      { action: 'closeHouse', house: houseOf(g, 'p1').id },
      41,
      'host',
      context,
    );
    assert.equal(g.online!.visits.p1, undefined);
    assert.ok(g.online!.reserved?.host, 'the Storyteller’s own place is kept');
  }
});

void test('a control is not a game decision: no snapshot, log line, message or recap entry, and nothing of it in another seat’s view', () => {
  const g = scene();
  const before = play(g);
  const house = houseOf(g, 'p3').id;
  control(g, { action: 'restrictChat', player: 'p8' }, 40);
  control(g, { action: 'closeHouse', house }, 41);
  control(g, { action: 'recallToSquare' }, 42);
  control(g, { action: 'reopenHouses' }, 43);
  assert.equal(play(g), before);
  const recap = JSON.stringify(recapOf(g, 44));
  for (const word of ['restricted', 'recalled', 'closed', house])
    assert.equal(recap.includes(word), false, word);
  // The Storyteller's own view holds who is restricted, never a house's words
  // or a way into one: only the list.
  assert.deepEqual(Object.keys(view(g, host, 1, 44).online!.control!), [
    'restricted',
  ]);
});
