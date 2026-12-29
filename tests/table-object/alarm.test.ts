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

test('a phase whose time is up waits for the Storyteller, and the table does not wake for it', async () => {
  const table = await openTable('discovery', timed);
  const before = (await table.stored())!;
  const deadline = before.game.deadline!;
  expect(await table.wakesAt()).toBe(before.meta.retainAt);

  // Every phone is closed, and the object restarts and runs its alarm late.
  clock(deadline + 60_000);
  await runDurableObjectAlarm(table.stub);
  const after = (await table.stored())!;
  expect(after.game.phase).toBe('discovery');
  expect(after.game.deadline).toBe(deadline);
  expect(after.meta.version).toBe(before.meta.version);
  expect(await table.wakesAt()).toBe(after.meta.retainAt);

  // One tap starts the next phase with its full time.
  await table.act(table.host, {
    action: 'advance',
    phaseToken: '1:1:discovery',
  });
  const { game } = (await table.stored())!;
  expect(game.phase).toBe('discussion');
  expect(game.deadline).toBe(deadline + 60_000 + 120_000);
});

test('a game that was already waiting for an alarm at its phase’s end goes on after it', async () => {
  // Stored with a deadline that has passed, with the alarm still set for it.
  const table = await openTable('voting', (game, now) => {
    game.deadline = now - 5000;
  });
  await runInDurableObject(table.stub, (_, state) =>
    state.storage.setAlarm(Date.now() + 3_600_000),
  );
  expect(await runDurableObjectAlarm(table.stub)).toBe(true);
  const waiting = (await table.stored())!;
  expect(waiting.game.phase).toBe('voting');
  // Handled once: the next wake is the table's retention, not the deadline.
  expect(await table.wakesAt()).toBe(waiting.meta.retainAt);
  for (let i = 0; i < 3; i++) await runDurableObjectAlarm(table.stub);
  const later = (await table.stored())!;
  expect(later.meta.version).toBe(waiting.meta.version);
  expect(await table.wakesAt()).toBe(later.meta.retainAt);

  const { day, night } = later.game;
  await table.act(table.host, {
    action: 'advance',
    phaseToken: `${day}:${night}:voting`,
  });
  expect((await table.stored())!.game.phase).toBe('nomination');
});

test('an alarm that comes early changes nothing and keeps the time', async () => {
  const table = await openTable('night-1', (game, now) => {
    game.nightChoiceDeadline = now + 60_000;
  });
  const before = (await table.stored())!;
  const deadline = before.game.nightChoiceDeadline!;
  clock(deadline - 1000);
  await runDurableObjectAlarm(table.stub);
  const after = (await table.stored())!;
  expect(after.game.nightChoiceDeadline).toBe(deadline);
  expect(after.meta.version).toBe(before.meta.version);
  expect(await table.wakesAt()).toBe(deadline);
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

test('the Storyteller’s clock never sets the alarm: time added at 0:00 counts from now', async () => {
  const table = await openTable('discovery', timed);
  const start = (await table.stored())!.game.deadline! - 60_000;
  const act = (command: Command) =>
    table.act(table.host, { phaseToken: '1:1:discovery', ...command });
  const waits = async () => {
    const { game, meta } = (await table.stored())!;
    expect(game.phase).toBe('discovery');
    // The retention, or sooner to finish a D1 write; never the deadline.
    expect(await table.wakesAt()).not.toBe(game.deadline);
    expect(await table.wakesAt()).toBeLessThanOrEqual(meta.retainAt);
    return game;
  };
  clock(start + 10_000);
  await act({ action: 'pause' });
  await act({ action: 'extend', seconds: -15 });
  clock(start + 500_000);
  await act({ action: 'resume' });
  expect((await waits()).deadline).toBe(start + 535_000);
  for (let i = 0; i < 3; i++) await act({ action: 'extend', seconds: -15 });
  expect((await waits()).deadline).toBe(start + 500_000);
  clock(start + 560_000);
  await act({ action: 'extend', seconds: 60 });
  expect((await waits()).deadline).toBe(start + 620_000);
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
