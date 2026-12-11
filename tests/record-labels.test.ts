import test from 'node:test';
import assert from 'node:assert/strict';
import { countOf } from '../lib/utils.ts';
void test('record counts use the singular for exactly one', () => {
  assert.equal(countOf(1, 'win'), '1 win');
  assert.equal(countOf(1, 'loss', 'losses'), '1 loss');
  assert.equal(countOf(0, 'win'), '0 wins');
  assert.equal(countOf(2, 'loss', 'losses'), '2 losses');
});
