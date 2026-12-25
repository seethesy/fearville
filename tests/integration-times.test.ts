// The order integration suites start in, and what the runner says about lanes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  laneSummary,
  longestFirst,
  timesIn,
  timesLine,
} from '../scripts/integration-times.mjs';

void test('suites start longest first; one with no recorded time counts as the median', () => {
  assert.deepEqual(
    longestFirst(['quick', 'fresh', 'long', 'middle', 'also'], {
      quick: 1,
      middle: 5,
      also: 5,
      long: 30,
    }),
    ['long', 'also', 'fresh', 'middle', 'quick'],
  );
  assert.deepEqual(longestFirst(['b', 'a'], {}), ['a', 'b']);
});

void test('the summary gives every lane its total and warns above 30% over the mean', () => {
  assert.deepEqual(laneSummary([90, 100, 110]), [
    'lanes: lane1 90.0s, lane2 100.0s, lane3 110.0s',
  ]);
  const [, warning, ...rest] = laneSummary([80, 80, 140]);
  assert.match(warning, /^WARNING: lane3 took 40% longer than the mean lane\./);
  assert.deepEqual(rest, []);
});

void test('the line a CI run prints is read back from its log, longest first', () => {
  const line = timesLine({ quick: 0.4, long: 12.5 });
  assert.equal(line.split('\n').length, 1);
  const log = `2026-01-01T00:00:00Z PASS quick (0.4s)\n2026-01-01T00:00:01Z ${line}\n2026-01-01T00:00:02Z integration: 2 passed, 0 failed (20s)\n`;
  assert.deepEqual(Object.entries(timesIn(log) ?? {}), [
    ['long', 12.5],
    ['quick', 0.4],
  ]);
  assert.equal(timesIn('PASS quick (0.4s)'), null);
});
