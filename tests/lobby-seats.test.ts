import test from 'node:test';
import assert from 'node:assert/strict';

import { lobbySeats } from '../app/table/page/lobby-seats.ts';
import { ringAtFire } from '../app/table/page/use-ring-at-fire.ts';

const players = (...seats: number[]) =>
  seats.map((seat, i) => ({ id: `p${i}`, seat }));

void test('the ring shows five seats at least, one per player who joined and up to the highest seat taken', () => {
  assert.equal(lobbySeats(players(1, 2)).count, 5);
  assert.equal(lobbySeats(players(1, 2, 3, 4, 5, 0)).count, 6);
  assert.equal(lobbySeats(players(9, 2)).count, 9);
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

void test('the ring moves down to a fire below it, and a fire above it grows to meet it', () => {
  // On a computer the fire burns 393px down.
  const computer = ringAtFire(300, 1280);
  assert.deepEqual(computer, { drop: 93, fire: 0 });
  // On a narrow phone the ring's middle is far under the fire.
  assert.deepEqual(ringAtFire(350, 320), { drop: 0, fire: 350 });
  // Too far for the picture to follow: both stay where they are.
  assert.deepEqual(ringAtFire(900, 320), { drop: 0, fire: 0 });
});
