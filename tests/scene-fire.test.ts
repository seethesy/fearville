import test from 'node:test';
import assert from 'node:assert/strict';

import { FIRE_DETAIL, fireKeeper } from '../components/scene-fire.ts';

const LAST = FIRE_DETAIL.length - 1;

/** Runs a keeper for `seconds` on a page as fast as `rate` says for each
    detail, and lists the detail at the end of every second. */
function run(seconds: number, rate: (detail: number) => number) {
  const keep = fireKeeper();
  const seen: number[] = [];
  let now = 1000;
  let detail = keep(now);
  for (let second = 1; second <= seconds; second++) {
    while (now < 1000 + second * 1020)
      detail = keep((now += 1000 / rate(detail)));
    seen.push(detail);
  }
  return seen;
}

void test('each step of detail costs less than the one before', () => {
  for (let i = 1; i <= LAST; i++)
    for (const key of ['density', 'rate', 'sparks', 'pieces'] as const)
      assert.ok(FIRE_DETAIL[i][key] < FIRE_DETAIL[i - 1][key], `${key} ${i}`);
});

void test('a smooth page keeps the whole fire', () => {
  assert.deepEqual(
    run(5, () => 60),
    [0, 0, 0, 0, 0],
  );
});

void test('a slow page gives up detail until it is smooth, and no more', () => {
  const seen = run(8, (detail) => [22, 38, 57, 60][detail]);
  assert.equal(seen.at(-1), 2);
  assert.ok(Math.max(...seen) === 2);
});

void test('a screen that is slow by itself settles one step down', () => {
  const seen = run(8, () => 30);
  assert.ok(seen.includes(LAST));
  assert.equal(seen.at(-1), 1);
});

void test('time away from the page is not a slow second', () => {
  const keep = fireKeeper();
  let now = 1000;
  for (let i = 0; i < 40; i++) keep((now += 16));
  keep((now += 60_000));
  for (let i = 0; i < 70; i++) keep((now += 16));
  assert.equal(keep(now + 16), 0);
});
