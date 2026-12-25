import { migratedD1 } from './sqlite-d1.ts';
import {
  createStatements,
  prepareWrite,
  runWrite,
  SESSION_COLUMNS,
  loadStored,
  type SessionRow,
} from '../lib/game/part-store.ts';
import { DIRECTOR_STEPS_PER_WAKE } from '../lib/game/table-object/director.ts';
import { setAutomaticRite } from '../lib/game/storyteller/rite.ts';
import { message } from '../lib/game/engine/shared.ts';
import { removeMember } from '../lib/game/membership.ts';
import { splitGame, assembleGame, PART_LIMIT } from '../lib/game/parts.ts';
import { RECEIPT_LIMIT } from '../lib/game/storyteller/director.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLUS_SETUPS,
  setupsFor,
  setupMatching,
} from '../lib/game/storyteller/setups.ts';
import { chooseSetup } from '../lib/game/storyteller/deal.ts';
import { teamStrength } from '../lib/game/hof/strength.ts';
import { pilot, start, playOut, seat, seen } from './pilot-table.ts';

function secret(id: string, players: number) {
  for (let i = 0; i < 100; i++) {
    const seed = 'plus-' + i;
    if (chooseSetup(seed, players, 'horrorsPlus')?.id === id) return seed;
  }
  throw Error('No deal for ' + id);
}
void test('all fifteen Plus presets and each larger set finish a real round and record it once', async () => {
  assert.equal(PLUS_SETUPS.filter((s) => s.preset).length, 15);
  for (let n = 8; n <= 20; n++) assert.ok(setupsFor(n, 'horrorsPlus').length);
  for (const s of PLUS_SETUPS) {
    assert.equal(
      teamStrength({
        ...s,
        roles: [...s.roles],
        curses: [...s.curses],
        script: 'horrorsPlus',
      })?.verdict,
      'Balanced',
      s.id,
    );
    assert.equal(setupMatching(s.roles, s.curses), undefined);
    for (const x of setupsFor(s.players))
      assert.equal(setupMatching(x.roles, x.curses, 'horrorsPlus'), undefined);
    const p = pilot({
      plus: true,
      seats: s.players,
      secret: () => secret(s.id, s.players),
    });
    const now = await start(p, 1000);
    const g = p.table.game;
    assert.equal(
      setupMatching(
        g.players.map((q) => q.role),
        g.players.flatMap((q) => (q.curse ? [q.curse] : [])),
        'horrorsPlus',
      )?.id,
      s.id,
    );
    const end = await playOut(p, now, { execute: 'monster' });
    assert.equal(
      p.table.game.phase,
      'ended',
      s.id + ' ' + p.table.game.director?.pause?.code,
    );
    await p.table.alarm(end + 1);
    assert.equal(p.recorded().games.length, 1);
    assert.equal(p.recorded().seats.length, s.players);
    p.sqlite.close();
  }
});

