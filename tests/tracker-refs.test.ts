// The tracker reference check flags Linear keys but allows the placeholder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { findTrackerRefs } from '../scripts/check-tracker-refs.mjs';

void test('flags issue and project keys with their line', () => {
  assert.deepEqual(findTrackerRefs('ok\n// See FEAR-12 and P-FEAR-7.'), [
    { line: 2, key: 'FEAR-12' },
    { line: 2, key: 'P-FEAR-7' },
  ]);
});

void test('allows the FEAR-123 placeholder and FEAR-n', () => {
  assert.deepEqual(findTrackerRefs('`FEAR-123: ...`, Fixes FEAR-n'), []);
});
