// Discovery houses: the directory, locks, invitations, knocks, removal,
// owner succession, the Storyteller's visible entry and the place held for
// a lost connection, as interleavings of commands on one table.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  newOnline,
  newPlayer,
  type Actor,
  type Command,
  type Game,
  type HouseVisit,
} from '../lib/game/types.ts';
import { execute, nextDeadline, tick } from '../lib/game/engine.ts';
import {
  channelAccess,
  endSessions,
  houseChannel,
  onlineView,
  REQUEST_COOLDOWN_MS,
  REQUEST_MS,
  RESERVE_MS,
  SQUARE,
  type CommsContext,
} from '../lib/game/online.ts';
import { view } from '../lib/game/view.ts';
import { answerableKnocks } from '../components/online/status.ts';

const host: Actor = { id: 'host', host: true };
const actor = (id: string): Actor =>
  id === 'host' ? host : { id, host: false };

/** An Online Play table in Discovery: players p1 to pN, named Player 1 to N. */
function table(count = 6) {
  const g = newGame('HOUSES', 'Storyteller');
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
  return g;
}

/**
 * One command from a seat, on its usual connection (`s-<seat>`) unless
 * another context is given, as the table object states it.
 */
const send = (
  g: Game,
  who: string,
  command: Command,
  at: number,
  context: CommsContext = { session: 's-' + who },
) => execute(g, actor(who), { ...command, comms: context }, at);

const seats = (g: Game) => [
  'host',
  ...g.players.filter((p) => !p.departed).map((p) => p.id),
];
const directory = (g: Game, who: string, at: number) =>
  onlineView(g, actor(who), at)!.directory!;
/** A seat's visit, if it is in a house. */
const visit = (g: Game, seat: string): HouseVisit | undefined =>
  g.online!.visits[seat];
const houseOf = (g: Game, owner: string) =>
  g.online!.houses.find((h) => h.owner === owner)!;
const inside = (g: Game, owner: string) =>
  Object.entries(g.online!.visits)
    .filter(([, visit]) => visit.house === houseOf(g, owner)?.id)
    .map(([seat]) => seat)
    .sort();
const request = (g: Game, player: string, owner: string) =>
  g.online!.requests?.find((r) => r.player === player && r.owner === owner);
const hears = (g: Game, who: string, house: string) =>
  channelAccess(g, actor(who), houseChannel(house), {
    session: g.online!.visits[who]?.session,
  }).receive;

/** What must hold after every change, whatever made it. */
function check(g: Game, at: number) {
  const online = g.online!;
  const all = seats(g);
  const held = online.reserved ?? {};
  for (const house of online.houses) {
    assert.notEqual(house.owner, 'host', 'the Storyteller owns no house');
    assert.equal(
      (online.visits[house.owner] ?? held[house.owner])?.house,
      house.id,
      'a house has its owner inside, or their place held',
    );
  }
  assert.notDeepEqual(online.reserved, {}, 'no empty list of held places');
  for (const [seat, hold] of Object.entries(held)) {
    assert.ok(all.includes(seat), 'only seats at the table have a place held');
    assert.ok(
      online.houses.some((h) => h.id === hold.house),
      'a held place is in an open house',
    );
    assert.equal(online.visits[seat], undefined, 'inside or held, never both');
    assert.ok(hold.until > at, 'a held place has not run out');
    assert.equal(hold.until - hold.at, RESERVE_MS, 'held for 30 seconds');
    // A held seat hears nothing and reads nothing, on any connection, and
    // holds no door. The table's controls stay the Storyteller's.
    for (const session of [hold.session, 's-' + seat, undefined])
      for (const channel of [houseChannel(hold.house), SQUARE]) {
        const access = channelAccess(g, actor(seat), channel, { session });
        assert.deepEqual(
          [access.receive, access.send, access.history, access.control],
          [false, false, false, seat === 'host' && channel === SQUARE],
          `${seat} held, in ${channel}`,
        );
      }
  }
  assert.equal(
    new Set(online.houses.map((h) => h.owner)).size,
    online.houses.length,
    'a player owns one house',
  );
  for (const [seat, visit] of Object.entries(online.visits)) {
    assert.ok(all.includes(seat), 'only seats at the table visit');
    assert.ok(
      online.houses.some((h) => h.id === visit.house),
      'a visit is to an open house',
    );
  }
  assert.equal(
    new Set(Object.values(online.visits).map((v) => v.id)).size,
    Object.keys(online.visits).length,
    'every visit is its own',
  );
  for (const r of online.requests ?? []) {
    const house = online.houses.find((h) => h.id === r.house);
    assert.ok(house, 'a request is for an open house');
    assert.equal(house.owner, r.owner, 'a request is with the current owner');
    assert.notEqual(online.visits[r.player]?.house, r.house);
    assert.ok(r.expires > at, 'a request has not expired');
  }
  const pairs = (online.requests ?? []).map((r) => r.house + ':' + r.player);
  assert.equal(new Set(pairs).size, pairs.length, 'one request per pair');
  // Every viewer sees each seat in exactly one place.
  for (const viewer of all) {
    const seen = directory(g, viewer, at);
    assert.deepEqual(
      [
        ...seen.square.map((s) => s.id),
        ...seen.houses.flatMap((h) => h.occupants.map((o) => o.id)),
      ].sort(),
      [...all].sort(),
    );
  }
  // Whoever hears a house is listed inside it, for everyone: nobody
  // listens unseen, the Storyteller included. A seat whose place is held
  // is listed as disconnected.
  const seen = directory(g, all.at(-1)!, at);
  for (const house of online.houses)
    for (const seat of all) {
      const listed = seen.houses
        .find((h) => h.id === house.id)!
        .occupants.find((o) => o.id === seat);
      assert.equal(
        hears(g, seat, house.id),
        !!listed?.connected,
        `${seat} in ${house.id}`,
      );
      assert.equal(
        !!listed && !listed.connected,
        held[seat]?.house === house.id,
        `${seat} held in ${house.id}`,
      );
    }
}

/** The state is exactly as it was: a refused command changed nothing. */
function refused(g: Game, run: () => unknown, message: RegExp) {
  const before = JSON.stringify(g.online);
  assert.throws(run, message);
  assert.equal(JSON.stringify(g.online), before);
}

void test('at a table of 20, groups form, switch, gather the whole table, disband and form again', () => {
  const g = table(20);
  let t = 1000;
  const step = (who: string, command: Command, context?: CommsContext) => {
    const summary = send(g, who, command, ++t, context);
    check(g, t);
    return summary;
  };
  // Four players open a house each. Every house starts locked and carries
  // its owner's name.
  for (const p of ['p1', 'p2', 'p3', 'p4'])
    step(p, { action: 'enterOwnHouse' });
  assert.equal(g.online!.houses.length, 4);
  assert.ok(g.online!.houses.every((h) => h.locked));
  assert.deepEqual(
    directory(g, 'p20', t).houses.map((h) => [h.name, h.owner.id, h.locked]),
    ['p1', 'p2', 'p3', 'p4'].map((p, i) => [
      `Player ${i + 1}’s house`,
      p,
      true,
    ]),
  );
  // An owner invites several players at once. Nobody moves until they
  // answer; one accepts, one declines, one lets it lapse.
  step('p1', { action: 'inviteToHouse', players: ['p5', 'p6', 'p7'] });
  assert.deepEqual(inside(g, 'p1'), ['p1']);
  step('p5', {
    action: 'answerInvite',
    request: request(g, 'p5', 'p1')!.id,
    accept: true,
  });
  step('p6', {
    action: 'answerInvite',
    request: request(g, 'p6', 'p1')!.id,
    accept: false,
  });
  assert.deepEqual(inside(g, 'p1'), ['p1', 'p5']);
  // An unlocked house is open to anyone at the table.
  step('p2', { action: 'lockHouse', locked: false });
  for (const p of ['p8', 'p9', 'p10'])
    step(p, { action: 'enterHouse', house: houseOf(g, 'p2').id });
  assert.deepEqual(inside(g, 'p2'), ['p10', 'p2', 'p8', 'p9']);
  // A knock is answered by the owner: one let in, one turned away.
  step('p11', { action: 'knockAtHouse', house: houseOf(g, 'p3').id });
  step('p12', { action: 'knockAtHouse', house: houseOf(g, 'p4').id });
  step('p3', {
    action: 'answerKnock',
    request: request(g, 'p11', 'p3')!.id,
    accept: true,
  });
  step('p4', {
    action: 'answerKnock',
    request: request(g, 'p12', 'p4')!.id,
    accept: false,
  });
  assert.deepEqual(inside(g, 'p3'), ['p11', 'p3']);
  assert.deepEqual(inside(g, 'p4'), ['p4']);
  // Switching: a guest walks from one house straight into another, and a
  // whole group follows. A house passes on as its owner leaves and closes
  // with its last player.
  step('p1', { action: 'lockHouse', locked: false });
  const gathering = houseOf(g, 'p1').id;
  for (let n = 2; n <= 20; n++)
    if (g.online!.visits['p' + n]?.house !== gathering)
      step('p' + n, { action: 'enterHouse', house: gathering });
  step('host', { action: 'enterHouse', house: gathering });
  // The whole table, with the Storyteller, is in one house.
  assert.equal(g.online!.houses.length, 1);
  assert.equal(Object.keys(g.online!.visits).length, 21);
  assert.deepEqual(directory(g, 'p9', t).square, []);
  assert.equal(directory(g, 'p9', t).houses[0].occupants.length, 21);
  // Locking it keeps everyone inside.
  step('p1', { action: 'lockHouse', locked: true });
  assert.equal(Object.keys(g.online!.visits).length, 21);
  // Disbanding: everyone leaves, the house goes with its last player.
  for (let n = 1; n <= 20; n++) step('p' + n, { action: 'leaveHouse' });
  assert.deepEqual(g.online!.houses, []);
  assert.deepEqual(g.online!.visits, {});
  assert.equal(directory(g, 'p9', t).square.length, 21);
  // And forming again, with other owners.
  step('p20', { action: 'enterOwnHouse' });
  step('p19', { action: 'enterOwnHouse' });
  step('p20', { action: 'inviteToHouse', players: ['p1', 'p2'] });
  step('p1', {
    action: 'answerInvite',
    request: request(g, 'p1', 'p20')!.id,
    accept: true,
  });
  assert.deepEqual(inside(g, 'p20'), ['p1', 'p20']);
  assert.deepEqual(inside(g, 'p19'), ['p19']);
});

