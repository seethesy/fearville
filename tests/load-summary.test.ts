import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSummary } from '../scripts/load-summary.mjs';

const report = (over = {}) => ({
  startedAt: '2030-01-01T09:23:00.000Z',
  build: 'abc123',
  tables: 2,
  players: 18,
  cycles: 2,
  rtt: { p50: 40.04, p95: 90, p99: 140 },
  push: { p50: 50, p95: 95.5, p99: 150 },
  errors: [] as Record<string, unknown>[],
  reconnects: 1,
  passed: true,
  ...over,
});

void test('the load summary shows every number beside the previous scheduled run', () => {
  const text = loadSummary(
    report(),
    report({ build: 'old999', rtt: { p50: 30, p95: 80, p99: 120 } }),
  );
  assert.match(text, /load: passed/);
  assert.match(text, /\| Build \| abc123 \| old999 \|/);
  assert.match(text, /\| Action round trip p50 \| 40\.0 ms \| 30\.0 ms \|/);
  assert.match(text, /p95 \(under 150 ms\) \| 90\.0 ms \| 80\.0 ms \|/);
  assert.match(text, /\| Fan-out p95 \| 95\.5 ms \| 95\.5 ms \|/);
  assert.match(text, /\| Errors \| 0 \| 0 \|/);
  assert.match(text, /\| Reconnects \| 1 \| 1 \|/);
});

void test('the first scheduled run says there is nothing to compare with', () => {
  const text = loadSummary(report());
  assert.match(text, /\| Build \| abc123 \|\n/);
  assert.match(text, /No result of an earlier scheduled run/);
});

void test('a failed run names its errors once each, and says when the account is signed out', () => {
  const rejected = {
    kind: 'rejected',
    action: 'vote',
    reason: 'Voting is not open.',
  };
  const text = loadSummary(
    report({
      passed: false,
      rtt: undefined,
      errors: [
        rejected,
        rejected,
        {
          kind: 'setup-failed',
          stage: 'create',
          message: 'Load session create failed with HTTP 401.',
        },
      ],
    }),
  );
  assert.match(text, /load: failed/);
  assert.match(text, /round trip p50 \| n\/a \|/);
  assert.match(text, /- 2 × rejected, vote, Voting is not open\./);
  assert.match(text, /The load account is signed out/);
  assert.match(loadSummary(null), /ended before it wrote a result/);
});
