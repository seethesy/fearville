// FEAR-80: the table object counts table actions per credential in memory.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ActionLimiter } from '../lib/game/table-object/rate.ts';
import { RATE_LIMITED } from '../lib/http/response.ts';

void test('the 601st action in a minute from one credential is refused', () => {
  const limiter = new ActionLimiter(600);
  const now = 60_000 * 1000;
  for (let i = 0; i < 600; i++) limiter.count('a', now + i);
  assert.throws(() => limiter.count('a', now + 700), { message: RATE_LIMITED });
  // Other credentials keep their own budget.
  limiter.count('b', now + 701);
});

void test('a new minute starts a new window', () => {
  const limiter = new ActionLimiter(1);
  limiter.count('a', 59_999);
  assert.throws(() => limiter.count('a', 59_999), { message: RATE_LIMITED });
  limiter.count('a', 60_000);
});