void test('a refused or stale move leaves everyone where they were', () => {
  const g = table();
  send(g, 'p1', { action: 'enterOwnHouse' }, 10);
  send(g, 'p2', { action: 'enterOwnHouse' }, 11);
  send(g, 'p2', { action: 'lockHouse', locked: false }, 12);
  send(g, 'p3', { action: 'enterHouse', house: houseOf(g, 'p2').id }, 13);
  const locked = houseOf(g, 'p1').id;
  const open = houseOf(g, 'p2').id;
  // Through a lock, into a house that never existed, or without a house.
  refused(
    g,
    () => send(g, 'p3', { action: 'enterHouse', house: locked }, 20),
    /locked/,
  );
  refused(
    g,
    () => send(g, 'p3', { action: 'enterHouse', house: 'nowhere' }, 20),
    /closed/,
  );
  refused(g, () => send(g, 'p3', { action: 'enterHouse' }, 20), /closed/);
  refused(
    g,
    () => send(g, 'p4', { action: 'leaveHouse' }, 20),
    /not in a house/,
  );
  refused(
    g,
    () => send(g, 'p3', { action: 'enterHouse', house: open }, 20),
    /already in that house/,
  );
  refused(
    g,
    () => send(g, 'p1', { action: 'enterOwnHouse' }, 20),
    /already in your house/,
  );
  // A move needs the connection it is made on: none over HTTP.
  for (const command of [
    { action: 'enterOwnHouse' },
    { action: 'enterHouse', house: open },
    { action: 'leaveHouse' },
    { action: 'knockAtHouse', house: locked },
  ])
    refused(g, () => send(g, 'p3', command, 20, {}), /Reconnect/);
  // A client cannot name another seat to move, or the house's owner.
  refused(
    g,
    () => send(g, 'p3', { action: 'sendToSquare', player: 'p2' }, 20),
    /Only the owner/,
  );
  // The Storyteller owns no house and never knocks.
  refused(
    g,
    () => send(g, 'host', { action: 'enterOwnHouse' }, 20),
    /never owns/,
  );
  refused(
    g,
    () => send(g, 'host', { action: 'knockAtHouse', house: locked }, 20),
    /can enter any house/,
  );
  // A seat that left the table, an admin observer and a table in person.
  g.players[5].departed = true;
  assert.throws(
    () => send(g, 'p6', { action: 'enterOwnHouse' }, 20),
    /no longer available/,
  );
  assert.throws(
    () =>
      execute(
        g,
        { id: 'host', host: true, observer: true },
        { action: 'enterHouse', house: open, comms: { session: 's' } },
        20,
      ),
    /only during Discovery/,
  );
  // The target closed while the request was on its way: p2 and p3 leave,
  // and p4's move to the house they saw fails.
  send(g, 'p3', { action: 'leaveHouse' }, 21);
  send(g, 'p2', { action: 'leaveHouse' }, 22);
  refused(
    g,
    () => send(g, 'p4', { action: 'enterHouse', house: open }, 23),
    /closed/,
  );
  assert.deepEqual(Object.keys(g.online!.visits), ['p1']);
  // Outside Discovery nothing moves, and a table in person has no houses.
  const day = table();
  day.phase = 'discussion';
  assert.throws(
    () => send(day, 'p1', { action: 'enterOwnHouse' }, 1),
    /only during Discovery/,
  );
  delete day.online;
  assert.throws(
    () => send(day, 'p1', { action: 'enterOwnHouse' }, 1),
    /Online Play is off/,
  );
  check(g, 23);
});

void test('a move ends the old visit before the new one starts, on the connection that made it', () => {
  const g = table();
  send(g, 'p1', { action: 'enterOwnHouse' }, 10);
  send(g, 'p1', { action: 'lockHouse', locked: false }, 11);
  send(g, 'p2', { action: 'enterOwnHouse' }, 12);
  send(g, 'p2', { action: 'lockHouse', locked: false }, 13);
  const first = houseOf(g, 'p1').id,
    second = houseOf(g, 'p2').id;
  send(g, 'p3', { action: 'enterHouse', house: first }, 14, {
    session: 'tab-a',
  });
  const before = visit(g, 'p3')!;
  assert.equal(
    channelAccess(g, actor('p3'), houseChannel(first), { session: 'tab-a' })
      .receive,
    true,
  );
  // In a house the Square is shut for the seat.
  assert.equal(
    channelAccess(g, actor('p3'), SQUARE, { session: 'tab-a' }).receive,
    false,
  );
  send(g, 'p3', { action: 'enterHouse', house: second }, 20, {
    session: 'tab-a',
  });
  const after = visit(g, 'p3')!;
  assert.notEqual(after.id, before.id);
  assert.equal(after.house, second);
  assert.equal(after.since, 20);
  // The old house is closed to the connection that was in it a moment ago.
  assert.equal(
    channelAccess(g, actor('p3'), houseChannel(first), { session: 'tab-a' })
      .receive,
    false,
  );
  assert.equal(
    channelAccess(g, actor('p3'), houseChannel(second), { session: 'tab-a' })
      .receive,
    true,
  );
  // A house keeps nothing, so every visit starts blank.
  assert.equal(
    channelAccess(g, actor('p3'), houseChannel(second), { session: 'tab-a' })
      .history,
    false,
  );
  // Two moves of one seat from two connections: one visit, the later one,
  // and the earlier connection is out.
  send(g, 'p3', { action: 'enterHouse', house: first }, 21, {
    session: 'tab-b',
  });
  send(g, 'p3', { action: 'enterHouse', house: second }, 21, {
    session: 'tab-a',
  });
  assert.equal(visit(g, 'p3')!.house, second);
  assert.equal(visit(g, 'p3')!.session, 'tab-a');
  assert.equal(
    channelAccess(g, actor('p3'), houseChannel(first), { session: 'tab-b' })
      .receive,
    false,
  );
  // The same house from the seat's other tab: a new visit there, and the
  // first tab no longer hears it.
  send(g, 'p3', { action: 'enterHouse', house: second }, 22, {
    session: 'tab-b',
  });
  assert.notEqual(visit(g, 'p3')!.id, after.id);
  assert.equal(
    channelAccess(g, actor('p3'), houseChannel(second), { session: 'tab-a' })
      .receive,
    false,
  );
  assert.equal(
    channelAccess(g, actor('p3'), houseChannel(second), { session: 'tab-b' })
      .receive,
    true,
  );
  // Two players move at once: both arrive, each with a visit of their own.
  send(g, 'p4', { action: 'enterHouse', house: first }, 23);
  send(g, 'p5', { action: 'enterHouse', house: first }, 23);
  assert.deepEqual(inside(g, 'p1'), ['p1', 'p4', 'p5']);
  // A move racing a lock: the door locked first, so the mover stays put.
  send(g, 'p1', { action: 'lockHouse', locked: true }, 24);
  refused(
    g,
    () =>
      send(g, 'p3', { action: 'enterHouse', house: first }, 24, {
        session: 'tab-b',
      }),
    /locked/,
  );
  assert.equal(visit(g, 'p3')!.house, second);
  // Leaving returns the seat to the Square, from any of its connections.
  send(g, 'p3', { action: 'leaveHouse' }, 25, { session: 'tab-a' });
  assert.equal(visit(g, 'p3'), undefined);
  assert.equal(channelAccess(g, actor('p3'), SQUARE).receive, true);
  check(g, 25);
});

void test('only the owner, inside on their own connection, holds the door', () => {
  const g = table();
  send(g, 'p1', { action: 'enterOwnHouse' }, 10);
  send(g, 'p1', { action: 'inviteToHouse', players: ['p2'] }, 11);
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
  send(g, 'host', { action: 'enterHouse', house: houseOf(g, 'p1').id }, 13);
  send(g, 'p3', { action: 'knockAtHouse', house: houseOf(g, 'p1').id }, 14);
  const knock = request(g, 'p3', 'p1')!.id;
  // A guest, a visiting Storyteller, an outsider, the owner's other tab and
  // a request over HTTP cannot lock, invite, answer or send anyone away.
  for (const [who, context] of [
    ['p2', undefined],
    ['host', undefined],
    ['p4', undefined],
    ['p1', { session: 'another-tab' }],
    ['p1', {}],
  ] as const)
    for (const command of [
      { action: 'lockHouse', locked: false },
      { action: 'inviteToHouse', players: ['p4'] },
      { action: 'answerKnock', request: knock, accept: true },
      { action: 'sendToSquare', player: 'p2' },
    ])
      refused(g, () => send(g, who, command, 15, context), /Only the owner/);
  // The owner cannot send the Storyteller or themselves away.
  refused(
    g,
    () => send(g, 'p1', { action: 'sendToSquare', player: 'host' }, 15),
    /Storyteller may visit/,
  );
  refused(
    g,
    () => send(g, 'p1', { action: 'sendToSquare', player: 'p1' }, 15),
    /Choose a guest/,
  );
  refused(
    g,
    () => send(g, 'p1', { action: 'sendToSquare', player: 'p4' }, 15),
    /not in your house/,
  );
  refused(
    g,
    () => send(g, 'p1', { action: 'lockHouse', locked: 'no' }, 15),
    /locked or unlocked/,
  );
  // The owner can.
  send(g, 'p1', { action: 'answerKnock', request: knock, accept: true }, 16);
  send(g, 'p1', { action: 'lockHouse', locked: false }, 17);
  assert.deepEqual(inside(g, 'p1'), ['host', 'p1', 'p2', 'p3']);
  assert.equal(houseOf(g, 'p1').locked, false);
  check(g, 17);
});

void test('an invitation shows who asks, where to and who is inside, and never moves anyone by itself', () => {
  const g = table();
  send(g, 'p1', { action: 'enterOwnHouse' }, 10);
  send(g, 'p2', { action: 'enterOwnHouse' }, 11);
  send(g, 'p2', { action: 'inviteToHouse', players: ['p3'] }, 12);
  send(
    g,
    'p3',
    {
      action: 'answerInvite',
      request: request(g, 'p3', 'p2')!.id,
      accept: true,
    },
    13,
  );
  // The invitee is in another house when the invitation arrives.
  send(g, 'p1', { action: 'inviteToHouse', players: ['p3', 'p4'] }, 14);
  assert.equal(visit(g, 'p3')!.house, houseOf(g, 'p2').id);
  const seen = directory(g, 'p3', 15);
  assert.equal(seen.invitations.length, 1);
  const [invitation] = seen.invitations;
  assert.deepEqual(invitation.from, { id: 'p1', name: 'Player 1' });
  assert.equal(invitation.expires, 14 + REQUEST_MS);
  const destination = seen.houses.find((h) => h.id === invitation.house)!;
  assert.equal(destination.name, 'Player 1’s house');
  assert.deepEqual(
    destination.occupants.map((o) => o.name),
    ['Player 1'],
  );
  assert.equal(destination.door, 'invited');
  // Only the two it concerns see a request: nobody else's view has it.
  for (const other of ['host', 'p2', 'p5']) {
    assert.deepEqual(directory(g, other, 15).invitations, []);
    assert.deepEqual(directory(g, other, 15).knocks, []);
  }
  assert.doesNotMatch(
    JSON.stringify(view(g, actor('p5'), 1, 15).online),
    /guests|reason|expires/,
  );
  // The owner sees who is waiting to answer, in their invite list.
  const guests = directory(g, 'p1', 15).houses.find(
    (h) => h.door === 'inside',
  )!.guests!;
  assert.deepEqual(
    guests.map((s) => [s.id, s.reason]),
    [
      ['p2', ''],
      ['p3', 'Invited: waiting for their answer.'],
      ['p4', 'Invited: waiting for their answer.'],
      ['p5', ''],
      ['p6', ''],
    ],
  );
  // Declining keeps the invitee where they are; accepting moves them, on
  // the connection that answered, out of the house they were in.
  send(
    g,
    'p4',
    {
      action: 'answerInvite',
      request: request(g, 'p4', 'p1')!.id,
      accept: false,
    },
    16,
  );
  assert.equal(visit(g, 'p4'), undefined);
  refused(
    g,
    () =>
      send(
        g,
        'p3',
        { action: 'answerInvite', request: invitation.id, accept: true },
        17,
        {},
      ),
    /Reconnect/,
  );
  send(
    g,
    'p3',
    { action: 'answerInvite', request: invitation.id, accept: true },
    17,
    { session: 'p3-phone' },
  );
  assert.equal(visit(g, 'p3')!.house, houseOf(g, 'p1').id);
  assert.equal(visit(g, 'p3')!.session, 'p3-phone');
  assert.deepEqual(inside(g, 'p2'), ['p2']);
  // Nobody answers another player's invitation, or the same one twice.
  send(g, 'p1', { action: 'inviteToHouse', players: ['p5'] }, 18);
  const other = request(g, 'p5', 'p1')!.id;
  refused(
    g,
    () =>
      send(
        g,
        'p6',
        { action: 'answerInvite', request: other, accept: true },
        19,
      ),
    /no longer open/,
  );
  refused(
    g,
    () =>
      send(
        g,
        'p3',
        { action: 'answerInvite', request: invitation.id, accept: true },
        19,
      ),
    /no longer open/,
  );
  // Invitations go to players at the table who are not inside yet.
  refused(
    g,
    () => send(g, 'p1', { action: 'inviteToHouse', players: ['p3'] }, 19),
    /Already in your house/,
  );
  refused(
    g,
    () => send(g, 'p1', { action: 'inviteToHouse', players: ['host'] }, 19),
    /not at the table/,
  );
  refused(
    g,
    () => send(g, 'p1', { action: 'inviteToHouse', players: ['p1'] }, 19),
    /your own house/,
  );
  refused(
    g,
    () => send(g, 'p1', { action: 'inviteToHouse', players: [] }, 19),
    /Choose who/,
  );
  refused(
    g,
    () => send(g, 'p1', { action: 'inviteToHouse', players: 'p6' }, 19),
    /Choose who/,
  );
  refused(
    g,
    () =>
      send(
        g,
        'p1',
        { action: 'inviteToHouse', players: ['p3', 'p5', 'nobody'] },
        19,
      ),
    /None of those/,
  );
  check(g, 19);
});

