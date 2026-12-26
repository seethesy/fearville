import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scorePuzzle } from '../lib/puzzles/score.ts';
void test('active seconds and difficulty at every level', () => {
  [6000, 5500, 5000, 4500, 4000, 3500, 3000, 2500, 2000, 1000].forEach(
    (rate, i) => {
      const score = scorePuzzle(i + 1, 60999, 1, 1, 0);
      assert.equal(score.time, 30000 - rate);
      assert.equal(score.modifier, 1 + i / 2);
    },
  );
  assert.equal(scorePuzzle(10, 150000, 1, 1, 0).time, 27500);
  assert.equal(scorePuzzle(1, 300000, 1, 1, 0).time, 0);
  assert.deepEqual(scorePuzzle(4, 108000, 17, 20, 0), {
    time: 21900,
    effort: 42500,
    modifier: 2.5,
    total: 161000,
    stars: 3,
  });
  assert.equal(scorePuzzle(2, 1000, 1, 3, 0).total, 69863);
});
void test('wrong checks, floors and star boundaries', () => {
  [
    50000, 40000, 30000, 24000, 18000, 12000, 10000, 8000, 6000, 4000, 2000, 0,
    0,
  ].forEach((points, i) =>
    assert.equal(scorePuzzle(1, 0, undefined, 0, i + 1).effort, points),
  );
  for (const n of [43999, 44000, 63999, 64000]) {
    const s = scorePuzzle(1, 0, n - 30000, 50000, 0);
    assert.equal(s.stars, n < 44000 ? 1 : n < 64000 ? 2 : 3);
    assert.equal(s.next, n < 44000 ? 44000 : n < 64000 ? 64000 : undefined);
  }
});
