import test from 'node:test';
import assert from 'node:assert/strict';

import { lobbySeats, seatPoint } from '../app/table/page/lobby-seats.ts';

const players = (...seats: number[]) =>
  seats.map((seat, i) => ({ id: `p${i}`, seat }));

void test('the circle shows five seats at least, one per player who joined and up to the highest seat taken', () => {
  assert.equal(lobbySeats(players(1, 2)).count, 5);
  assert.equal(lobbySeats(players(1, 2, 3, 4, 5, 0)).count, 6);
  assert.equal(lobbySeats(players(9, 2)).count, 9);
});

void test('a table with a fixed size shows exactly its seats', () => {
  assert.equal(lobbySeats(players(1, 2), 8).count, 8);
  assert.equal(lobbySeats(players(1, 2, 3, 4, 5, 6, 7, 8), 8).count, 8);
});

void test('seated players come in seat order and the rest are still choosing', () => {
  const { seated, waiting } = lobbySeats(players(4, 0, 1, 0, 2));
  assert.deepEqual(
    seated.map((p) => p.seat),
    [1, 2, 4],
  );
  assert.deepEqual(
    waiting.map((p) => p.id),
    ['p1', 'p3'],
  );
});

void test('seat one stands at the top and the seats go round clockwise', () => {
  const point = (i: number, count: number) =>
    seatPoint(i, count) as Record<string, number>;
  assert.deepEqual(point(0, 4), { '--x': 0, '--y': -1 });
  assert.deepEqual(point(1, 4), { '--x': 1, '--y': 0 });
  assert.deepEqual(point(2, 4), { '--x': 0, '--y': 1 });
  assert.deepEqual(point(3, 4), { '--x': -1, '--y': 0 });
});