void test('one request per player and house, 30 seconds to answer, and a cooldown after a decline', () => {
  const g = table();
  g.deadline = null;
  send(g, 'p1', { action: 'enterOwnHouse' }, 1000);
  const house = houseOf(g, 'p1').id;
  send(g, 'p2', { action: 'knockAtHouse', house }, 2000);
  // A second knock, or an invitation on top of the knock, is refused.
  refused(
    g,
    () => send(g, 'p2', { action: 'knockAtHouse', house }, 2001),
    /already knocked/,
  );
  refused(
    g,
    () => send(g, 'p1', { action: 'inviteToHouse', players: ['p2'] }, 2001),
    /answer their knock/,
  );
  assert.equal(directory(g, 'p2', 2001).houses[0].door, 'knocked');
  assert.deepEqual(
    directory(g, 'p1', 2001).knocks.map((k) => k.from.id),
    ['p2'],
  );
  // Only the tab inside the house is offered the answer: the table takes
  // it from no other tab of the owner, and from nobody else.
  const offered = (who: string, session?: string) =>
    answerableKnocks(onlineView(g, actor(who), 2001)!, session).map(
      (k) => k.from.id,
    );
  assert.deepEqual(offered('p1', 's-p1'), ['p2']);
  assert.deepEqual(offered('p1', 's-other-tab'), []);
  assert.deepEqual(offered('p1'), []);
  assert.deepEqual(offered('p2', 's-p2'), []);
  refused(
    g,
    () =>
      send(
        g,
        'p1',
        {
          action: 'answerKnock',
          request: request(g, 'p2', 'p1')!.id,
          accept: true,
        },
        2001,
        { session: 's-other-tab' },
      ),
    /./,
  );
  // The table wakes when the request runs out, and it is gone for both.
  assert.equal(nextDeadline(g, 2000), 2000 + REQUEST_MS);
  assert.equal(tick(g, 2000 + REQUEST_MS - 1), false);
  const knock = request(g, 'p2', 'p1')!.id;
  assert.equal(tick(g, 2000 + REQUEST_MS), true);
  assert.equal(g.online!.requests, undefined);
  assert.deepEqual(directory(g, 'p1', 2000 + REQUEST_MS).knocks, []);
  refused(
    g,
    () =>
      send(
        g,
        'p1',
        { action: 'answerKnock', request: knock, accept: true },
        2000 + REQUEST_MS,
      ),
    /no longer open/,
  );
  assert.equal(visit(g, 'p2'), undefined);
  // An answer at the very moment of expiry is too late, also before any
  // clock has cleared the request away.
  let t = 40_000;
  send(g, 'p2', { action: 'knockAtHouse', house }, t);
  const late = request(g, 'p2', 'p1')!.id;
  assert.throws(
    () =>
      send(
        g,
        'p1',
        { action: 'answerKnock', request: late, accept: true },
        t + REQUEST_MS,
      ),
    /no longer open/,
  );
  assert.equal(visit(g, 'p2'), undefined);
  // A lapsed request may be made again; a declined one only after a minute.
  t += REQUEST_MS;
  send(g, 'p2', { action: 'knockAtHouse', house }, t);
  send(
    g,
    'p1',
    {
      action: 'answerKnock',
      request: request(g, 'p2', 'p1')!.id,
      accept: false,
    },
    t + 1,
  );
  assert.equal(visit(g, 'p2'), undefined);
  refused(
    g,
    () => send(g, 'p2', { action: 'knockAtHouse', house }, t + 2),
    /Wait a minute/,
  );
  assert.equal(directory(g, 'p2', t + 2).houses[0].door, 'wait');
  // The owner may still invite someone they turned away.
  assert.equal(
    directory(g, 'p1', t + 2).houses[0].guests!.find((s) => s.id === 'p2')!
      .reason,
    '',
  );
  // The cooldown's end wakes the table, so the door reads Knock again.
  assert.equal(nextDeadline(g, t + 2), t + 1 + REQUEST_COOLDOWN_MS);
  refused(
    g,
    () =>
      send(g, 'p2', { action: 'knockAtHouse', house }, t + REQUEST_COOLDOWN_MS),
    /Wait a minute/,
  );
  assert.equal(tick(g, t + 1 + REQUEST_COOLDOWN_MS), true);
  assert.equal(g.online!.cooldowns, undefined);
  assert.equal(
    directory(g, 'p2', t + 1 + REQUEST_COOLDOWN_MS).houses[0].door,
    'knock',
  );
  t += 1 + REQUEST_COOLDOWN_MS;
  send(g, 'p2', { action: 'knockAtHouse', house }, t);
  // The same for invitations: one at a time, a minute after a decline.
  send(g, 'p1', { action: 'inviteToHouse', players: ['p3'] }, t);
  refused(
    g,
    () => send(g, 'p1', { action: 'inviteToHouse', players: ['p3'] }, t + 1),
    /waiting for their answer/,
  );
  refused(
    g,
    () => send(g, 'p3', { action: 'knockAtHouse', house }, t + 1),
    /Answer the invitation/,
  );
  send(
    g,
    'p3',
    {
      action: 'answerInvite',
      request: request(g, 'p3', 'p1')!.id,
      accept: false,
    },
    t + 2,
  );
  refused(
    g,
    () => send(g, 'p1', { action: 'inviteToHouse', players: ['p3'] }, t + 3),
    /Declined a moment ago/,
  );
  // The invitee may still knock; several invitations skip who cannot be asked.
  send(g, 'p3', { action: 'knockAtHouse', house }, t + 3);
  send(
    g,
    'p1',
    { action: 'inviteToHouse', players: ['p3', 'p4', 'p4', 'p2'] },
    t + 4,
  );
  assert.deepEqual(
    g.online!.requests!.map((r) => [r.kind, r.player]),
    [
      ['knock', 'p2'],
      ['knock', 'p3'],
      ['invite', 'p4'],
    ],
  );
  send(
    g,
    'p1',
    { action: 'inviteToHouse', players: ['p3'] },
    t + 3 + REQUEST_MS + REQUEST_COOLDOWN_MS,
  );
  // An unlocked door needs no knock.
  send(g, 'p1', { action: 'lockHouse', locked: false }, t + 5);
  refused(
    g,
    () => send(g, 'p5', { action: 'knockAtHouse', house }, t + 6),
    /walk in/,
  );
  refused(
    g,
    () => send(g, 'p5', { action: 'knockAtHouse', house: 'nowhere' }, t + 6),
    /closed/,
  );
  refused(
    g,
    () => send(g, 'p1', { action: 'knockAtHouse', house }, t + 6),
    /already in that house/,
  );
  check(g, t + 6);
});

void test('concurrent answers, lock changes and repeated requests admit nobody twice and pull nobody who moved on', () => {
  const g = table(8);
  send(g, 'p1', { action: 'enterOwnHouse' }, 10);
  send(g, 'p2', { action: 'enterOwnHouse' }, 11);
  const first = houseOf(g, 'p1').id,
    second = houseOf(g, 'p2').id;
  // Two approvals of one knock: the second finds nothing to approve.
  send(g, 'p3', { action: 'knockAtHouse', house: first }, 12, {
    session: 'p3-a',
  });
  const knock = request(g, 'p3', 'p1')!.id;
  send(g, 'p1', { action: 'answerKnock', request: knock, accept: true }, 13);
  const admitted = visit(g, 'p3')!;
  // The knocker arrives on the connection that knocked.
  assert.equal(admitted.session, 'p3-a');
  refused(
    g,
    () =>
      send(
        g,
        'p1',
        { action: 'answerKnock', request: knock, accept: true },
        13,
      ),
    /no longer open/,
  );
  refused(
    g,
    () =>
      send(
        g,
        'p1',
        { action: 'answerKnock', request: knock, accept: false },
        13,
      ),
    /no longer open/,
  );
  assert.equal(visit(g, 'p3')!.id, admitted.id);
  // An approval after a decline, and a decline after an approval, fail.
  send(g, 'p4', { action: 'knockAtHouse', house: first }, 14);
  const turned = request(g, 'p4', 'p1')!.id;
  send(g, 'p1', { action: 'answerKnock', request: turned, accept: false }, 15);
  refused(
    g,
    () =>
      send(
        g,
        'p1',
        { action: 'answerKnock', request: turned, accept: true },
        15,
      ),
    /no longer open/,
  );
  assert.equal(visit(g, 'p4'), undefined);
  // Knocks at two doors: the first approval admits, the second finds the
  // knocker has moved and asks them instead of pulling them out.
  send(g, 'p5', { action: 'knockAtHouse', house: first }, 20);
  send(g, 'p5', { action: 'knockAtHouse', house: second }, 20);
  send(
    g,
    'p1',
    {
      action: 'answerKnock',
      request: request(g, 'p5', 'p1')!.id,
      accept: true,
    },
    21,
  );
  assert.equal(visit(g, 'p5')!.house, first);
  const summary = send(
    g,
    'p2',
    {
      action: 'answerKnock',
      request: request(g, 'p5', 'p2')!.id,
      accept: true,
    },
    22,
  );
  assert.match(summary, /asked to confirm/);
  assert.equal(visit(g, 'p5')!.house, first, 'the knocker was not pulled');
  // The confirmation is an invitation: they see who and where, then choose.
  assert.deepEqual(
    directory(g, 'p5', 23).invitations.map((i) => [i.house, i.from.id]),
    [[second, 'p2']],
  );
  send(
    g,
    'p5',
    {
      action: 'answerInvite',
      request: request(g, 'p5', 'p2')!.id,
      accept: true,
    },
    24,
  );
  assert.equal(visit(g, 'p5')!.house, second);
  // Out to another house and back to the Square is still having moved.
  send(g, 'p2', { action: 'lockHouse', locked: false }, 30);
  send(g, 'p6', { action: 'knockAtHouse', house: first }, 31);
  send(g, 'p6', { action: 'enterHouse', house: second }, 32);
  send(g, 'p6', { action: 'leaveHouse' }, 33);
  send(
    g,
    'p1',
    {
      action: 'answerKnock',
      request: request(g, 'p6', 'p1')!.id,
      accept: true,
    },
    34,
  );
  assert.equal(visit(g, 'p6'), undefined);
  assert.equal(request(g, 'p6', 'p1')!.kind, 'invite');
  // A knock from inside another house: an approval while they are still
  // there moves them, ending that visit first.
  send(g, 'p7', { action: 'enterHouse', house: second }, 40);
  send(g, 'p7', { action: 'knockAtHouse', house: first }, 41);
  send(
    g,
    'p1',
    {
      action: 'answerKnock',
      request: request(g, 'p7', 'p1')!.id,
      accept: true,
    },
    42,
  );
  assert.equal(visit(g, 'p7')!.house, first);
  // The door unlocked while a knock waits: the knocker walks in, and the
  // knock is gone, so a late approval cannot add a second visit.
  send(g, 'p8', { action: 'knockAtHouse', house: first }, 50);
  const waiting = request(g, 'p8', 'p1')!.id;
  send(g, 'p1', { action: 'lockHouse', locked: false }, 51);
  send(g, 'p8', { action: 'enterHouse', house: first }, 52);
  const walked = visit(g, 'p8')!.id;
  refused(
    g,
    () =>
      send(
        g,
        'p1',
        { action: 'answerKnock', request: waiting, accept: true },
        53,
      ),
    /no longer open/,
  );
  assert.equal(visit(g, 'p8')!.id, walked);
  // Locking again: the lock holds for a new arrival, and an invitation
  // still passes it.
  send(g, 'p1', { action: 'lockHouse', locked: true }, 54);
  refused(
    g,
    () => send(g, 'p4', { action: 'enterHouse', house: first }, 55),
    /locked/,
  );
  send(g, 'p1', { action: 'inviteToHouse', players: ['p4'] }, 56);
  send(
    g,
    'p4',
    {
      action: 'answerInvite',
      request: request(g, 'p4', 'p1')!.id,
      accept: true,
    },
    57,
  );
  assert.equal(visit(g, 'p4')!.house, first);
  // A knock whose connection is gone cannot admit anyone.
  send(
    g,
    'p6',
    {
      action: 'answerInvite',
      request: request(g, 'p6', 'p1')!.id,
      accept: false,
    },
    58,
  );
  send(g, 'p2', { action: 'lockHouse', locked: true }, 59);
  send(g, 'p6', { action: 'knockAtHouse', house: second }, 60, {
    session: 'p6-gone',
  });
  const live = new Set(Object.values(g.online!.visits).map((v) => v.session));
  assert.equal(endSessions(g, live, 61), true);
  assert.equal(request(g, 'p6', 'p2'), undefined);
  assert.equal(endSessions(g, live, 61), false);
  check(g, 61);
});

