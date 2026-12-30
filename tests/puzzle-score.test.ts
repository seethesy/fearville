import { test } from 'node:test';
import assert from 'node:assert/strict';
import { effortOf, scaleOf, scorePuzzle } from '../lib/puzzles/score.ts';
void test('active seconds and difficulty at every level', () => {
  [6000, 5500, 5000, 4500, 4000, 3500, 3000, 2500, 2000, 1000].forEach(
    (rate, i) => {
      const score = scorePuzzle(i + 1, 60999, { par: 1, moves: 1 });
      assert.equal(score.time, 30000 - rate);
      assert.equal(score.modifier, 1 + i / 2);
    },
  );
  assert.equal(scorePuzzle(10, 150000, { par: 1, moves: 1 }).time, 27500);
  assert.equal(scorePuzzle(1, 300000, { par: 1, moves: 1 }).time, 0);
  assert.deepEqual(scorePuzzle(4, 108000, { par: 17, moves: 20 }), {
    time: 21900,
    effort: 42500,
    modifier: 2.5,
    total: 161000,
    stars: 3,
  });
  assert.equal(scorePuzzle(2, 1000, { par: 1, moves: 3 }).total, 69863);
});
/** The accuracy left after 0, 1, 2 … mistakes. */
const ACCURACY = [
  50000, 40000, 30000, 24000, 18000, 12000, 10000, 8000, 6000, 4000, 2000, 0, 0,
];
void test('wrong checks, floors and star boundaries', () => {
  // The last check of a solved case was right.
  ACCURACY.forEach((points, wrong) => {
    const effort = effortOf('grid', undefined, { moves: 9, checks: wrong + 1 });
    assert.equal(scorePuzzle(1, 0, effort).effort, points);
  });
  for (const n of [43999, 44000, 63999, 64000]) {
    const s = scorePuzzle(1, 0, { par: n - 30000, moves: 50000 });
    assert.equal(s.stars, n < 44000 ? 1 : n < 64000 ? 2 : 3);
    assert.equal(s.next, n < 44000 ? 44000 : n < 64000 ? 64000 : undefined);
  }
});
void test('every mistake at Lost Souls and Seal of Warding counts, the first one too', () => {
  for (const game of ['souls', 'seal'] as const)
    ACCURACY.forEach((points, checks) => {
      const effort = effortOf(game, undefined, { moves: 40, checks });
      const score = scorePuzzle(2, 90_000, effort);
      assert.equal(score.effort, points);
      // Time is its own part, whatever went wrong.
      assert.equal(score.time, 21750);
      assert.equal(score.total, (21750 + points) * 1.5);
    });
});
void test('Spellcaster is judged by its time, and a little by ten extra words', () => {
  const score = (level: number, seconds: number, checks: number) =>
    scorePuzzle(
      level,
      seconds * 1000,
      effortOf('spell', undefined, { moves: 9, checks }),
    );
  assert.deepEqual(score(3, 62, 1), {
    time: 44833,
    effort: 0,
    extras: 250,
    modifier: 2,
    total: 90166,
    stars: 3,
  });
  assert.deepEqual(
    [0, 10, 11, 40].map((extras) => score(1, 0, extras).extras),
    [0, 2500, 2500, 2500],
  );
  // Ten minutes leave nothing for time, and it still counts as solved.
  assert.deepEqual(score(1, 600, 2), {
    time: 0,
    effort: 0,
    extras: 500,
    modifier: 1,
    total: 500,
    stars: 1,
    next: 27500,
  });
  assert.equal(score(10, 60, 0).total, 49000 * 5.5);
});
void test('its stars come at the same shares of its own full score', () => {
  // The time part falls 100 a second here; ten extra words fill it up.
  const { stars, most } = scaleOf('spell');
  assert.deepEqual([stars, most], [[27500, 40000], 52500]);
  assert.deepEqual(scaleOf('lab'), {
    time: 30000,
    stars: [44000, 64000],
    most: 80000,
  });
  const at = (seconds: number, extras: number) =>
    scorePuzzle(1, seconds * 1000, { extras });
  assert.deepEqual(
    [
      at(226, 0),
      at(225, 0),
      at(101, 0),
      at(100, 0),
      at(127, 10),
      at(125, 10),
    ].map(({ total, stars: won, next }) => [total, won, next]),
    [
      [27400, 1, 27500],
      [27500, 2, 40000],
      [39900, 2, 40000],
      [40000, 3, undefined],
      [39800, 2, 40000],
      [40000, 3, undefined],
    ],
  );
});
