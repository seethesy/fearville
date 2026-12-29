import test from 'node:test';
import assert from 'node:assert/strict';

import {
  concernsOf,
  lanternLine,
  lanternState,
  nightTimeline,
  openLine,
  resultsWait,
  stillChoosing,
  taskTitle,
  type NightTask,
} from '../app/table/page/night-order.ts';

const task = (key: string, done: boolean, extra: Partial<NightTask> = {}) => ({
  key,
  name: key,
  done,
  ...extra,
});
const keys = (tasks: { key: string }[]) => tasks.map((t) => t.key);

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

void test('a lantern names its role and its player', () => {
  assert.deepEqual(taskTitle({ name: 'Monster · Player 5' }), [
    'Monster',
    'Player 5',
  ]);
  assert.deepEqual(taskTitle({ name: 'Haunt introductions' }), [
    'Haunt introductions',
    '',
  ]);
});

void test('a lantern is lit once done, open when it is next, and says when it was put off', () => {
  const later = task('succubus:p2', false, { later: true });
  assert.equal(lanternState(task('a', true), false), 'done');
  assert.equal(lanternState(task('a', false), true), 'current');
  assert.equal(lanternState(task('a', false), false), 'waiting');
  assert.equal(lanternState(later, false), 'later');
  // Back in hand, it is the open one again.
  assert.equal(lanternState(later, true), 'current');
});

void test('beside a lantern stands its result, the choice sent, or who is still choosing', () => {
  const asks = task('monster:p5', false, { player: 'p5', asksChoice: true });
  const sent = { ...asks, sent: 'Player 3' };
  const quiet = task('minioninfo', false, { player: '' });
  assert.equal(
    lanternLine(task('a', true, { result: 'Player 3' }), true),
    'Player 3',
  );
  assert.equal(lanternLine(task('a', true), false), 'Done');
  for (const [choosing, wait, ready] of [
    [true, 'Choosing', 'Ready'],
    [false, 'No choice sent', ''],
  ] as const) {
    assert.equal(lanternLine(asks, choosing), wait);
    assert.equal(lanternLine(sent, choosing), 'Player 3');
    assert.equal(lanternLine(quiet, choosing), ready);
  }
  assert.equal(openLine(asks, true), 'Choosing');
  assert.equal(openLine(asks, false), 'No choice sent. Choose for them.');
  assert.equal(openLine(sent, true), 'Chose Player 3');
  assert.equal(openLine({ ...asks, sent: 'Passed' }, true), 'Passed');
  assert.equal(openLine(quiet, true), '');
});

void test('the players still choosing are named once each', () => {
  const asks = (player: string, extra: Partial<NightTask> = {}) =>
    task('x:' + player, false, { player, asksChoice: true, ...extra });
  assert.deepEqual(
    stillChoosing([
      asks('p1'),
      asks('p2', { sent: 'Player 3' }),
      asks('p1'),
      asks('p4', { done: true }),
      task('judge:p5', false, { player: 'p5' }),
    ]),
    ['p1'],
  );
});

void test('answers wait from the first finished task until the last', () => {
  const intro = task('minioninfo', true);
  const deaths = task('deaths', false);
  assert.equal(resultsWait([intro, task('judge:a', false), deaths]), false);
  assert.equal(
    resultsWait([intro, task('judge:a', true), task('halo:b', false), deaths]),
    true,
  );
  assert.equal(resultsWait([intro, task('judge:a', true), deaths]), false);
});
