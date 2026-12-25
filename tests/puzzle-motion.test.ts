import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  glideLeft,
  glideStart,
  pourBetween,
  settleSwipe,
  slideBlocker,
  slideLength,
  slideSound,
  slideRange,
  swipeOffset,
} from '../lib/rite/motion.ts';
import type { Block } from '../lib/rite/types.ts';

void test('pourBetween names the vial that lost liquid, the one that gained it and the colour', () => {
  const before = [
    { id: 'a', shape: 0, layers: [1, 2, 2] },
    { id: 'b', shape: 0, layers: [2] },
    { id: 'c', shape: 0, layers: [] },
  ];
  const after = [
    { id: 'a', shape: 0, layers: [1] },
    { id: 'b', shape: 0, layers: [2, 2, 2] },
    { id: 'c', shape: 0, layers: [] },
  ];
  assert.deepEqual(pourBetween(before, after), {
    from: 'a',
    to: 'b',
    color: 2,
  });
  // The same shelves, or a reset that refills several vials, is no pour.
  assert.equal(pourBetween(after, after), null);
  assert.equal(pourBetween(before, before.slice(0, 2)), null);
});

void test('glideStart goes on from where a running glide has got to', () => {
  assert.deepEqual(glideStart({ x: 0, y: 0 }, { x: 40, y: 0 }), {
    x: -40,
    y: 0,
  });
  // Half way through a glide that started 40px to the left, the piece is
  // 20px short of its old resting place; a new move continues from there.
  const left = glideLeft({ x: -40, y: 0 }, 0.5);
  assert.deepEqual(left, { x: -20, y: 0 });
  assert.deepEqual(glideStart({ x: 40, y: 0 }, { x: 80, y: 0 }, left), {
    x: -60,
    y: 0,
  });
  assert.deepEqual(glideLeft({ x: 10, y: 10 }, null), { x: 0, y: 0 });
});

const css = readFileSync('app/styles/motion.css', 'utf8');
const section = css.slice(css.indexOf('/* Puzzle moves'));

void test('puzzle motion keyframes move only transform and opacity', () => {
  const frames = [...section.matchAll(/@keyframes ([\w-]+) \{([\s\S]*?)\n\}/g)];
  const names = frames.map(([, name]) => name);
  for (const name of [
    'solved-ring',
    'solved-dim',
    'solved-leave',
    'solved-rise',
  ])
    assert.ok(names.includes(name), `${name} is in the puzzle section`);
  for (const [, name, body] of frames)
    for (const [, property] of body.matchAll(/^\s*([\w-]+):/gm))
      assert.ok(
        ['transform', 'opacity'].includes(property),
        `${name} animates ${property}`,
      );
});

