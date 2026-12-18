// The lobby's seat order: the Storyteller moves a player to another seat and
// the others shift so the seats stay 1 to n; players without a seat wait and
// block the deal, named in the setup issues; win hints wait for the deal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, newPlayer, type Game } from '../lib/game/types.ts';
import { execute, setupIssues } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { canApplyLatest } from '../lib/game/concurrency.ts';
import {
  moveToSeat,
  renumberSeats,
  seatedText,
  seatOrder,
  seatsForMove,
  unseatedText,
} from '../lib/game/seat-order.ts';

const host = { id: 'host', host: true };

function lobby(names = ['Ann', 'Ben', 'Cal', 'Dee', 'Eve']): Game {
  const g = newGame('SEATS1', 'Host');
  g.players = names.map((name, i) => newPlayer(name, i + 1));
  return g;
}
const id = (g: Game, name: string) =>
  g.players.find((p) => p.name === name)!.id;
const order = (g: Game) => seatOrder(g.players).seated.map((p) => p.name);
const seats = (g: Game) =>
  Object.fromEntries(g.players.map((p) => [p.name, p.seat]));
const move = (g: Game, name: string, seat: unknown, actor = host) =>
  execute(g, actor, { action: 'moveSeat', player: id(g, name), seat }, 10);

void test('moving down shifts the players between up by one', () => {
  const players = [1, 2, 3, 4, 5].map((seat) => ({ name: `P${seat}`, seat }));
  moveToSeat(players, players[0], 4);
  assert.deepEqual(
    seatOrder(players).seated.map((p) => p.name),
    ['P2', 'P3', 'P4', 'P1', 'P5'],
  );
  assert.deepEqual(
    seatOrder(players).seated.map((p) => p.seat),
    [1, 2, 3, 4, 5],
  );
});

void test('moving up shifts the players between down by one', () => {
  const players = [1, 2, 3, 4, 5].map((seat) => ({ name: `P${seat}`, seat }));
  moveToSeat(players, players[4], 2);
  assert.deepEqual(
    seatOrder(players).seated.map((p) => p.name),
    ['P1', 'P5', 'P2', 'P3', 'P4'],
  );
});

void test('a move closes gaps between claimed seats and keeps the order', () => {
  const players = [
    { name: 'A', seat: 7 },
    { name: 'B', seat: 1 },
    { name: 'C', seat: 3 },
    { name: 'W', seat: 0 },
  ];
  // C is third of three seated players: moving them to seat 3 only closes
  // the gaps.
  moveToSeat(players, players[2], 2);
  assert.deepEqual(
    players.map((p) => [p.name, p.seat]),
    [
      ['A', 3],
      ['B', 1],
      ['C', 2],
      ['W', 0],
    ],
  );
});

void test('a waiting player sits in the seat asked for, up to one past the last', () => {
  const players = [
    { name: 'A', seat: 1 },
    { name: 'B', seat: 2 },
    { name: 'W', seat: 0 },
  ];
  assert.equal(seatsForMove(players, players[2]), 3);
  assert.equal(seatsForMove(players, players[0]), 2);
  moveToSeat(players, players[2], 1);
  assert.deepEqual(
    players.map((p) => p.seat),
    [2, 3, 1],
  );
});

void test('renumbering keeps the seat order and leaves waiting players unseated', () => {
  const players = [
    { name: 'A', seat: 4 },
    { name: 'W', seat: 0 },
    { name: 'B', seat: 2 },
  ];
  renumberSeats(players);
  assert.deepEqual(
    players.map((p) => p.seat),
    [2, 0, 1],
  );
});

void test('seated text and the unseated reason name who waits', () => {
  const players = [
    { name: 'Ann', seat: 1 },
    { name: 'Ben', seat: 0 },
    { name: 'Cal', seat: 0 },
    { name: 'Dee', seat: 0 },
  ];
  assert.equal(seatedText(players), '1 of 4 seated');
  assert.equal(seatedText(players.slice(0, 1)), '1 seated');
  assert.equal(unseatedText(players.slice(0, 1)), '');
  assert.equal(
    unseatedText(players.slice(0, 2)),
    'Ben has no seat yet. Everyone needs a seat before roles are dealt.',
  );
  assert.equal(
    unseatedText(players),
    'Ben, Cal and Dee have no seat yet. Everyone needs a seat before roles are dealt.',
  );
});

void test('the Storyteller moves a player and every seat shifts; roles stay with players', () => {
  const g = lobby();
  g.players.forEach((p, i) => {
    p.role = ['mortician', 'doctor', 'judge', 'basilisk', 'monster'][i];
    p.shown = p.role;
  });
  g.history = [{ id: 'h', text: 'Earlier', before: '{}', at: 1 }];
  const summary = move(g, 'Ann', 3);
  assert.equal(summary, 'Moved Ann to seat 3.');
  assert.deepEqual(order(g), ['Ben', 'Cal', 'Ann', 'Dee', 'Eve']);
  assert.deepEqual(seats(g), { Ann: 3, Ben: 1, Cal: 2, Dee: 4, Eve: 5 });
  assert.equal(g.players.find((p) => p.name === 'Ann')!.role, 'mortician');
  assert.equal(g.players.find((p) => p.name === 'Ben')!.role, 'doctor');
  // A seat change clears rewind points, as a player's own does.
  assert.deepEqual(g.history, []);
  // Arrow-key moves are moves to the next seat.
  move(g, 'Eve', 4);
  assert.deepEqual(order(g), ['Ben', 'Cal', 'Ann', 'Eve', 'Dee']);
});

