import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { afterEach, expect, test, vi } from 'vitest';
import { database } from '@/db';
import { TABLE_RETENTION } from '@/lib/game/table-object';
import { VAYU_SECONDS } from '@/lib/game/hms/vayu';
import { choiceTasks } from '@/lib/game/rules/choices';
import { role, type Command, type Game } from '@/lib/game/types';
import { oracleApprovals } from '@/lib/staging/oracle-questions';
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

test('whoever dies in Discovery outlives its timer, and not the tap that ends it', async () => {
  let doomed = '';
  const table = await openTable('hms-discovery', (game, now) => {
    timed(game, now);
    // Nothing shields a Haunt.
    doomed = game.players.find((p) => role(p.role)?.team === 'minion')!.id;
    game.hms!.eclipsed = [{ player: doomed, night: game.night }];
  });
  const victim = async () =>
    (await table.stored())!.game.players.find((p) => p.id === doomed)!;
  clock((await table.stored())!.game.deadline! + 60_000);
  await runDurableObjectAlarm(table.stub);
  expect((await victim()).alive).toBe(true);

  await table.act(table.host, {
    action: 'advance',
    phaseToken: '1:1:discovery',
  });
  expect((await table.stored())!.game.phase).toBe('discussion');
  expect((await victim()).alive).toBe(false);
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

test('a night that is skipped goes to the next day, whose clock starts full and sets no alarm of its own', async () => {
  const table = await openTable('hms-discovery', (game, now) => {
    game.phase = 'dayReview';
    game.noExecution = { day: game.day };
    game.deadline = now + 60_000;
    game.timers.discovery = 90;
    game.hms!.skipNight = game.night + 1;
  });
  const now = Date.now() + 5000;
  clock(now);
  await table.act(table.host, {
    action: 'finishDay',
    phaseToken: '1:1:dayReview',
  });
  const { game, meta } = (await table.stored())!;
  expect([game.night, game.day, game.phase]).toEqual([2, 2, 'discovery']);
  expect(game.nightChoiceTasks).toEqual([]);
  expect(game.deadline).toBe(now + 90_000);
  // Nothing of a night is left to wake for, and Discovery waits for a tap.
  expect(await table.wakesAt()).toBe(meta.retainAt);
  await runDurableObjectAlarm(table.stub);
  const after = (await table.stored())!;
  expect(after.game.phase).toBe('discovery');
  expect(after.meta.version).toBe(meta.version);

  // The night after it opens its choices with their own deadline.
  for (const phase of ['discovery', 'discussion', 'nomination'])
    await table.act(table.host, {
      action: 'advance',
      phaseToken: `2:2:${phase}`,
    });
  await table.act(table.host, {
    action: 'noExecution',
    phaseToken: '2:2:dayReview',
  });
  for (const approval of oracleApprovals((await table.stored())!.game))
    await table.act(table.host, {
      ...approval,
      phaseToken: '2:2:dayReview',
    });
  await table.act(table.host, {
    action: 'finishDay',
    phaseToken: '2:2:dayReview',
  });
  const night = (await table.stored())!.game;
  expect([night.night, night.phase]).toEqual([3, 'night']);
  await vi.waitFor(async () =>
    expect(await table.wakesAt()).toBe(night.nightChoiceDeadline),
  );
});

test('the table wakes again for Vayu, whose time begins as everybody else’s ends', async () => {
  let vayu = '';
  let halo = '';
  const table = await openTable('hms-night-1', (game, now) => {
    const [first, second] = game.players.filter(
      (p) => role(p.role)?.team === 'townsfolk',
    );
    first.role = first.shown = 'vayu';
    second.role = second.shown = 'halo';
    [vayu, halo] = [first.id, second.id];
    for (const p of [first, second]) delete p.curse;
    game.nightChoices = {};
    game.nightChoiceTasks = choiceTasks(game);
    const task = game.nightChoiceTasks.find((t) => t.player === halo)!;
    game.nightChoices[task.key] = { id: 'sent', target: vayu, target2: '' };
    game.nightChoiceDeadline = now + 60_000;
  });
  const shared = (await table.stored())!.game.nightChoiceDeadline!;
  expect(await table.wakesAt()).toBe(shared);

  clock(shared);
  await runDurableObjectAlarm(table.stub);
  const { game } = (await table.stored())!;
  expect(game.hms!.vayu![vayu].visitors).toEqual([halo]);
  expect(game.done).not.toContain(`vayu:${vayu}`);
  const own = shared + VAYU_SECONDS * 1000;
  expect(await table.wakesAt()).toBe(own);

  // Nobody answers, and the night goes on without the Storyteller.
  clock(own);
  await runDurableObjectAlarm(table.stub);
  const after = (await table.stored())!.game;
  expect(after.done).toContain(`vayu:${vayu}`);
  expect(after.nightChoiceDeadline).toBe(shared);
  expect(after.nightResults![`vayu:${vayu}`].auto).toBe(true);
});