void test('the scripted glides animate only transform and opacity', () => {
  for (const file of [
    'hooks/use-glide.ts',
    'components/rite/night-rite/divination.tsx',
    'components/rite/escape-scene.ts',
  ]) {
    const source = readFileSync(file, 'utf8');
    for (const [, keys] of source.matchAll(/\.animate\(\s*\[([\s\S]*?)\]\s*,/g))
      for (const [, property] of keys.matchAll(/([a-zA-Z]+):/g))
        assert.ok(
          ['transform', 'opacity', 'offset', 'easing'].includes(property),
          `${file} animates ${property}`,
        );
  }
});

void test('slideBlocker finds the piece in the way, or none at the edge or across the axis', () => {
  const blocks = [
    { id: 'a', kind: 'wood', x: 0, y: 0, len: 2, horiz: true },
    { id: 'b', kind: 'wood', x: 3, y: 0, len: 2, horiz: false },
    { id: 'c', kind: 'wood', x: 0, y: 2, len: 3, horiz: false },
  ] as Block[];
  // Sliding a right by two runs into b.
  assert.deepEqual(slideBlocker(blocks, { block: 'a', x: 2, y: 0 }), {
    blocker: 'b',
    dx: 1,
    dy: 0,
  });
  // A legal slide has no blocker.
  assert.deepEqual(slideBlocker(blocks, { block: 'a', x: 1, y: 0 }), {
    dx: 0,
    dy: 0,
  });
  // The edge stops it, and a push across its axis has nothing in the way.
  assert.deepEqual(slideBlocker(blocks, { block: 'a', x: -1, y: 0 }), {
    dx: -1,
    dy: 0,
  });
  assert.deepEqual(slideBlocker(blocks, { block: 'a', x: 0, y: 1 }), {
    dx: 0,
    dy: 1,
  });
  // Up two rows from row 2, c meets a.
  assert.deepEqual(
    slideBlocker(blocks, { block: 'c', x: 0, y: 0 }).blocker,
    'a',
  );
});

void test('a block reaches as far as the blocks and the edge of its own board allow', () => {
  const blocks = [
    { id: 'a', kind: 'wood', x: 1, y: 0, len: 2, horiz: true },
    { id: 'b', kind: 'wood', x: 1, y: 2, len: 2, horiz: false },
  ] as Block[];
  assert.deepEqual(slideRange(blocks, blocks[0], 5), { min: -1, max: 2 });
  assert.deepEqual(slideRange(blocks, blocks[0], 7), { min: -1, max: 4 });
  assert.deepEqual(slideRange(blocks, blocks[1], 5), { min: -1, max: 1 });
  // The last column of a 7 by 7 board holds a blocker like any other.
  const wide = [
    { id: 'a', kind: 'wood', x: 4, y: 0, len: 2, horiz: true },
    { id: 'b', kind: 'wood', x: 6, y: 0, len: 2, horiz: false },
  ] as Block[];
  assert.equal(slideBlocker(wide, { block: 'a', x: 5, y: 0 }, 7).blocker, 'b');
});

void test('a swipe settles on the nearest space within reach', () => {
  const swipe = (travel: number, ms = 1000, range = { min: -1, max: 2 }) =>
    settleSwipe({ travel, ms, range, cell: 50 });
  assert.deepEqual(swipe(70), { cells: 1, blocked: 0 });
  assert.deepEqual(swipe(80), { cells: 2, blocked: 0 });
  // Held back by what blocks it, however far the finger goes.
  assert.equal(swipeOffset(400, { min: -1, max: 2 }, 50), 100);
  assert.deepEqual(swipe(400), { cells: 2, blocked: 0 });
  assert.deepEqual(swipe(-400), { cells: -1, blocked: 0 });
  assert.deepEqual(swipe(20), { cells: 0, blocked: 0 });
});

void test('a short quick swipe goes one space, only where there is room', () => {
  const flick = (travel: number, range = { min: 0, max: 2 }) =>
    settleSwipe({ travel, ms: 100, range, cell: 50 });
  assert.deepEqual(flick(10), { cells: 1, blocked: 0 });
  assert.deepEqual(flick(8), { cells: 0, blocked: 0 });
  assert.deepEqual(flick(-20), { cells: 0, blocked: -1 });
  assert.deepEqual(
    settleSwipe({ travel: 10, ms: 300, range: { min: 0, max: 2 }, cell: 50 }),
    { cells: 0, blocked: 0 },
  );
});

void test('a push with no room is refused once it is more than a wobble', () => {
  const push = (travel: number) =>
    settleSwipe({ travel, ms: 1000, range: { min: 0, max: 0 }, cell: 50 });
  assert.deepEqual(push(30), { cells: 0, blocked: 1 });
  assert.deepEqual(push(-30), { cells: 0, blocked: -1 });
  assert.deepEqual(push(10), { cells: 0, blocked: 0 });
});

void test('a longer slide sounds longer and deeper than a one-space slide', () => {
  const at = (x: number): Block[] => [
    { id: 'a', kind: 'car', x, y: 0, len: 2, horiz: true },
    { id: 'b', kind: 'car', x: 5, y: 1, len: 3, horiz: false },
  ];
  assert.equal(slideLength(at(1), at(1)), 0);
  assert.equal(slideLength(at(3), at(0)), 3);
  const rates = [1, 2, 3, 4, 5].map((spaces) => slideSound(spaces).rate);
  assert.equal(rates[1], 1);
  assert.deepEqual(
    rates,
    rates.toSorted((a, b) => b - a),
  );
  assert.ok(rates[0] < 1.2 && rates[4] > 0.7);
});