void test('no invitation or knock passes between a blocked pair, in either direction', () => {
  // p2 blocked p1. Whoever of the two asks, nothing is sent.
  const blocks = [{ viewer: 'p2', player: 'p1' }];
  const from = (who: string): CommsContext => ({ session: 's-' + who, blocks });
  const g = table();
  send(g, 'p1', { action: 'enterOwnHouse' }, 10);
  send(g, 'p2', { action: 'enterOwnHouse' }, 11);
  const first = houseOf(g, 'p1').id,
    second = houseOf(g, 'p2').id;
  refused(
    g,
    () =>
      send(
        g,
        'p1',
        { action: 'inviteToHouse', players: ['p2'] },
        12,
        from('p1'),
      ),
    /cannot be sent/,
  );
  refused(
    g,
    () =>
      send(
        g,
        'p2',
        { action: 'inviteToHouse', players: ['p1'] },
        12,
        from('p2'),
      ),
    /cannot be sent/,
  );
  refused(
    g,
    () =>
      send(g, 'p1', { action: 'knockAtHouse', house: second }, 12, from('p1')),
    /cannot knock/,
  );
  refused(
    g,
    () =>
      send(g, 'p2', { action: 'knockAtHouse', house: first }, 12, from('p2')),
    /cannot knock/,
  );
  // Among several invitees the blocked one is left out without a word.
  send(
    g,
    'p1',
    { action: 'inviteToHouse', players: ['p2', 'p3'] },
    13,
    from('p1'),
  );
  assert.deepEqual(
    g.online!.requests!.map((r) => r.player),
    ['p3'],
  );
  // A block made while a request waits: the answer admits nobody.
  const later = table();
  send(later, 'p1', { action: 'enterOwnHouse' }, 10);
  const house = houseOf(later, 'p1').id;
  send(later, 'p2', { action: 'knockAtHouse', house }, 11);
  send(later, 'p1', { action: 'inviteToHouse', players: ['p3'] }, 11);
  refused(
    later,
    () =>
      send(
        later,
        'p1',
        {
          action: 'answerKnock',
          request: request(later, 'p2', 'p1')!.id,
          accept: true,
        },
        12,
        from('p1'),
      ),
    /no longer open/,
  );
  refused(
    later,
    () =>
      send(
        later,
        'p3',
        {
          action: 'answerInvite',
          request: request(later, 'p3', 'p1')!.id,
          accept: true,
        },
        12,
        {
          session: 's-p3',
          blocks: [{ viewer: 'p1', player: 'p3' }],
        },
      ),
    /no longer open/,
  );
  assert.deepEqual(Object.keys(later.online!.visits), ['p1']);
  // A muted account sends no request, and still moves and answers.
  const muted: CommsContext = { session: 's-p4', muted: true };
  refused(
    later,
    () => send(later, 'p4', { action: 'knockAtHouse', house }, 13, muted),
    /muted/,
  );
  send(later, 'p4', { action: 'enterOwnHouse' }, 14, muted);
  refused(
    later,
    () =>
      send(
        later,
        'p4',
        { action: 'inviteToHouse', players: ['p5'] },
        15,
        muted,
      ),
    /muted/,
  );
  send(later, 'p1', { action: 'inviteToHouse', players: ['p4'] }, 16);
  send(
    later,
    'p4',
    {
      action: 'answerInvite',
      request: request(later, 'p4', 'p1')!.id,
      accept: true,
    },
    17,
    muted,
  );
  assert.equal(visit(later, 'p4')!.house, house);
  check(later, 17);
});

void test('a guest the owner sent away needs a new invitation, also while the door is open', () => {
  const g = table();
  send(g, 'p1', { action: 'enterOwnHouse' }, 10);
  send(g, 'p1', { action: 'lockHouse', locked: false }, 11);
  const house = houseOf(g, 'p1').id;
  send(g, 'p2', { action: 'enterHouse', house }, 12);
  send(g, 'p3', { action: 'enterHouse', house }, 13);
  const stays = visit(g, 'p3')!.id;
  send(g, 'p1', { action: 'sendToSquare', player: 'p2' }, 14);
  assert.equal(visit(g, 'p2'), undefined);
  // The others' visits go on untouched.
  assert.equal(visit(g, 'p3')!.id, stays);
  assert.equal(
    channelAccess(g, actor('p2'), houseChannel(house), { session: 's-p2' })
      .receive,
    false,
  );
  assert.equal(channelAccess(g, actor('p2'), SQUARE).receive, true);
  // The door is open to everyone else, not to them: no entry, no knock.
  assert.equal(directory(g, 'p2', 15).houses[0].door, 'barred');
  assert.equal(directory(g, 'p4', 15).houses[0].door, 'enter');
  refused(
    g,
    () => send(g, 'p2', { action: 'enterHouse', house }, 15),
    /need an invitation/,
  );
  send(g, 'p1', { action: 'lockHouse', locked: true }, 16);
  refused(
    g,
    () => send(g, 'p2', { action: 'knockAtHouse', house }, 16),
    /need an invitation/,
  );
  refused(
    g,
    () => send(g, 'p2', { action: 'enterHouse', house }, 16),
    /need an invitation/,
  );
  // A declined invitation leaves them out; an accepted one lets them back
  // in, and after it the open door is theirs again.
  send(g, 'p1', { action: 'inviteToHouse', players: ['p2'] }, 17);
  assert.equal(directory(g, 'p2', 17).houses[0].door, 'invited');
  send(
    g,
    'p2',
    {
      action: 'answerInvite',
      request: request(g, 'p2', 'p1')!.id,
      accept: false,
    },
    18,
  );
  assert.equal(directory(g, 'p2', 18).houses[0].door, 'barred');
  const t = 18 + REQUEST_COOLDOWN_MS;
  send(g, 'p1', { action: 'inviteToHouse', players: ['p2'] }, t);
  send(
    g,
    'p2',
    {
      action: 'answerInvite',
      request: request(g, 'p2', 'p1')!.id,
      accept: true,
    },
    t + 1,
  );
  assert.equal(visit(g, 'p2')!.house, house);
  send(g, 'p1', { action: 'lockHouse', locked: false }, t + 2);
  send(g, 'p2', { action: 'leaveHouse' }, t + 3);
  send(g, 'p2', { action: 'enterHouse', house }, t + 4);
  assert.equal(visit(g, 'p2')!.house, house);
  // Removal racing an approval: sending a knocker's other request away
  // with them, so a waiting answer cannot bring them straight back.
  send(g, 'p1', { action: 'lockHouse', locked: true }, t + 5);
  send(g, 'p2', { action: 'leaveHouse' }, t + 6);
  send(g, 'p1', { action: 'inviteToHouse', players: ['p2'] }, t + 7);
  const invitation = request(g, 'p2', 'p1')!.id;
  send(
    g,
    'p2',
    { action: 'answerInvite', request: invitation, accept: true },
    t + 8,
  );
  send(g, 'p1', { action: 'sendToSquare', player: 'p2' }, t + 9);
  refused(
    g,
    () =>
      send(
        g,
        'p2',
        { action: 'answerInvite', request: invitation, accept: true },
        t + 10,
      ),
    /no longer open/,
  );
  assert.equal(visit(g, 'p2'), undefined);
  // The mark belongs to that house alone.
  send(g, 'p4', { action: 'enterOwnHouse' }, t + 11);
  send(g, 'p4', { action: 'lockHouse', locked: false }, t + 12);
  send(g, 'p2', { action: 'enterHouse', house: houseOf(g, 'p4').id }, t + 13);
  assert.equal(visit(g, 'p2')!.house, houseOf(g, 'p4').id);
  check(g, t + 13);
});

void test('requests for a house that has closed fail, and a new house does not revive them', () => {
  const g = table();
  send(g, 'p1', { action: 'enterOwnHouse' }, 10);
  const closed = houseOf(g, 'p1').id;
  send(g, 'p1', { action: 'inviteToHouse', players: ['p2'] }, 11);
  send(g, 'p3', { action: 'knockAtHouse', house: closed }, 11);
  const invitation = request(g, 'p2', 'p1')!.id,
    knock = request(g, 'p3', 'p1')!.id;
  // The owner leaves a house nobody else is in: it closes at once.
  send(g, 'p1', { action: 'leaveHouse' }, 12);
  assert.deepEqual(g.online!.houses, []);
  assert.equal(g.online!.requests, undefined);
  for (const viewer of ['p2', 'p3', 'p1']) {
    assert.deepEqual(directory(g, viewer, 12).invitations, []);
    assert.deepEqual(directory(g, viewer, 12).knocks, []);
  }
  refused(
    g,
    () =>
      send(
        g,
        'p2',
        { action: 'answerInvite', request: invitation, accept: true },
        13,
      ),
    /no longer open/,
  );
  refused(
    g,
    () => send(g, 'p3', { action: 'enterHouse', house: closed }, 13),
    /closed/,
  );
  refused(
    g,
    () => send(g, 'p3', { action: 'knockAtHouse', house: closed }, 13),
    /closed/,
  );
  // The same player opens another house: the old requests stay dead.
  send(g, 'p1', { action: 'enterOwnHouse' }, 14);
  assert.notEqual(houseOf(g, 'p1').id, closed);
  refused(
    g,
    () =>
      send(
        g,
        'p2',
        { action: 'answerInvite', request: invitation, accept: true },
        15,
      ),
    /no longer open/,
  );
  refused(
    g,
    () =>
      send(
        g,
        'p1',
        { action: 'answerKnock', request: knock, accept: true },
        15,
      ),
    /no longer open/,
  );
  assert.deepEqual(Object.keys(g.online!.visits), ['p1']);
  check(g, 15);
});

