import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { afterEach, expect, test, vi } from 'vitest';
import { database } from '@/db';
import { TABLE_RETENTION } from '@/lib/game/table-object';
import type { Command, Game } from '@/lib/game/types';
import { openTable } from './table';

afterEach(() => vi.useRealTimers());
/** Discovery with a minute left, then a discussion of two. */
const timed = (game: Game, now: number) => {
  game.deadline = now + 60_000;
  game.timers.discussion = 120;
};
/** Move the clock the object reads, without waiting. */
const clock = (now: number) => {
  vi.useFakeTimers({ toFake: ['Date'], now });
};

test('the alarm ends a phase whose time is up, with nobody connected, and sets the next one', async () => {
  const table = await openTable('discovery', timed);
  const before = (await table.stored())!;
  const deadline = before.game.deadline!;
  expect(before.game.phase).toBe('discovery');
  expect(await table.wakesAt()).toBe(deadline);

  clock(deadline + 1);
  // An alarm that cannot write D1 has still moved the game on, and is run
  // again: that write has its own tests in saved-copy.test.ts.
  expect(await runDurableObjectAlarm(table.stub).catch(() => true)).toBe(true);
  const after = (await table.stored())!;
  expect(after.game.phase).toBe('discussion');
  expect(after.meta.version).toBeGreaterThan(before.meta.version);
  expect(after.game.deadline).toBe(deadline + 120_000);
  // In time for the new deadline, or sooner to finish a D1 write.
  const next = await table.wakesAt();
  expect(next).toBeGreaterThan(deadline);
  expect(next).toBeLessThanOrEqual(deadline + 120_000);
});

test('an alarm that comes early changes nothing and keeps the time', async () => {
  const table = await openTable('discovery', timed);
  const before = (await table.stored())!;
  clock(before.game.deadline! - 1000);
  await runDurableObjectAlarm(table.stub);
  const after = (await table.stored())!;
  expect(after.game.phase).toBe('discovery');
  expect(after.meta.version).toBe(before.meta.version);
  expect(await table.wakesAt()).toBe(before.game.deadline);
});

test('a table nobody has used for the whole retention time is deleted everywhere', async () => {
  const table = await openTable('lobby');
  const { meta } = (await table.stored())!;
  expect(await table.wakesAt()).toBe(meta.retainAt);
  expect(meta.retainAt).toBeLessThanOrEqual(Date.now() + TABLE_RETENTION);

  clock(meta.retainAt);
  expect(await runDurableObjectAlarm(table.stub)).toBe(true);
  expect(await table.stored()).toBeNull();
  expect(await table.wakesAt()).toBeNull();
  expect(
    await runInDurableObject(table.stub, (_, state) => state.storage.list()),
  ).toHaveLength(0);
  expect(
    await database()
      .prepare('SELECT code FROM sessions WHERE code=?')
      .bind(table.code)
      .first(),
  ).toBeNull();
});

test('the Storyteller’s clock moves the alarm: paused it waits, resumed it has what was left, and zero ends the phase', async () => {
  const table = await openTable('discovery', timed);
  const start = (await table.stored())!.game.deadline! - 60_000;
  const act = (command: Command) =>
    table.act(table.host, { phaseToken: '1:1:discovery', ...command });
  clock(start + 10_000);
  await act({ action: 'pause' });
  expect(await table.wakesAt()).toBeGreaterThan(start + 3_600_000);
  await act({ action: 'extend', seconds: -15 });
  await act({ action: 'extend', seconds: 15 });

  clock(start + 500_000);
  await act({ action: 'resume' });
  expect((await table.stored())!.game.deadline).toBe(start + 550_000);
  expect(await table.wakesAt()).toBe(start + 550_000);
  for (let i = 0; i < 3; i++) await act({ action: 'extend', seconds: -15 });
  expect(await table.wakesAt()).toBe(start + 505_000);
  await act({ action: 'extend', seconds: -15 });
  const { game } = (await table.stored())!;
  expect(game.phase).toBe('discussion');
  expect(game.deadline).toBe(start + 500_000 + 120_000);
});

test('a pause of the night choices keeps the alarm away until the Storyteller resumes', async () => {
  const table = await openTable('night-1', (game, now) => {
    game.nightChoiceDeadline = now + 60_000;
  });
  const start = (await table.stored())!.game.nightChoiceDeadline! - 60_000;
  expect(await table.wakesAt()).toBe(start + 60_000);
  clock(start + 20_000);
  await table.act(table.host, { action: 'pause', phaseToken: '0:1:night' });
  expect(await table.wakesAt()).toBeGreaterThan(start + 3_600_000);
  clock(start + 300_000);
  await table.act(table.host, { action: 'resume', phaseToken: '0:1:night' });
  expect(await table.wakesAt()).toBe(start + 340_000);
});

test('when the choice timer runs out the app takes up the night, and does it once', async () => {
  const table = await openTable('night-1', (game, now) => {
    game.nightChoiceDeadline = now + 60_000;
    // Of all who may choose, only the first of the night has.
    const first = game.nightChoiceTasks![0];
    const chosen = game.players.find((p) => p.role === 'judge')!;
    game.nightChoices = {
      [first.key]: { id: 'sent', target: chosen.id, target2: '' },
    };
  });
  const start = (await table.stored())!;
  const first = start.game.nightChoiceTasks![0].key;
  expect(start.game.done).not.toContain(first);
  clock(start.game.nightChoiceDeadline! + 1);
  await runDurableObjectAlarm(table.stub).catch(() => true);
  const after = (await table.stored())!;
  // Their task is finished, and the next one waits for the Storyteller.
  expect(after.game.done).toEqual([...start.game.done, first]);
  const told = after.game.messages.length;
  await runDurableObjectAlarm(table.stub).catch(() => true);
  const again = (await table.stored())!;
  expect(again.game.done).toEqual(after.game.done);
  expect(again.game.messages).toHaveLength(told);
});
