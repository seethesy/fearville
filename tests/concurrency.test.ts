import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canApplyLatest,
  canApplyUnchangedEdit,
  decidedOn,
  sawTableAsItStands,
} from '../lib/game/concurrency.ts';
import { execute, nightChoiceTask, tasks } from '../lib/game/engine.ts';
import { seatId } from '../lib/game/storyteller/fixture.ts';
import { controls } from '../lib/game/view.ts';
import { newGame, newPlayer } from '../lib/game/types.ts';
import { FakeTable } from './director-table.ts';

const host = { id: 'host', host: true };

void test('only safe Storyteller actions can use the latest table state', () => {
  assert.equal(
    canApplyLatest(host, { action: 'pause', phaseToken: '1:1:night' }),
    true,
  );
  assert.equal(
    canApplyLatest(host, { action: 'night', task: 'doctor:p1', night: 1 }),
    true,
  );
  assert.equal(
    canApplyLatest(host, { action: 'resolveDeath', death: 'death-1' }),
    true,
  );
  assert.equal(canApplyLatest(host, { action: 'nightSkip' }), false);
  assert.equal(canApplyLatest(host, { action: 'night', task: '' }), false);
  assert.equal(canApplyLatest(host, { action: 'pause' }), false);
  assert.equal(canApplyLatest(host, { action: 'edit' }), false);
  assert.equal(canApplyLatest(host, { action: 'start' }), false);
  assert.equal(
    canApplyLatest(
      { id: 'player', host: false },
      { action: 'pause', phaseToken: '1:1:night' },
    ),
    false,
  );
  assert.equal(
    canApplyLatest(
      { id: 'player', host: false },
      { action: 'nominate', target: 'p2' },
    ),
    true,
  );
  assert.equal(
    canApplyLatest(
      { id: 'player', host: false },
      { action: 'researcherDeclare' },
    ),
    true,
  );
});

void test('a deferred or skipped task cannot silently switch targets', () => {
  const g = newGame('TASK', 'Host');
  g.players = ['hoflibrarian', 'teacher', 'judge', 'basilisk', 'monster'].map(
    (id, index) => ({
      ...newPlayer(`P${index + 1}`, index + 1),
      role: id,
      shown: id,
    }),
  );
  execute(g, host, { action: 'start', override: true }, 1);
  g.nightChoiceDeadline = 2;
  const current = tasks(g).find((task) => !task.done)!;
  assert.throws(
    () => execute(g, host, { action: 'nightDefer', task: 'other-task' }, 2),
    /active night task changed/,
  );
  assert.throws(
    () => execute(g, host, { action: 'nightSkip', task: 'other-task' }, 3),
    /active night task changed/,
  );
  execute(g, host, { action: 'nightDefer', task: current.key }, 4);
  assert.notEqual(tasks(g).find((task) => !task.done)?.key, current.key);
});

void test('a stale seat edit can follow unrelated changes without overwriting another edit', () => {
  const g = newGame('EDIT', 'Host');
  g.players = ['hoflibrarian', 'teacher', 'judge', 'basilisk', 'monster'].map(
    (id, index) => ({
      ...newPlayer(`P${index + 1}`, index + 1),
      role: id,
      shown: id,
    }),
  );
  const player = g.players[0];
  const edit = controls(g, host).find(
    (control) =>
      control.action === 'edit' && control.fields[0]?.value === player.id,
  )!;
  const base = Object.fromEntries(
    edit.fields.map((field) => [field.key, field.value ?? '']),
  );
  const command = { action: 'edit', player: player.id, base };
  g.day = 2;
  assert.equal(canApplyUnchangedEdit(g, host, command), true);
  player.notes = 'A newer Storyteller note';
  assert.equal(canApplyUnchangedEdit(g, host, command), false);
  assert.equal(
    canApplyUnchangedEdit(g, { id: player.id, host: false }, command),
    false,
  );
});

void test('a timer correction cannot carry into a later phase', () => {
  const g = newGame('TIMER', 'Host');
  g.phase = 'discussion';
  g.day = 2;
  g.night = 2;
  g.deadline = 120000;
  assert.throws(
    () =>
      execute(
        g,
        host,
        { action: 'extend', seconds: 30, phaseToken: '1:1:discussion' },
        10,
      ),
    /phase changed/,
  );
  execute(
    g,
    host,
    { action: 'extend', seconds: 30, phaseToken: '2:2:discussion' },
    11,
  );
  assert.equal(g.deadline, 150000);
});

