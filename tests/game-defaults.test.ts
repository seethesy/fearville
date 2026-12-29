// Nomination restart, min:sec timers and the Night Rite default.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, newPlayer } from '../lib/game/types.ts';
import { execute } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { DEFAULT_CONFIG } from '../lib/rite/types.ts';
import { formatTimer, parseTimer } from '../lib/game/timer-format.ts';

const host = { id: 'host', host: true };
const timers = (discussion: string | number) => ({
  action: 'configure',
  nightChoice: '1:00',
  discovery: '3:00',
  discussion,
  nomination: '1:00',
  defense: '1:00',
  voting: '1:00',
});

function table() {
  const g = newGame('DFLTS', 'Host');
  g.players = Array.from({ length: 5 }, (_, i) =>
    newPlayer('Voter ' + i, i + 1),
  );
  return g;
}

void test('a finished vote restarts nominations at the full nomination time', () => {
  const g = table();
  g.day = 1;
  g.phase = 'nomination';
  // 0:20 left of a 1:00 nomination timer.
  g.deadline = 20_000;
  g.remaining = 20;
  execute(
    g,
    host,
    { action: 'nominate', by: g.players[1].id, target: g.players[0].id },
    0,
  );
  assert.equal(g.nominationRemaining, 20);
  g.phase = 'voting';
  g.deadline = 100_000;
  for (const i of [1, 2, 3, 4])
    execute(
      g,
      { id: g.players[i].id, host: false },
      { action: 'vote', yes: false, ballot: g.active!.id },
      1_000,
    );
  execute(g, host, { action: 'advance' }, 1_000);
  assert.equal(g.active, null);
  assert.equal(g.phase, 'nomination');
  assert.equal(g.remaining, 60);
  assert.equal(g.deadline, 1_000 + 60_000);
});

void test('new tables show the default timers as min:sec', () => {
  const g = table();
  const control = view(g, host, 1, 0).controls.find(
    (c) => c.action === 'configure',
  );
  assert.ok(control);
  const values = Object.fromEntries(
    control.fields.map((f) => [f.key, f.value]),
  );
  assert.deepEqual(
    [
      values.discovery,
      values.discussion,
      values.nomination,
      values.defense,
      values.voting,
      values.nightChoice,
    ],
    ['3:00', '2:00', '1:00', '1:00', '1:00', '1:00'],
  );
});

void test('timer settings accept min:sec or plain seconds within 5 s to 60 min', () => {
  const g = table();
  execute(g, host, timers('2:30'), 1);
  assert.equal(g.timers.discussion, 150);
  execute(g, host, timers('150'), 2);
  assert.equal(g.timers.discussion, 150);
  execute(g, host, timers(150), 3);
  assert.equal(g.timers.discussion, 150);
  assert.throws(
    () => execute(g, host, timers('0:04'), 4),
    /Each timer must be 5–3600 seconds/,
  );
  assert.throws(
    () => execute(g, host, timers('60:01'), 5),
    /Each timer must be 5–3600 seconds/,
  );
  assert.throws(
    () => execute(g, host, timers('1:75'), 6),
    /Each timer must be 5–3600 seconds/,
  );
  assert.equal(g.timers.discussion, 150);
});

void test('formatTimer and parseTimer round-trip', () => {
  assert.equal(formatTimer(180), '3:00');
  assert.equal(formatTimer(45), '0:45');
  assert.equal(formatTimer(3600), '60:00');
  assert.equal(formatTimer(-3), '0:00');
  assert.equal(parseTimer(' 2:30 '), 150);
  assert.equal(parseTimer('0:05'), 5);
  assert.ok(Number.isNaN(parseTimer('2:3')));
  assert.ok(Number.isNaN(parseTimer('abc')));
  assert.ok(Number.isNaN(parseTimer(1.5)));
});

void test('the Night Rite is off by default', () => {
  assert.equal(DEFAULT_CONFIG.enabled, false);
  const g = table();
  assert.equal(g.rite, undefined);
  assert.equal(view(g, host, 1, 0).rite?.config?.enabled ?? false, false);
});