void test('with three guests, each departure hands the house to whoever has been inside longest', () => {
  const g = table(8);
  send(g, 'p1', { action: 'enterOwnHouse' }, 10);
  const house = houseOf(g, 'p1').id;
  // The guests arrive in the order p3, p2, p4; the Storyteller before p4.
  send(g, 'p1', { action: 'inviteToHouse', players: ['p2', 'p3', 'p4'] }, 11);
  send(
    g,
    'p3',
    {
      action: 'answerInvite',
      request: request(g, 'p3', 'p1')!.id,
      accept: true,
    },
    12,
  );
  send(
    g,
    'p2',
    {
      action: 'answerInvite',
      request: request(g, 'p2', 'p1')!.id,
      accept: true,
    },
    13,
  );
  send(g, 'host', { action: 'enterHouse', house }, 14);
  send(
    g,
    'p4',
    {
      action: 'answerInvite',
      request: request(g, 'p4', 'p1')!.id,
      accept: true,
    },
    15,
  );
  // Requests wait at the door when the owner leaves.
  send(g, 'p5', { action: 'knockAtHouse', house }, 16);
  send(g, 'p1', { action: 'inviteToHouse', players: ['p6'] }, 16);
  const knock = request(g, 'p5', 'p1')!.id,
    invitation = request(g, 'p6', 'p1')!.id;
  const visits = structuredClone(g.online!.visits);
  send(g, 'p1', { action: 'leaveHouse' }, 20);
  // p3 has been inside longest: the house is theirs, renamed, still
  // locked, and the same house.
  assert.equal(g.online!.houses.length, 1);
  assert.equal(g.online!.houses[0].id, house);
  assert.equal(g.online!.houses[0].owner, 'p3');
  assert.equal(g.online!.houses[0].locked, true);
  assert.deepEqual(g.online!.houses[0].handed, { from: 'p1', at: 20 });
  // Everyone else's visit goes on, unbroken.
  for (const seat of ['p2', 'p3', 'p4', 'host'])
    assert.deepEqual(g.online!.visits[seat], visits[seat]);
  // The requests made with the earlier owner are gone and cannot be
  // answered, by anyone.
  assert.equal(g.online!.requests, undefined);
  refused(
    g,
    () =>
      send(
        g,
        'p3',
        { action: 'answerKnock', request: knock, accept: true },
        21,
      ),
    /no longer open/,
  );
  refused(
    g,
    () =>
      send(
        g,
        'p1',
        { action: 'answerKnock', request: knock, accept: true },
        21,
      ),
    /Only the owner/,
  );
  refused(
    g,
    () =>
      send(
        g,
        'p6',
        { action: 'answerInvite', request: invitation, accept: true },
        21,
      ),
    /no longer open/,
  );
  // Everyone sees the new name; those inside are told whom it passed from.
  for (const viewer of ['p1', 'p2', 'p3', 'host', 'p7']) {
    const seen = directory(g, viewer, 21).houses[0];
    assert.equal(seen.name, 'Player 3’s house');
    assert.deepEqual(seen.owner, { id: 'p3', name: 'Player 3' });
    assert.deepEqual(
      seen.handed,
      ['p1', 'p7'].includes(viewer)
        ? undefined
        : { id: 'p1', name: 'Player 1' },
    );
  }
  // The door is the new owner's, and nobody else's.
  assert.equal(
    channelAccess(g, actor('p3'), houseChannel(house), { session: 's-p3' })
      .control,
    true,
  );
  for (const seat of ['p1', 'p2', 'p4', 'host'])
    assert.equal(
      channelAccess(g, actor(seat), houseChannel(house), {
        session: 's-' + seat,
      }).control,
      false,
    );
  // The earlier owner cannot walk back in, and opens a new house instead
  // of taking the old one back.
  refused(
    g,
    () => send(g, 'p1', { action: 'enterHouse', house }, 22),
    /locked/,
  );
  send(g, 'p1', { action: 'enterOwnHouse' }, 23);
  assert.equal(g.online!.houses.length, 2);
  assert.notEqual(houseOf(g, 'p1').id, house);
  assert.equal(g.online!.houses[0].owner, 'p3');
  // Next: p3 leaves, p2 is next in line (the Storyteller, inside since
  // before p4, never inherits).
  send(g, 'p3', { action: 'leaveHouse' }, 24);
  assert.equal(g.online!.houses[0].owner, 'p2');
  assert.deepEqual(g.online!.houses[0].handed, { from: 'p3', at: 24 });
  assert.deepEqual(visit(g, 'p4'), visits.p4);
  // An earlier owner who comes back is a guest, last in line.
  send(g, 'p2', { action: 'inviteToHouse', players: ['p3'] }, 25);
  send(
    g,
    'p3',
    {
      action: 'answerInvite',
      request: request(g, 'p3', 'p2')!.id,
      accept: true,
    },
    26,
  );
  send(g, 'p2', { action: 'leaveHouse' }, 27);
  assert.equal(g.online!.houses[0].owner, 'p4');
  send(g, 'p4', { action: 'leaveHouse' }, 28);
  assert.equal(g.online!.houses[0].owner, 'p3');
  // The last player goes: the house closes with the Storyteller still in
  // it, and the Storyteller is back in the Square.
  assert.deepEqual(inside(g, 'p3'), ['host', 'p3']);
  send(g, 'p3', { action: 'leaveHouse' }, 29);
  assert.equal(
    g.online!.houses.some((h) => h.id === house),
    false,
  );
  assert.equal(visit(g, 'host'), undefined);
  assert.deepEqual(
    channelAccess(g, host, houseChannel(house), { session: 's-host' }).receive,
    false,
  );
  assert.equal(channelAccess(g, host, SQUARE).receive, true);
  check(g, 29);
});

void test('ownership passes however the owner goes, and arrivals at the same moment go by seat order', () => {
  // Leaving for another house, a lost connection that stays lost and being
  // removed from the table all pass the house on the same way.
  for (const departure of ['move', 'connection', 'removed', 'own house']) {
    const g = table();
    send(g, 'p1', { action: 'enterOwnHouse' }, 10);
    send(g, 'p1', { action: 'lockHouse', locked: false }, 11);
    send(g, 'p6', { action: 'enterOwnHouse' }, 11);
    send(g, 'p6', { action: 'lockHouse', locked: false }, 11);
    const house = houseOf(g, 'p1').id;
    // p3 and p2 arrive at the same moment: the lower seat goes first.
    send(g, 'p3', { action: 'enterHouse', house }, 12);
    send(g, 'p2', { action: 'enterHouse', house }, 12);
    let at = 13;
    if (departure === 'move')
      send(g, 'p1', { action: 'enterHouse', house: houseOf(g, 'p6').id }, 13);
    else if (departure === 'connection') {
      endSessions(g, new Set(['s-p2', 's-p3', 's-p6']), 13);
      at = 13 + RESERVE_MS;
      tick(g, at);
    } else if (departure === 'removed') {
      g.players[0].departed = true;
      send(g, 'host', { action: 'extend', seconds: 30 }, 13);
    } else {
      // The seat's other tab opens... the same house, on that tab.
      send(g, 'p1', { action: 'enterOwnHouse' }, 13, { session: 'other-tab' });
      assert.equal(g.online!.houses.find((h) => h.id === house)!.owner, 'p1');
      assert.equal(visit(g, 'p1')!.session, 'other-tab');
      continue;
    }
    const passed = g.online!.houses.find((h) => h.id === house)!;
    assert.equal(passed.owner, 'p2', departure);
    assert.equal(passed.locked, false);
    assert.equal(visit(g, 'p3')!.house, house);
    check(g, at);
  }
});

void test('the Storyteller enters through any lock, in plain sight, with no door of their own', () => {
  const g = table();
  send(g, 'p1', { action: 'enterOwnHouse' }, 10);
  const house = houseOf(g, 'p1').id;
  send(g, 'p1', { action: 'inviteToHouse', players: ['p2'] }, 11);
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
  assert.equal(houseOf(g, 'p1').locked, true);
  // Before entering the Storyteller hears nothing, on any connection.
  for (const session of ['s-host', 's-p1', undefined])
    assert.equal(
      channelAccess(g, host, houseChannel(house), { session }).receive,
      false,
    );
  assert.equal(directory(g, 'host', 12).houses[0].door, 'enter');
  const before = structuredClone(g.online!.visits);
  send(g, 'host', { action: 'enterHouse', house }, 13);
  // The change that lets the Storyteller hear is the change that lists
  // them inside, for the occupants and for everyone else.
  assert.equal(
    channelAccess(g, host, houseChannel(house), { session: 's-host' }).receive,
    true,
  );
  for (const viewer of ['p1', 'p2', 'p3', 'host'])
    assert.deepEqual(directory(g, viewer, 13).houses[0].occupants, [
      { id: 'p1', name: 'Player 1', storyteller: false, connected: true },
      { id: 'p2', name: 'Player 2', storyteller: false, connected: true },
      { id: 'host', name: 'Storyteller', storyteller: true, connected: true },
    ]);
  // Nothing from before the visit: a house keeps no history for anyone.
  assert.equal(
    channelAccess(g, host, houseChannel(house), { session: 's-host' }).history,
    false,
  );
  // The visit is the Storyteller's one connection; their other tab, and a
  // poll over HTTP, hear nothing.
  for (const session of ['s-host-2', undefined])
    assert.equal(
      channelAccess(g, host, houseChannel(house), { session }).receive,
      false,
    );
  // No owner's rights, the lock stays, and the others' visits go on.
  assert.equal(
    channelAccess(g, host, houseChannel(house), { session: 's-host' }).control,
    false,
  );
  assert.equal(houseOf(g, 'p1').locked, true);
  assert.deepEqual({ p1: visit(g, 'p1'), p2: visit(g, 'p2') }, before);
  // The Storyteller leaving, or losing the connection, changes nothing else.
  send(g, 'host', { action: 'leaveHouse' }, 14);
  assert.deepEqual(inside(g, 'p1'), ['p1', 'p2']);
  send(g, 'host', { action: 'enterHouse', house }, 15);
  endSessions(g, new Set(['s-p1', 's-p2']), 16);
  assert.deepEqual(inside(g, 'p1'), ['p1', 'p2']);
  assert.equal(houseOf(g, 'p1').owner, 'p1');
  // Their place is held like anyone's, in plain sight, and hears nothing.
  assert.deepEqual(directory(g, 'p3', 16).houses[0].occupants.at(-1), {
    id: 'host',
    name: 'Storyteller',
    storyteller: true,
    connected: false,
  });
  check(g, 16);
  // It never keeps a house open: the players go, and the house with them.
  send(g, 'p2', { action: 'leaveHouse' }, 17);
  send(g, 'p1', { action: 'leaveHouse' }, 18);
  assert.deepEqual(g.online!.houses, []);
  assert.equal(g.online!.reserved, undefined);
  check(g, 18);
});

void test('leaving Discovery clears the directory and every request, for every seat', () => {
  const start = () => {
    const g = table();
    g.deadline = 500_000;
    g.remaining = 400;
    send(g, 'p1', { action: 'enterOwnHouse' }, 100_000);
    send(g, 'p2', { action: 'enterOwnHouse' }, 100_001);
    send(g, 'p1', { action: 'inviteToHouse', players: ['p3', 'p4'] }, 100_002);
    send(
      g,
      'p4',
      {
        action: 'answerInvite',
        request: request(g, 'p4', 'p1')!.id,
        accept: false,
      },
      100_003,
    );
    send(
      g,
      'p5',
      { action: 'knockAtHouse', house: houseOf(g, 'p2').id },
      100_004,
    );
    send(
      g,
      'host',
      { action: 'enterHouse', house: houseOf(g, 'p2').id },
      100_005,
    );
    assert.equal(g.online!.requests!.length, 2);
    assert.equal(g.online!.cooldowns!.length, 1);
    return g;
  };
  const stale = (g: Game) => ({
    invitation: request(g, 'p3', 'p1')!.id,
    knock: request(g, 'p5', 'p2')!.id,
    house: houseOf(g, 'p1').id,
  });
  const ways: [string, (g: Game) => void][] = [
    ['the timer', (g) => void tick(g, 500_000)],
    [
      'the Storyteller',
      (g) => void execute(g, host, { action: 'advance' }, 200_000),
    ],
    [
      'the game ending',
      (g) => void execute(g, host, { action: 'end', winner: 'good' }, 200_000),
    ],
    [
      'an undo',
      (g) => {
        execute(g, host, { action: 'extend', seconds: 30 }, 150_000);
        send(g, 'p6', { action: 'enterOwnHouse' }, 150_001);
        execute(g, host, { action: 'undo' }, 200_000);
      },
    ],
  ];
  for (const [name, leave] of ways) {
    const g = start();
    const old = stale(g);
    leave(g);
    assert.deepEqual(g.online!.houses, [], name);
    assert.deepEqual(g.online!.visits, {}, name);
    assert.equal(g.online!.requests, undefined, name);
    assert.equal(g.online!.cooldowns, undefined, name);
    for (const viewer of seats(g)) {
      const seen = onlineView(g, actor(viewer), 200_001)!;
      assert.equal(seen.visit, null);
      if (g.phase === 'discovery') {
        // An undo that stays in Discovery: an empty directory.
        assert.deepEqual(seen.directory!.houses, []);
        assert.deepEqual(seen.directory!.invitations, []);
        assert.deepEqual(seen.directory!.knocks, []);
        assert.equal(seen.directory!.square.length, 7);
      } else {
        assert.equal('directory' in seen, false, name);
        assert.equal(seen.place, 'square');
      }
    }
    // Answers and moves that were on their way arrive at nothing.
    for (const [who, command] of [
      ['p3', { action: 'answerInvite', request: old.invitation, accept: true }],
      ['p2', { action: 'answerKnock', request: old.knock, accept: true }],
      ['p6', { action: 'enterHouse', house: old.house }],
    ] as const)
      refused(
        g,
        () => send(g, who, command, 200_002),
        /Discovery|no longer open|Only the owner|closed/,
      );
    // No rewind point ever held who was where or who asked whom.
    for (const entry of g.history)
      assert.doesNotMatch(entry.before, /"online"|"requests"|"cooldowns"|s-p1/);
    assert.equal(nextDeadline(g, 200_002) === 100_002 + REQUEST_MS, false);
  }
  // A finished game's recap holds none of it.
  const ended = start();
  execute(ended, host, { action: 'end', winner: 'good' }, 200_000);
  assert.doesNotMatch(JSON.stringify(ended.recaps), /requests|visits|houses/);
});