void test('an automatic table refuses the Storyteller commands that could otherwise apply to the latest state', async () => {
  const table = FakeTable.automatic();
  const detective = nightChoiceTask(table.game, seatId(5))!;
  await table.act(
    { id: seatId(5), host: false },
    {
      action: 'nightChoice',
      task: detective.key,
      round: detective.round,
      target: seatId(2),
      target2: seatId(4),
    },
    10,
  );
  const night = { action: 'night', task: 'minioninfo', night: 1 };
  // The command names its task, so it would be let through as current.
  assert.equal(canApplyLatest(host, night), true);
  await assert.rejects(table.act(host, night, 60_001), /runs itself/);
  assert.deepEqual(table.game.done, []);
  // The server's own turn takes that step, once, however many wakes ask.
  await Promise.all([table.alarm(60_001), table.alarm(60_001)]);
  assert.equal(
    table.director!.receipts.filter((r) => r.key.endsWith('/minioninfo'))
      .length,
    1,
  );
  assert.equal(table.game.done.filter((k) => k === 'minioninfo').length, 1);
});

void test('chat, notes, avatars, puzzles and a running countdown leave what setup is decided on unchanged', () => {
  const game = newGame('BASIS', 'Host');
  game.players.push(newPlayer('Ada', 1), newPlayer('Ben', 2));
  const basis = decidedOn(game);
  const noise = structuredClone(game);
  noise.messages.push({
    id: 'm1',
    from: noise.players[0]!.id,
    to: 'all',
    text: 'Hello',
    at: 5,
  } as never);
  noise.log.push({ id: 'l1', text: 'Ada joined.', at: 5 } as never);
  noise.history.push({ id: 'h1', text: 'Earlier', before: '{}', at: 5 });
  noise.notebooks = { [noise.players[0]!.id]: {} as never };
  noise.players[0]!.notes = 'Watch this seat';
  noise.players[1]!.avatar = 'scarf:sea';
  noise.remaining = 12;
  noise.deadline = 99;
  noise.rite = { preparing: {} } as never;
  assert.equal(decidedOn(noise), basis);

  const changes: ((g: typeof game) => void)[] = [
    (g) => g.players.push(newPlayer('Cy', 3)),
    (g) => g.players.pop(),
    (g) => (g.players[0]!.seat = 3),
    (g) => (g.players[0]!.name = 'Adah'),
    (g) => (g.players[0]!.role = 'mortician'),
    (g) => (g.script = 'horrorsPlus'),
    (g) => (g.timers.discussion = 90),
    (g) => (g.roleDistribution = { good: 1 } as never),
    (g) => (g.phase = 'night'),
  ];
  for (const change of changes) {
    const changed = structuredClone(game);
    change(changed);
    assert.notEqual(decidedOn(changed), basis, String(change));
  }
});

void test('a setup command from an older revision applies only while nothing it is decided on changed since', () => {
  const start = { action: 'start', phaseToken: '0:0:lobby' };
  // Revision 4 last changed the setup; the table is at 7.
  assert.equal(sawTableAsItStands(host, { ...start, version: 4 }, 4, 7), true);
  assert.equal(sawTableAsItStands(host, { ...start, version: 6 }, 4, 7), true);
  assert.equal(sawTableAsItStands(host, { ...start, version: 3 }, 4, 7), false);
  // A revision the table never reached, or none, proves nothing.
  assert.equal(sawTableAsItStands(host, { ...start, version: 8 }, 4, 7), false);
  assert.equal(sawTableAsItStands(host, start, 0, 7), false);
  assert.equal(
    sawTableAsItStands(host, { ...start, version: '6' }, 4, 7),
    false,
  );
  // Only the Storyteller's setup and lifecycle commands are judged this way.
  assert.equal(
    sawTableAsItStands(host, { action: 'edit', version: 6 }, 4, 7),
    false,
  );
  assert.equal(
    sawTableAsItStands(
      { id: 'p1', host: false },
      { ...start, version: 6 },
      4,
      7,
    ),
    false,
  );
  for (const action of [
    'configure',
    'setScript',
    'setRoleDistribution',
    'randomAssign',
    'shuffleRoles',
    'end',
    'overridePhase',
  ])
    assert.equal(
      sawTableAsItStands(host, { action, version: 6 }, 4, 7),
      true,
      action,
    );
  // The role set is sent whole at every tap: the last one sent is kept,
  // whatever revision its tap was made on.
  assert.equal(
    canApplyLatest(host, { action: 'setRoleSet', version: 3 }),
    true,
  );
  // The organizer's start at a table the server runs is a player's
  // command decided on the same thing, so it follows the same rule, and
  // it is never applied to a table whose seats changed since it was sent.
  const organizer = { id: 'p1', host: false };
  const deal = { action: 'startAutomatic' };
  assert.equal(
    sawTableAsItStands(organizer, { ...deal, version: 6 }, 4, 7),
    true,
  );
  assert.equal(
    sawTableAsItStands(organizer, { ...deal, version: 3 }, 4, 7),
    false,
  );
  assert.equal(sawTableAsItStands(organizer, deal, 4, 7), false);
  assert.equal(sawTableAsItStands(host, { ...deal, version: 6 }, 4, 7), false);
  assert.equal(canApplyLatest(organizer, { ...deal, version: 3 }), false);
});
