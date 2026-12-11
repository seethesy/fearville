import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { wrapIndex } from '../components/ui/focus-trap.ts';

// FEAR-24: Tab and Shift+Tab wrap inside open modal dialogs.
void test('Tab on the last stop wraps to the first; Shift+Tab on the first wraps to the last', () => {
  assert.equal(wrapIndex(4, 3, false), 0);
  assert.equal(wrapIndex(4, 0, true), 3);
  assert.equal(wrapIndex(1, 0, false), 0);
  assert.equal(wrapIndex(1, 0, true), 0);
});

void test('Tab between inner stops is left to the browser', () => {
  assert.equal(wrapIndex(4, 1, false), null);
  assert.equal(wrapIndex(4, 2, true), null);
  assert.equal(wrapIndex(4, 0, false), null);
  assert.equal(wrapIndex(4, 3, true), null);
});

void test('focus on the dialog container moves to the first or last stop', () => {
  assert.equal(wrapIndex(3, -1, false), 0);
  assert.equal(wrapIndex(3, -1, true), 2);
  assert.equal(wrapIndex(0, -1, false), null);
});

void test('the shared dialog marks modal popups and traps Tab', () => {
  const source = readFileSync(
    new URL('../components/ui/dialog.tsx', import.meta.url),
    'utf8',
  );
  assert.match(source, /aria-modal=\{modal \|\| undefined\}/);
  assert.match(source, /trapTabKey\(event, event\.currentTarget\)/);
});