void test('the Storyteller can seat a player who has no seat', () => {
  const g = lobby();
  g.players[1].seat = 0;
  assert.equal(move(g, 'Ben', 5), 'Seated Ben in seat 5.');
  assert.deepEqual(order(g), ['Ann', 'Cal', 'Dee', 'Eve', 'Ben']);
});

void test('moveSeat is refused outside the lobby, for players and for a seat out of range', () => {
  const g = lobby();
  const before = seats(g);
  const player = { id: id(g, 'Ben'), host: false };
  assert.throws(() => move(g, 'Ann', 2, player), /Only the Storyteller/);
  for (const seat of [0, 6, 2.5, 'two', undefined])
    assert.throws(() => move(g, 'Ann', seat), /Choose a seat from 1 to 5/);
  assert.throws(
    () =>
      execute(g, host, { action: 'moveSeat', player: 'nobody', seat: 1 }, 10),
    /Player not found/,
  );
  g.phase = 'night';
  assert.throws(() => move(g, 'Ann', 2), /only be changed in the lobby/);
  assert.deepEqual(seats(g), before);
});

void test('the host view offers moveSeat in the lobby only, and the move applies to the latest table', () => {
  const g = lobby();
  const control = view(g, host, 1, 1).controls.find(
    (c) => c.action === 'moveSeat',
  );
  assert.ok(control);
  assert.equal(control.fields.find((f) => f.key === 'seat')?.max, 5);
  assert.ok(
    !view(g, { id: g.players[0].id, host: false }, 1, 1).controls.some(
      (c) => c.action === 'moveSeat',
    ),
  );
  assert.ok(canApplyLatest(host, { action: 'moveSeat', player: 'x', seat: 1 }));
  g.phase = 'discussion';
  assert.ok(!view(g, host, 1, 1).controls.some((c) => c.action === 'moveSeat'));
});

void test('with a player waiting, the seat field reaches the seat after the last', () => {
  const g = lobby();
  g.players[4].seat = 0;
  const control = view(g, host, 1, 1).controls.find(
    (c) => c.action === 'moveSeat',
  );
  assert.equal(control?.fields.find((f) => f.key === 'seat')?.max, 5);
  move(g, 'Eve', 5);
  assert.deepEqual(order(g), ['Ann', 'Ben', 'Cal', 'Dee', 'Eve']);
});

void test('a player without a seat keeps their role and blocks the deal by name', () => {
  const g = lobby();
  g.players[2].role = 'judge';
  g.players[2].shown = 'judge';
  execute(g, { id: g.players[2].id, host: false }, { action: 'leaveSeat' }, 5);
  assert.equal(g.players[2].seat, 0);
  assert.equal(g.players[2].role, 'judge');
  assert.ok(
    setupIssues(g).includes(
      'Cal has no seat yet. Everyone needs a seat before roles are dealt.',
    ),
  );
  assert.ok(view(g, host, 1, 1).issues.some((s) => s.startsWith('Cal has')));
  assert.throws(
    () => execute(g, host, { action: 'start' }, 20),
    /Cal has no seat yet/,
  );
  move(g, 'Cal', 5);
  assert.ok(!setupIssues(g).some((s) => s.includes('no seat')));
});

void test('win hints stay out of the lobby', () => {
  const g = lobby();
  // No Horror is placed yet, which would read "good wins" in play.
  assert.deepEqual(view(g, host, 1, 1).hints, []);
  g.phase = 'discussion';
  assert.ok(view(g, host, 1, 1).hints.includes('No living Horror: good wins.'));
});

void test('Sandbox dummy seats: a new one follows the last seat, removing one keeps the order', () => {
  const g = newGame('SANDBX', 'Tester');
  g.sandbox = true;
  for (const name of ['D1', 'D2', 'D3'])
    execute(g, host, { action: 'addDummy', name }, 1);
  move(g, 'D3', 1);
  // D2 leaves their seat from their own point of view.
  execute(g, { id: id(g, 'D2'), host: false }, { action: 'leaveSeat' }, 2);
  execute(g, host, { action: 'addDummy', name: 'D4' }, 3);
  assert.deepEqual(seats(g), { D1: 2, D2: 0, D3: 1, D4: 3 });
  execute(g, host, { action: 'removeDummy', player: id(g, 'D1') }, 4);
  assert.deepEqual(seats(g), { D2: 0, D3: 1, D4: 2 });
});