void test('the directory holds who is where and nothing that was said', () => {
  const g = table();
  send(g, 'p1', { action: 'enterOwnHouse' }, 10);
  send(g, 'p1', { action: 'inviteToHouse', players: ['p2'] }, 11);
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
  send(g, 'p3', { action: 'knockAtHouse', house: houseOf(g, 'p1').id }, 13);
  // A request has no text: whatever a client adds to a command is dropped.
  send(
    g,
    'p1',
    {
      action: 'inviteToHouse',
      players: ['p4'],
      text: 'come quickly',
      note: 'secret plan',
    },
    14,
  );
  assert.doesNotMatch(JSON.stringify(g.online), /come quickly|secret plan/);
  // The state names seats, houses, connections and times. Nothing else.
  const keys = new Set<string>();
  JSON.stringify(g.online, (key, value) => {
    if (key && !/^p\d$|^host$/.test(key)) keys.add(key);
    return value;
  });
  assert.deepEqual([...keys].filter((k) => !/^\d+$/.test(k)).sort(), [
    'at',
    'created',
    'expires',
    'house',
    'houses',
    'id',
    'kind',
    'locked',
    'origin',
    'owner',
    'player',
    'requests',
    'session',
    'since',
    'transcript',
    'visits',
  ]);
  // An outsider's view: the houses, their owners, occupants and locks,
  // and no connection id, request or door control of anyone else's.
  const outsider = view(g, actor('p5'), 1, 15).online!;
  assert.deepEqual(outsider.directory, {
    square: [
      { id: 'host', name: 'Storyteller' },
      { id: 'p3', name: 'Player 3' },
      { id: 'p4', name: 'Player 4' },
      { id: 'p5', name: 'Player 5' },
      { id: 'p6', name: 'Player 6' },
    ],
    houses: [
      {
        id: houseOf(g, 'p1').id,
        name: 'Player 1’s house',
        owner: { id: 'p1', name: 'Player 1' },
        locked: true,
        occupants: [
          { id: 'p1', name: 'Player 1', storyteller: false, connected: true },
          { id: 'p2', name: 'Player 2', storyteller: false, connected: true },
        ],
        door: 'knock',
      },
    ],
    invitations: [],
    knocks: [],
  });
  assert.doesNotMatch(JSON.stringify(outsider), /s-p1|s-p2|s-p3/);
  // A seat's own visit names its own connection, and only its own.
  assert.equal(view(g, actor('p2'), 1, 15).online!.visit!.session, 's-p2');
  // A removed player, an observer and a table in person get no directory.
  g.players[5].departed = true;
  for (const nobody of [
    actor('p6'),
    { id: 'admin', host: false, observer: true },
  ])
    assert.equal('directory' in onlineView(g, nobody, 15)!, false);
  delete g.online;
  assert.equal(view(g, actor('p1'), 1, 15).online, null);
});

/** Player 1's locked house with the guests invited in, in that order. */
function gathered(guests = ['p2', 'p3'], count = 6) {
  const g = table(count);
  send(g, 'p1', { action: 'enterOwnHouse' }, 10);
  send(g, 'p1', { action: 'inviteToHouse', players: guests }, 11);
  guests.forEach((guest, i) =>
    send(
      g,
      guest,
      {
        action: 'answerInvite',
        request: request(g, guest, 'p1')!.id,
        accept: true,
      },
      12 + i,
    ),
  );
  return g;
}
/** The table notices that the connections of these seats' visits are gone. */
const lose = (g: Game, at: number, ...gone: string[]) =>
  endSessions(
    g,
    new Set(
      Object.entries(g.online!.visits)
        .filter(([seat]) => !gone.includes(seat))
        .map(([, visit]) => visit.session),
    ),
    at,
  );
/** A seat asks for its place back, on a connection, naming the one it lost. */
const back = (
  g: Game,
  who: string,
  at: number,
  session: string | undefined,
  was?: string,
) =>
  send(g, who, { action: 'returnToHouse', ...(was && { was }) }, at, {
    session,
  });
const LOST = 100_000;
const END = LOST + RESERVE_MS;

void test('a lost connection ends the visit at once and holds the place, and the house, for 30 seconds', () => {
  const g = gathered();
  const house = houseOf(g, 'p1').id;
  const before = structuredClone(g.online!.visits);
  assert.equal(lose(g, LOST, 'p1'), true);
  // The owner's visit is over, and their place is held.
  assert.equal(visit(g, 'p1'), undefined);
  assert.deepEqual(g.online!.reserved, {
    p1: { house, session: 's-p1', at: LOST, until: END },
  });
  // The house is still theirs, locked as it was, and handed to nobody.
  assert.deepEqual(g.online!.houses, [
    { id: house, owner: 'p1', locked: true, created: 10 },
  ]);
  // For the guests nothing ended: the same visits, still heard.
  assert.deepEqual(g.online!.visits, { p2: before.p2, p3: before.p3 });
  for (const guest of ['p2', 'p3']) assert.equal(hears(g, guest, house), true);
  // Everyone sees the owner listed, disconnected.
  for (const viewer of ['p2', 'p3', 'p5', 'host'])
    assert.deepEqual(directory(g, viewer, LOST).houses[0].occupants, [
      { id: 'p1', name: 'Player 1', storyteller: false, connected: false },
      { id: 'p2', name: 'Player 2', storyteller: false, connected: true },
      { id: 'p3', name: 'Player 3', storyteller: false, connected: true },
    ]);
  assert.equal(directory(g, 'p2', LOST).houses[0].door, 'inside');
  assert.deepEqual(
    directory(g, 'p5', LOST).square.map((s) => s.id),
    ['host', 'p4', 'p5', 'p6'],
  );
  // The owner's own view: a held place, the connection it was on and when
  // it ends. The Square is shut for them too. Nobody else's view has it.
  const own = view(g, actor('p1'), 1, LOST).online!;
  assert.equal(own.place, 'house');
  assert.equal(own.visit, null);
  assert.deepEqual(own.reservation, { house, session: 's-p1', until: END });
  assert.deepEqual(own.square, { send: false, history: false });
  assert.equal(own.directory!.houses[0].door, 'held');
  for (const viewer of ['p2', 'p5', 'host']) {
    const seen = view(g, actor(viewer), 1, LOST).online!;
    assert.equal('reservation' in seen, false);
    assert.doesNotMatch(JSON.stringify(seen), /s-p1|reservation|until/);
  }
  // The state names seats, houses, connections and times. Nothing else.
  assert.deepEqual(Object.keys(g.online!).sort(), [
    'houses',
    'reserved',
    'transcript',
    'visits',
  ]);
  // Nobody holds the door meanwhile: no guest, and no other tab of the owner.
  refused(
    g,
    () => send(g, 'p2', { action: 'lockHouse', locked: false }, LOST + 1),
    /Only the owner/,
  );
  for (const command of [
    { action: 'lockHouse', locked: false },
    { action: 'inviteToHouse', players: ['p4'] },
    { action: 'sendToSquare', player: 'p2' },
  ])
    refused(
      g,
      () => send(g, 'p1', command, LOST + 1, { session: 'p1-tab' }),
      /Only the owner/,
    );
  // A guest can leave; the other stays.
  send(g, 'p3', { action: 'leaveHouse' }, LOST + 2);
  assert.deepEqual(inside(g, 'p1'), ['p2']);
  assert.equal(hears(g, 'p2', house), true);
  check(g, LOST + 2);
  assert.equal(nextDeadline(g, LOST + 2), END);

  // At 29 seconds the owner returns on a new connection.
  const at = LOST + 29_000;
  assert.equal(tick(g, at), false);
  assert.match(back(g, 'p1', at, 'p1-new', 's-p1'), /back in Player 1’s house/);
  const again = visit(g, 'p1')!;
  assert.notEqual(again.id, before.p1.id);
  assert.deepEqual(
    { house: again.house, session: again.session, since: again.since },
    { house, session: 'p1-new', since: at },
  );
  assert.equal(g.online!.reserved, undefined);
  // The house is theirs and locked, the door is in their hand on the new
  // connection, and nothing waits from the gap: a house keeps no history.
  assert.deepEqual(
    channelAccess(g, actor('p1'), houseChannel(house), { session: 'p1-new' }),
    { join: true, receive: true, send: true, history: false, control: true },
  );
  assert.deepEqual(g.online!.houses, [
    { id: house, owner: 'p1', locked: true, created: 10 },
  ]);
  assert.equal(directory(g, 'p1', at).houses[0].guests!.length, 5);
  // The lost connection is no way back: it hears nothing and holds no door.
  for (const session of ['s-p1', undefined]) {
    const old = channelAccess(g, actor('p1'), houseChannel(house), { session });
    assert.deepEqual(
      [old.receive, old.send, old.control],
      [false, false, false],
    );
  }
  refused(
    g,
    () =>
      send(g, 'p1', { action: 'lockHouse', locked: false }, at + 1, {
        session: 's-p1',
      }),
    /Only the owner/,
  );
  send(g, 'p1', { action: 'lockHouse', locked: false }, at + 1, {
    session: 'p1-new',
  });
  assert.equal(houseOf(g, 'p1').locked, false);
  check(g, at + 1);
  // The 30 seconds running out afterwards evict nobody.
  assert.equal(nextDeadline(g, at + 1), null);
  assert.equal(tick(g, END), false);
  assert.equal(tick(g, END + 60_000), false);
  assert.equal(visit(g, 'p1')!.id, again.id);
  assert.equal(houseOf(g, 'p1').id, house);
  check(g, END + 60_000);
});

