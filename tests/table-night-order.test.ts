import test from 'node:test';
import assert from 'node:assert/strict';

import {
  concernsOf,
  nightTimeline,
  stepStatus,
  type NightTask,
} from '../app/table/page/night-order.ts';

const task = (key: string, done: boolean, extra: Partial<NightTask> = {}) => ({
  key,
  name: key,
  done,
  ...extra,
});
const keys = (tasks: { key: string }[]) => tasks.map((t) => t.key);
const names: Record<string, string> = { p5: 'Player 5' };
const name = (id: string) => names[id] ?? 'Unknown';

void test('the night timeline shows the latest done task, the current step and the rest in order', () => {
  const order = [
    task('a', true),
    task('b', true),
    task('c', true),
    task('d', false),
    task('e', false),
    task('f', false),
  ];
  const folded = nightTimeline(order, false);
  assert.deepEqual(keys(folded.done), ['c']);
  assert.equal(folded.earlier, 2);
  assert.equal(folded.folded, 2);
  assert.equal(folded.current?.key, 'd');
  assert.deepEqual(keys(folded.upcoming), ['e', 'f']);

  const open = nightTimeline(order, true);
  assert.deepEqual(keys(open.done), ['a', 'b', 'c']);
  assert.equal(open.earlier, 2);
  assert.equal(open.folded, 0);
});

void test('the night timeline folds nothing at the start of the night', () => {
  const start = nightTimeline([task('a', false), task('b', false)], false);
  assert.deepEqual(start.done, []);
  assert.equal(start.earlier, 0);
  assert.equal(start.current?.key, 'a');
  assert.deepEqual(keys(start.upcoming), ['b']);
  const one = nightTimeline([task('a', true), task('b', false)], false);
  assert.deepEqual(keys(one.done), ['a']);
  assert.equal(one.earlier, 0);
});

void test('a finished night has no current task and keeps a task done after a deferral in place', () => {
  const finished = nightTimeline([task('a', true), task('b', true)], false);
  assert.equal(finished.current, null);
  assert.deepEqual(keys(finished.done), ['b']);
  assert.deepEqual(finished.upcoming, []);
  const deferred = nightTimeline(
    [task('a', true), task('b', false), task('c', true)],
    false,
  );
  assert.equal(deferred.current?.key, 'b');
  assert.deepEqual(keys(deferred.upcoming), ['c']);
});

void test('a task concerns its listed players, or its acting player', () => {
  assert.deepEqual(
    concernsOf(task('minioninfo', false, { concerns: ['h1', 'h2'] })),
    ['h1', 'h2'],
  );
  assert.deepEqual(concernsOf(task('monster:p5', false, { player: 'p5' })), [
    'p5',
  ]);
  assert.deepEqual(concernsOf(task('deaths', false, { player: '' })), []);
});

void test('the current step says whose choice it waits for, or that it arrived', () => {
  const asks = task('monster:p5', false, { player: 'p5', asksChoice: true });
  assert.equal(
    stepStatus(asks, false, name),
    'Waiting for Player 5’s choice, or enter it yourself.',
  );
  assert.equal(
    stepStatus(asks, true, name),
    'Player 5 sent their choice. Open the task to review it.',
  );
  // A task with no choice to wait for needs no line.
  assert.equal(
    stepStatus(task('minioninfo', false, { player: '' }), false, name),
    '',
  );
  assert.equal(
    stepStatus(task('judge:p5', false, { player: 'p5' }), false, name),
    '',
  );
});
