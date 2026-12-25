import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  glideLeft,
  glideStart,
  pourBetween,
  slideBlocker,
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