void test('at 30 seconds the held place is gone: the house passes on or closes, and a late return finds the Village Square', () => {
  const g = gathered();
  const house = houseOf(g, 'p1').id;
  lose(g, LOST, 'p1');
  assert.equal(nextDeadline(g, LOST), END);
  assert.equal(tick(g, END - 1), false);
  assert.equal(houseOf(g, 'p1').id, house);
  // Asked for at the very moment it ends, the place is already gone, also
  // before the clock has taken it away.
  refused(g, () => back(g, 'p1', END, 'p1-new', 's-p1'), /no longer held/);
  refused(
    g,
    () =>
      send(g, 'p1', { action: 'enterHouse', house }, END, {
        session: 'p1-new',
      }),
    /no longer held/,
  );
  // The clock takes it: the house passes to whoever has been inside
  // longest, with its lock and its other guests.
  assert.equal(tick(g, END), true);
  assert.equal(g.online!.reserved, undefined);
  assert.deepEqual(g.online!.houses, [
    {
      id: house,
      owner: 'p2',
      locked: true,
      created: 10,
      handed: { from: 'p1', at: END },
    },
  ]);
  assert.deepEqual(inside(g, 'p2'), ['p2', 'p3']);
  check(g, END);
  assert.equal(tick(g, END + 1), false);
  // The late owner is in the Village Square, and cannot take the house back.
  const late = view(g, actor('p1'), 1, END + 1).online!;
  assert.equal(late.place, 'square');
  assert.equal('reservation' in late, false);
  assert.equal(late.directory!.houses[0].door, 'knock');
  assert.ok(late.directory!.square.some((s) => s.id === 'p1'));
  refused(g, () => back(g, 'p1', END + 1, 'p1-new', 's-p1'), /no longer held/);
  refused(g, () => back(g, 'p1', END + 1, 'p1-new'), /no longer held/);
  refused(
    g,
    () =>
      send(g, 'p1', { action: 'enterHouse', house }, END + 1, {
        session: 'p1-new',
      }),
    /locked/,
  );
  // Let in by the new owner, they are a guest; a house of their own is
  // another house.
  send(g, 'p1', { action: 'knockAtHouse', house }, END + 2, {
    session: 'p1-new',
  });
  send(
    g,
    'p2',
    {
      action: 'answerKnock',
      request: request(g, 'p1', 'p2')!.id,
      accept: true,
    },
    END + 3,
  );
  assert.equal(houseOf(g, 'p2').id, house);
  assert.deepEqual(inside(g, 'p2'), ['p1', 'p2', 'p3']);
  send(g, 'p1', { action: 'enterOwnHouse' }, END + 4, { session: 'p1-new' });
  assert.notEqual(houseOf(g, 'p1').id, house);
  assert.equal(houseOf(g, 'p2').id, house);
  check(g, END + 4);

  // An owner alone: at 30 seconds the house closes.
  const alone = table();
  send(alone, 'p1', { action: 'enterOwnHouse' }, 10);
  lose(alone, LOST, 'p1');
  assert.equal(alone.online!.houses.length, 1);
  assert.equal(tick(alone, END), true);
  assert.deepEqual(alone.online!.houses, []);
  assert.equal(alone.online!.reserved, undefined);
  refused(
    alone,
    () => back(alone, 'p1', END, 'p1-new', 's-p1'),
    /no longer held/,
  );
  assert.equal(view(alone, actor('p1'), 1, END).online!.place, 'square');
  check(alone, END);

  // A guest's place ends the same way, and never takes the house with it.
  const guest = gathered();
  lose(guest, LOST, 'p3');
  assert.equal(tick(guest, END), true);
  assert.equal(guest.online!.reserved, undefined);
  assert.deepEqual(inside(guest, 'p1'), ['p1', 'p2']);
  refused(
    guest,
    () => back(guest, 'p3', END, 'p3-new', 's-p3'),
    /no longer held/,
  );
  assert.equal(directory(guest, 'p3', END).houses[0].door, 'knock');
  check(guest, END);
});

void test('a place comes back only on a new live connection of its own seat, never over a poll or the lost connection', () => {
  const g = gathered();
  const house = houseOf(g, 'p1').id;
  const first = visit(g, 'p2')!.id;
  lose(g, LOST, 'p2');
  // The guest's other tab, open all along, and a poll show the held place
  // and hear nothing of the house or the Square.
  for (const session of ['p2-tab', undefined]) {
    assert.deepEqual(
      channelAccess(g, actor('p2'), houseChannel(house), { session }),
      {
        join: true,
        receive: false,
        send: false,
        history: false,
        control: false,
      },
    );
    assert.equal(
      channelAccess(g, actor('p2'), SQUARE, { session }).receive,
      false,
    );
  }
  // The place is still the guest's: the owner cannot invite them as if
  // they had left, and they have no need to knock.
  assert.equal(
    directory(g, 'p1', LOST).houses[0].guests!.find((x) => x.id === 'p2')!
      .reason,
    'Already in your house.',
  );
  refused(
    g,
    () => send(g, 'p1', { action: 'inviteToHouse', players: ['p2'] }, LOST + 1),
    /Already in your house/,
  );
  refused(
    g,
    () =>
      send(g, 'p2', { action: 'knockAtHouse', house }, LOST + 1, {
        session: 'p2-tab',
      }),
    /place in that house is held/,
  );
  // A poll returns nobody, and neither does the connection that was lost.
  refused(g, () => back(g, 'p2', LOST + 1, undefined, 's-p2'), /Reconnect/);
  refused(g, () => back(g, 'p2', LOST + 1, undefined), /Reconnect/);
  refused(g, () => back(g, 'p2', LOST + 1, 's-p2', 's-p2'), /Reconnect/);
  refused(g, () => back(g, 'p2', LOST + 1, 's-p2'), /Reconnect/);
  // A return that names another connection than the lost one is not it.
  refused(
    g,
    () => back(g, 'p2', LOST + 1, 'p2-new', 'p2-older'),
    /moved to another connection/,
  );
  // Nobody returns to a place that is not theirs, whatever they name.
  refused(g, () => back(g, 'p4', LOST + 1, 's-p4', 's-p2'), /no longer held/);
  refused(
    g,
    () => back(g, 'host', LOST + 1, 's-host', 's-p2'),
    /no longer held/,
  );
  // Inside on this very connection there is nothing to return to.
  refused(g, () => back(g, 'p3', LOST + 1, 's-p3'), /already in that house/);
  check(g, LOST + 1);

  // The other tab may take the place when its player says so. The house is
  // locked; the place is theirs all the same.
  assert.equal(houseOf(g, 'p1').locked, true);
  back(g, 'p2', LOST + 2, 'p2-tab');
  assert.notEqual(visit(g, 'p2')!.id, first);
  assert.equal(visit(g, 'p2')!.session, 'p2-tab');
  assert.equal(visit(g, 'p2')!.since, LOST + 2);
  assert.equal(g.online!.reserved, undefined);
  // The tab that lost its connection reconnects too late for that: its
  // place has moved, and stays where it is.
  refused(
    g,
    () => back(g, 'p2', LOST + 3, 'p2-new', 's-p2'),
    /moved to another connection/,
  );
  assert.equal(hears(g, 'p2', house), true);
  assert.equal(
    channelAccess(g, actor('p2'), houseChannel(house), { session: 'p2-new' })
      .receive,
    false,
  );
  check(g, LOST + 3);

  // A connection can be gone before the table has noticed. Its tab comes
  // back on a new one and takes its own visit over; the old connection,
  // should it still be open somewhere, hears nothing from then on.
  const third = visit(g, 'p3')!.id;
  back(g, 'p3', LOST + 4, 'p3-new', 's-p3');
  assert.notEqual(visit(g, 'p3')!.id, third);
  assert.equal(visit(g, 'p3')!.session, 'p3-new');
  for (const session of ['s-p3', undefined])
    assert.equal(
      channelAccess(g, actor('p3'), houseChannel(house), { session }).receive,
      false,
    );
  // The table noticing the old one gone afterwards changes nothing.
  assert.equal(
    endSessions(g, new Set(['s-p1', 'p2-tab', 'p3-new']), LOST + 5),
    false,
  );
  // A held place also opens the door for a plain walk back in.
  lose(g, LOST + 6, 'p3');
  send(g, 'p3', { action: 'enterHouse', house }, LOST + 7, {
    session: 'p3-again',
  });
  assert.equal(visit(g, 'p3')!.session, 'p3-again');
  assert.equal(g.online!.reserved, undefined);
  check(g, LOST + 7);

  // A muted account returns like any other: moving is not speaking.
  lose(g, LOST + 8, 'p3');
  send(g, 'p3', { action: 'returnToHouse', was: 'p3-again' }, LOST + 9, {
    session: 'p3-last',
    muted: true,
  });
  assert.equal(visit(g, 'p3')!.session, 'p3-last');
  check(g, LOST + 9);
});

void test('leaving, being sent away, removal from the table, the house closing, a phase change and an undo each end a held place', () => {
  const start = () => {
    const g = gathered();
    g.deadline = 900_000;
    g.remaining = 800;
    lose(g, LOST, 'p2');
    assert.equal(g.online!.reserved!.p2.until, END);
    return g;
  };
  const at = LOST + 10;
  const ways: [string, (g: Game) => void][] = [
    [
      'leaving from another tab',
      (g) =>
        void send(g, 'p2', { action: 'leaveHouse' }, at, { session: 'tab' }),
    ],
    [
      'opening a house of their own',
      (g) =>
        void send(g, 'p2', { action: 'enterOwnHouse' }, at, { session: 'tab' }),
    ],
    [
      'the owner sending them away',
      (g) => void send(g, 'p1', { action: 'sendToSquare', player: 'p2' }, at),
    ],
    [
      'removal from the table',
      (g) => {
        g.players[1].departed = true;
        execute(g, host, { action: 'extend', seconds: 30 }, at);
      },
    ],
    [
      'the house closing',
      (g) => {
        send(g, 'p3', { action: 'leaveHouse' }, at - 1);
        send(g, 'p1', { action: 'leaveHouse' }, at);
      },
    ],
    [
      'the Storyteller moving on',
      (g) => void execute(g, host, { action: 'advance' }, at),
    ],
    ['the timer', (g) => void tick(g, 900_000)],
    [
      'the game ending',
      (g) => void execute(g, host, { action: 'end', winner: 'good' }, at),
    ],
    [
      'an undo',
      (g) => {
        execute(g, host, { action: 'extend', seconds: 30 }, at - 1);
        execute(g, host, { action: 'undo' }, at);
      },
    ],
  ];
  for (const [name, end] of ways) {
    const g = start();
    const house = houseOf(g, 'p1').id;
    end(g);
    const now = Math.max(at, name === 'the timer' ? 900_000 : 0);
    assert.equal(g.online!.reserved, undefined, name);
    const where = structuredClone(visit(g, 'p2'));
    assert.notEqual(where?.house, house, name);
    // The place does not come back: not by a return, not by walking in.
    assert.throws(
      () => back(g, 'p2', now + 1, 'p2-new', 's-p2'),
      /no longer held|moved to another connection|Discovery|seat is no longer/,
      name,
    );
    assert.deepEqual(visit(g, 'p2'), where, name);
    if (g.phase === 'discovery' && g.online!.houses.some((h) => h.id === house))
      assert.throws(
        () =>
          send(g, 'p2', { action: 'enterHouse', house }, now + 1, {
            session: 'p2-new',
          }),
        /locked|sent you back|Discovery|seat is no longer/,
        name,
      );
    // No wake is left for it, and no rewind point ever held it.
    assert.notEqual(nextDeadline(g, now), END, name);
    for (const entry of g.history)
      assert.doesNotMatch(entry.before, /"reserved"|s-p2/, name);
    if (g.phase === 'discovery') check(g, now + 1);
    else {
      // Outside Discovery nobody has live access to a house, on any
      // connection, and no directory lists one.
      for (const seat of seats(g))
        for (const session of ['s-' + seat, 'p2-new', undefined])
          assert.equal(
            channelAccess(g, actor(seat), houseChannel(house), { session })
              .receive,
            false,
            name,
          );
      assert.equal('directory' in onlineView(g, actor('p2'), now + 1)!, false);
    }
  }
  // A finished game's recap holds none of it.
  const ended = start();
  execute(ended, host, { action: 'end', winner: 'good' }, at);
  assert.doesNotMatch(JSON.stringify(ended.recaps), /reserved|s-p2/);
});

