import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pendingState } from '../app/table/page/pending.ts';

void test('pendingState: a just-acknowledged dialog action shows done and blocks nothing else', () => {
  const done = new Map([['host', 'advance']]);
  assert.equal(pendingState(new Map(), 'host', 'advance', done), 'done');
  assert.equal(pendingState(new Map(), 'host', 'pause', done), 'idle');
  // A new action in flight under the same key wins over the done state.
  const pending = new Map([['host', 'pause']]);
  assert.equal(pendingState(pending, 'host', 'pause', done), 'sending');
  assert.equal(pendingState(pending, 'host', 'advance', done), 'blocked');
});

const css = readFileSync('app/styles/motion.css', 'utf8');
// The Taps section runs until the next moment's section.
const tapsStart = css.indexOf('/* Taps.');
const tapsEnd = css.indexOf('/* Page changes', tapsStart);
const taps = css.slice(tapsStart, tapsEnd < 0 ? undefined : tapsEnd);

void test('tap keyframes move only transform and opacity', () => {
  const frames = [
    ...taps.matchAll(/@keyframes (tap-[\w-]+) \{([\s\S]*?)\n\}/g),
  ];
  assert.ok(frames.length >= 5);
  for (const [, name, body] of frames) {
    const properties = [...body.matchAll(/^\s*([\w-]+):/gm)].map((m) => m[1]);
    for (const property of properties)
      assert.ok(
        ['opacity', 'transform'].includes(property),
        `${name} animates ${property}`,
      );
  }
});

void test('tap transitions and animations run on the shared motion tokens', () => {
  for (const [, value] of taps.matchAll(/^\s*transition: ([^;]+);/gm))
    assert.match(
      value,
      /^(transform|rotate) var\(--motion-[\w-]+\) var\(--ease-[\w-]+\)$/,
    );
  for (const [, value] of taps.matchAll(/^\s*animation: ([^;]+);/gm))
    assert.match(
      value,
      /^tap-[\w-]+ var\(--motion-[\w-]+\) var\(--ease-[\w-]+\)( forwards)?$/,
    );
});

void test('Reduce motion zeroes every token the taps use', () => {
  const tokens = new Set(
    [...taps.matchAll(/var\((--motion-[\w-]+)\)/g)].map((m) => m[1]),
  );
  const reduce = css.slice(
    css.indexOf('.reduce-motion,'),
    css.indexOf('/* Taps.'),
  );
  for (const token of tokens) assert.match(reduce, new RegExp(`${token}: 0ms`));
});