void test('unsupported Plus configurations, removed seats and unauthorized starts leave the lobby untouched', async () => {
  for (const n of [7, 8, 9, 10, 20, 21]) {
    const p = pilot({ plus: true, seats: n });
    const g = p.table.game;
    if (n === 8) setAutomaticRite(g, true);
    if (n === 9) g.ranked = true;
    if (n === 10) delete g.automatic!.plus;
    if (n === 20) g.players[19].departed = true;
    const before = structuredClone(g);
    await assert.rejects(start(p, 1000));
    assert.deepEqual(p.table.game, before);
    p.sqlite.close();
  }
  const p = pilot({ plus: true, seats: 20 });
  await assert.rejects(
    p.table.act(seat(2), { action: 'startAutomatic' }, 1000),
    /organizer/,
  );
  assert.equal(p.table.game.phase, 'lobby');
  assert.ok(p.table.game.players.every((q) => !q.role));
  p.sqlite.close();
});
void test('twenty seats survive retries, long private histories, eviction and a departure with one result', async () => {
  const p = pilot({ plus: true, seats: 20, secret: () => 'seed-1' });
  await start(p, 1000);
  const g = p.table.game;
  assert.equal(g.players.length, 20);
  const by = p.seats.find((n) => seen(p.table, n, 1001).nightChoice)!;
  const choice = seen(p.table, by, 1001).nightChoice!;
  const [target, target2] = choice.options
    .filter((o) => o.eligible)
    .map((o) => o.id);
  const cmd = {
    action: 'nightChoice',
    round: choice.round,
    task: choice.task,
    target,
    target2,
    pick: choice.pick?.options[0].value,
  };
  await Promise.all([
    p.table.act(seat(by), cmd, 1100),
    p.table.act(seat(by), cmd, 1100),
  ]);
  const other = p.seats.find(
    (n) =>
      n !== by &&
      !seen(p.table, n, 1110).nightChoice &&
      p.table.game.players[n - 1].role === 'drifter',
  )!;
  await p.table.edit((game) => {
    for (let i = 0; i < 800; i++)
      message(game, 's1', 'Private history ' + i + ' ' + 'x'.repeat(600), 1200);
    removeMember(game, seat(other), seat(other).id, 1300);
  }, 1300);
  const { core, parts } = splitGame(p.table.game);
  assert.ok(parts.size >= 3);
  assert.ok(
    [core, ...parts.values()].every((s) => Buffer.byteLength(s) < PART_LIMIT),
  );
  assert.deepEqual(
    assembleGame(core, parts).game,
    JSON.parse(JSON.stringify(p.table.game)),
  );
  // Project from the starting state through the production D1 statements.
  const { db, sqlite } = migratedD1();
  await db.batch(createStatements(db, g, 1));
  const write = prepareWrite(db, p.table.game, 0);
  const resultsOfWrite = await runWrite(db, write);
  assert.equal(resultsOfWrite?.[0].meta.changes, 1);
  const row = await db
    .prepare('SELECT ' + SESSION_COLUMNS + ' FROM sessions s WHERE s.code=?')
    .bind(g.code)
    .first<SessionRow>();
  const copy = loadStored(row!);
  assert.equal(copy.version, 1);
  assert.equal(copy.game.automatic?.plus, true);
  assert.equal(copy.game.messages.length, p.table.game.messages.length);
  assert.deepEqual(
    copy.game.nightChoices,
    JSON.parse(JSON.stringify(p.table.game.nightChoices)),
  );
  sqlite.close();
  const before = seen(p.table, 2, 1400);
  p.evict();
  assert.deepEqual(seen(p.table, 2, 1400), before);
  assert.doesNotMatch(
    JSON.stringify(before),
    /Private history|seed-1|nightChoices|deathQueue/,
  );
  assert.ok(Buffer.byteLength(JSON.stringify(before)) < 100000);
  assert.equal(seen(p.table, 1, 1400).messages.length, 200);
  await assert.rejects(
    p.table.act(seat(other), cmd, 1500),
    /no longer available/,
  );
  const end = await playOut(p, 1600, { execute: 'others', away: [other] });
  assert.equal(p.table.game.phase, 'ended');
  const results = p.recorded();
  const syncs = p.settles.length;
  assert.equal(results.seats.length, 20);
  await Promise.all([p.table.alarm(end), p.table.alarm(end)]);
  assert.equal(p.count('games'), 1);
  assert.equal(p.settles.length, syncs);
  assert.deepEqual(p.recorded(), results);
  let steps = 0;
  for (const e of p.table.events) {
    if (e.kind !== 'step') steps = 0;
    else assert.ok(++steps <= DIRECTOR_STEPS_PER_WAKE);
  }
  const receipts = p.table.record.receipts;
  assert.equal(new Set(receipts.map((r) => r.key)).size, receipts.length);
  assert.ok(receipts.length <= RECEIPT_LIMIT);
  assert.ok(
    p.table.events.some(
      (e) =>
        e.kind === 'step' &&
        e.step.kind === 'night-task' &&
        e.step.task.startsWith('ghoul:') &&
        !e.step.fields.target2,
    ),
  );
  p.sqlite.close();
});