void test('a lost connection racing a departure, a closure, a removal, a phase change or a table wake leaves one owner and no place held for good', () => {
  // The guest who has been inside longest loses the connection, then the
  // owner leaves: the house goes to someone inside, never to a held place.
  let g = gathered(['p2', 'p3', 'p4']);
  let house = houseOf(g, 'p1').id;
  lose(g, LOST, 'p2');
  send(g, 'p1', { action: 'leaveHouse' }, LOST + 1);
  assert.equal(houseOf(g, 'p3').id, house);
  assert.equal(g.online!.reserved!.p2.house, house);
  check(g, LOST + 1);
  // The held guest returns to the same house, locked, as a guest of its
  // new owner, behind those who stayed.
  back(g, 'p2', LOST + 2, 'p2-new', 's-p2');
  assert.equal(houseOf(g, 'p3').locked, true);
  assert.deepEqual(inside(g, 'p3'), ['p2', 'p3', 'p4']);
  send(g, 'p3', { action: 'leaveHouse' }, LOST + 3);
  assert.equal(houseOf(g, 'p4').id, house);
  check(g, LOST + 3);

  // The other way round: the owner leaves, the heir's connection is lost.
  // The house waits for the heir, then passes on once more.
  g = gathered(['p2', 'p3']);
  house = houseOf(g, 'p1').id;
  send(g, 'p1', { action: 'leaveHouse' }, LOST);
  lose(g, LOST + 1, 'p2');
  assert.equal(houseOf(g, 'p2').id, house);
  check(g, LOST + 1);
  assert.equal(tick(g, LOST + 1 + RESERVE_MS), true);
  assert.equal(houseOf(g, 'p3').id, house);
  assert.equal(houseOf(g, 'p3').handed!.from, 'p2');
  refused(
    g,
    () => back(g, 'p2', LOST + 2 + RESERVE_MS, 'p2-new', 's-p2'),
    /no longer held/,
  );
  check(g, LOST + 1 + RESERVE_MS);

  // An owner whose connection is lost leaves from another tab, is removed
  // from the table, or opens... the same house again: no wait in either.
  for (const way of ['leaves', 'removed', 'returns']) {
    g = gathered(['p2', 'p3']);
    house = houseOf(g, 'p1').id;
    lose(g, LOST, 'p1');
    if (way === 'leaves')
      send(g, 'p1', { action: 'leaveHouse' }, LOST + 1, { session: 'tab' });
    else if (way === 'removed') {
      g.players[0].departed = true;
      execute(g, host, { action: 'extend', seconds: 30 }, LOST + 1);
    } else
      send(g, 'p1', { action: 'enterOwnHouse' }, LOST + 1, { session: 'tab' });
    assert.equal(g.online!.reserved, undefined, way);
    assert.equal(g.online!.houses.length, 1, way);
    assert.equal(g.online!.houses[0].id, house, way);
    assert.equal(g.online!.houses[0].owner, way === 'returns' ? 'p1' : 'p2');
    check(g, LOST + 1);
    // The clock at 30 seconds has nothing left to do.
    assert.equal(tick(g, END), false, way);
    check(g, END);
  }

  // The last guest inside leaves an owner whose place is held: the house
  // waits for its owner, with nobody in it, and closes at 30 seconds.
  g = gathered(['p2']);
  house = houseOf(g, 'p1').id;
  lose(g, LOST, 'p1');
  send(g, 'p2', { action: 'leaveHouse' }, LOST + 1);
  assert.equal(houseOf(g, 'p1').id, house);
  assert.deepEqual(inside(g, 'p1'), []);
  check(g, LOST + 1);
  assert.equal(tick(g, END), true);
  assert.deepEqual(g.online!.houses, []);
  assert.equal(g.online!.reserved, undefined);

  // Owner and guest lose their connections; the owner gives the house up
  // from another tab. Nobody is inside: it closes, the guest's place too.
  g = gathered(['p2']);
  lose(g, LOST, 'p1', 'p2');
  assert.deepEqual(Object.keys(g.online!.reserved!).sort(), ['p1', 'p2']);
  check(g, LOST);
  send(g, 'p1', { action: 'leaveHouse' }, LOST + 1, { session: 'tab' });
  assert.deepEqual(g.online!.houses, []);
  assert.equal(g.online!.reserved, undefined);
  refused(g, () => back(g, 'p2', LOST + 2, 'p2-new', 's-p2'), /no longer held/);

  // Discovery ends while a place is held, and the connection's end is
  // noticed only afterwards: nothing is held, and night gives no access.
  g = gathered(['p2']);
  house = houseOf(g, 'p1').id;
  lose(g, LOST, 'p1');
  execute(g, host, { action: 'advance' }, LOST + 1);
  assert.notEqual(g.phase, 'discovery');
  assert.equal(endSessions(g, new Set(), LOST + 2), false);
  assert.equal(g.online!.reserved, undefined);
  g.phase = 'night';
  tick(g, LOST + 3);
  for (const seat of ['p1', 'p2', 'host'])
    for (const session of ['s-' + seat, 'new', undefined]) {
      assert.equal(
        channelAccess(g, actor(seat), houseChannel(house), { session }).join,
        false,
      );
      assert.equal(
        channelAccess(g, actor(seat), SQUARE, { session }).receive,
        false,
      );
    }
  assert.throws(() => back(g, 'p1', LOST + 4, 'p1-new', 's-p1'), /Discovery/);
  assert.deepEqual(g.online!.visits, {});
  assert.equal(nextDeadline(g, LOST + 4) === END, false);
  // A place left over in a state that reaches night is dropped, not used.
  g.online!.houses = [{ id: 'h', owner: 'p1', locked: true, created: 1 }];
  g.online!.reserved = {
    p1: { house: 'h', session: 's-p1', at: LOST, until: END },
  };
  assert.equal(
    channelAccess(g, actor('p1'), houseChannel('h'), { session: 'new' }).join,
    false,
  );
  assert.equal(tick(g, LOST + 5), true);
  assert.equal(g.online!.reserved, undefined);
  assert.deepEqual(g.online!.houses, []);
});

void test('a table that wakes without its connections holds every place once, and each seat returns for itself', () => {
  const g = gathered(['p2', 'p3', 'p4']);
  send(g, 'p5', { action: 'enterOwnHouse' }, 20);
  send(g, 'host', { action: 'enterHouse', house: houseOf(g, 'p5').id }, 21);
  const first = houseOf(g, 'p1').id,
    second = houseOf(g, 'p5').id;
  const before = structuredClone(g.online!.visits);
  // The table wakes with no socket left: every visit ends, every place and
  // both houses are held.
  assert.equal(endSessions(g, new Set(), LOST), true);
  assert.deepEqual(g.online!.visits, {});
  assert.deepEqual(Object.keys(g.online!.reserved!).sort(), [
    'host',
    'p1',
    'p2',
    'p3',
    'p4',
    'p5',
  ]);
  assert.deepEqual(
    g.online!.houses.map((h) => [h.id, h.owner]),
    [
      [first, 'p1'],
      [second, 'p5'],
    ],
  );
  check(g, LOST);
  // Waking again, or the clock passing, holds nothing longer.
  assert.equal(endSessions(g, new Set(), LOST + 10_000), false);
  assert.equal(tick(g, LOST + 10_000), false);
  assert.ok(
    Object.values(g.online!.reserved!).every((hold) => hold.until === END),
  );
  assert.equal(nextDeadline(g, LOST + 10_000), END);
  // A guest is back before the owner: a guest still, in the owner's house.
  back(g, 'p3', LOST + 11_000, 'p3-new', 's-p3');
  assert.equal(houseOf(g, 'p1').id, first);
  assert.equal(
    channelAccess(g, actor('p3'), houseChannel(first), { session: 'p3-new' })
      .control,
    false,
  );
  // The owner, the Storyteller and another guest follow, each for itself.
  back(g, 'p1', LOST + 12_000, 'p1-new', 's-p1');
  back(g, 'host', LOST + 13_000, 'host-new', 's-host');
  back(g, 'p4', LOST + 29_999, 'p4-new', 's-p4');
  check(g, LOST + 29_999);
  for (const seat of ['p1', 'p3', 'p4', 'host'])
    assert.notEqual(visit(g, seat)!.id, before[seat].id);
  assert.equal(
    channelAccess(g, actor('p1'), houseChannel(first), { session: 'p1-new' })
      .control,
    true,
  );
  // At 30 seconds the places nobody came back to are gone: one guest's,
  // and the second house with its owner, the visiting Storyteller with it.
  assert.equal(tick(g, END), true);
  assert.equal(g.online!.reserved, undefined);
  assert.deepEqual(
    g.online!.houses.map((h) => [h.id, h.owner]),
    [[first, 'p1']],
  );
  assert.deepEqual(inside(g, 'p1'), ['p1', 'p3', 'p4']);
  assert.equal(visit(g, 'host'), undefined);
  for (const late of ['p2', 'p5'])
    refused(
      g,
      () => back(g, late, END, late + '-new', 's-' + late),
      /no longer held/,
    );
  check(g, END);
  assert.equal(nextDeadline(g, END), null);
});

void test('at a table of 20, connections drop and return around the deadline with one owner per house throughout', () => {
  const g = table(20);
  let t = 1000;
  const session: Record<string, string> = {};
  const on = (who: string) => session[who] ?? 's-' + who;
  const step = (who: string, command: Command) => {
    send(g, who, command, ++t, { session: on(who) });
    check(g, t);
  };
  // Four houses of five: owners p1, p6, p11 and p16, each with four guests.
  const owners = ['p1', 'p6', 'p11', 'p16'];
  for (const [i, owner] of owners.entries()) {
    step(owner, { action: 'enterOwnHouse' });
    step(owner, { action: 'lockHouse', locked: false });
    for (let n = 1; n <= 4; n++)
      step(`p${i * 5 + 1 + n}`, {
        action: 'enterHouse',
        house: houseOf(g, owner).id,
      });
  }
  step('host', { action: 'enterHouse', house: houseOf(g, 'p1').id });
  const ids = Object.fromEntries(owners.map((o) => [o, houseOf(g, o).id]));
  // Every odd seat, p16 and the Storyteller lose their connections at once.
  const gone = [
    'host',
    'p16',
    ...g.players.filter((_, i) => i % 2 === 0).map((p) => p.id),
  ];
  const lost = ++t;
  assert.equal(lose(g, lost, ...gone), true);
  check(g, lost);
  assert.equal(Object.keys(g.online!.reserved!).length, 12);
  assert.deepEqual(
    g.online!.houses.map((h) => h.owner),
    owners,
  );
  // While they are away: p6 leaves their house (p8 has been inside longest
  // of those still connected), a connected guest moves house, and p16's
  // house loses every connected guest.
  step('p6', { action: 'leaveHouse' });
  assert.equal(houseOf(g, 'p8').id, ids.p6);
  step('p2', { action: 'enterHouse', house: ids.p11 });
  step('p18', { action: 'leaveHouse' });
  step('p20', { action: 'leaveHouse' });
  assert.equal(houseOf(g, 'p16').id, ids.p16);
  // Some return in time, each on its own new connection.
  for (const who of ['p1', 'p3', 'p7', 'p13', 'p17', 'host']) {
    session[who] = who + '-new';
    send(g, who, { action: 'returnToHouse', was: 's-' + who }, ++t, {
      session: on(who),
    });
    check(g, t);
  }
  assert.equal(houseOf(g, 'p1').id, ids.p1);
  assert.equal(houseOf(g, 'p8').id, ids.p6);
  // p17 is back in a house whose owner is still away: a guest, no door.
  assert.equal(houseOf(g, 'p16').id, ids.p16);
  assert.equal(
    channelAccess(g, actor('p17'), houseChannel(ids.p16), {
      session: 'p17-new',
    }).control,
    false,
  );
  // One millisecond before the end nothing has moved.
  assert.equal(tick(g, lost + RESERVE_MS - 1), false);
  check(g, lost + RESERVE_MS - 1);
  // At the end: p11's house goes to its longest connected guest, p16's to
  // the guest who came back, and the places of p5, p9, p15 and p19 are gone.
  assert.equal(tick(g, lost + RESERVE_MS), true);
  check(g, lost + RESERVE_MS);
  assert.equal(g.online!.reserved, undefined);
  assert.deepEqual(
    g.online!.houses.map((h) => [h.id, h.owner]),
    [
      [ids.p1, 'p1'],
      [ids.p6, 'p8'],
      [ids.p11, 'p12'],
      [ids.p16, 'p17'],
    ],
  );
  t = lost + RESERVE_MS;
  // The late ones are in the Square; coming back, they displace nobody.
  for (const late of ['p5', 'p9', 'p11', 'p15', 'p16', 'p19']) {
    refused(
      g,
      () =>
        send(g, late, { action: 'returnToHouse', was: 's-' + late }, t + 1, {
          session: late + '-new',
        }),
      /no longer held/,
    );
    assert.ok(directory(g, late, t + 1).square.some((s) => s.id === late));
  }
  session.p16 = 'p16-new';
  step('p16', { action: 'enterHouse', house: ids.p16 });
  assert.equal(houseOf(g, 'p17').id, ids.p16);
  step('p16', { action: 'enterOwnHouse' });
  assert.equal(new Set(g.online!.houses.map((h) => h.owner)).size, 5);
});
