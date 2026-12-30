// Which moment of the cauldron a cast, a repeat and a shuffle play.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  againMoment,
  fillMoment,
  shuffled,
  shuffleMoment,
  wordMoment,
  type FillMoment,
} from '../lib/puzzles/spell/moments.ts';

void test('a right word plays by its length, but for the longest and the last', () => {
  assert.deepEqual(
    [3, 4, 5, 6, 7, 8].map((length) => wordMoment(length, 8, false)),
    ['fireflies', 'embers', 'irons', 'irons', 'irons', 'ring'],
  );
  assert.equal(wordMoment(6, 6, false), 'ring');
  assert.equal(wordMoment(6, 6, true), 'last');
  assert.equal(wordMoment(3, 6, true), 'last');
});

void test('its blank fills in keeping with it, the quill and the ink by turns', () => {
  assert.equal(fillMoment('fireflies', 'quill'), 'carry');
  assert.equal(fillMoment('irons', undefined), 'burn');
  assert.equal(fillMoment('last', 'seep'), 'burn');
  let before: FillMoment | undefined;
  const turns = Array.from(
    { length: 4 },
    () => (before = fillMoment('embers', before)),
  );
  assert.deepEqual(turns, ['quill', 'seep', 'quill', 'seep']);
});

void test('a word cast again glints, then hops, then lies on the coals', () => {
  assert.deepEqual([1, 2, 3, 9].map(againMoment), [
    'glint',
    'hop',
    'coals',
    'coals',
  ]);
});

void test('a shuffle never plays as the one before it did, and every ring is new', () => {
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const seen = new Set<string>();
  let before = shuffleMoment(undefined, random);
  for (let i = 0; i < 200; i++) {
    const next = shuffleMoment(before, random);
    assert.notEqual(next, before);
    seen.add((before = next));
    const order = shuffled(6 + (i % 3), random);
    assert.deepEqual(
      order.toSorted((a, b) => a - b),
      [...order.keys()],
    );
    assert.ok(order.filter((from, to) => from === to).length <= 1);
  }
  assert.equal(seen.size, 3);
});
