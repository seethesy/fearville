import { runDurableObjectAlarm } from 'cloudflare:test';
import { afterEach, expect, test, vi } from 'vitest';
import { database } from '@/db';
import { openVote, until, type Table } from './table';

afterEach(() => vi.useRealTimers());

/** Make D1 refuse every write to this table's row, until `mend`. */
async function breakWrites(table: Table) {
  const name = `refuse_${table.code}`;
  await database()
    .prepare(
      `CREATE TRIGGER ${name} BEFORE UPDATE ON sessions WHEN OLD.code='${table.code}' BEGIN SELECT RAISE(ABORT,'D1 is down'); END`,
    )
    .run();
  return () => database().prepare(`DROP TRIGGER ${name}`).run();
}

test('an action’s reply leaves first, then D1 gets the same game', async () => {
  const table = await openVote();
  const before = await table.copy();
  await table.act(table.first, { action: 'vote', yes: true });
  const { game, meta } = (await table.stored())!;
  expect(meta.version).toBe(before.version + 1);

  await expect
    .poll(async () => (await table.copy()).version, { timeout: 4000 })
    .toBe(meta.version);
  const copy = await table.copy();
  expect(copy.game.active!.votes).toEqual({ [table.first.id]: true });
  expect(copy.game).toEqual(game);
  await until(async () => !(await table.stored())!.meta.projection);
});

test('while D1 refuses writes the table goes on, and one alarm brings D1 up to date', async () => {
  // An hour ahead, so the retry runs only when the test runs it.
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 3_600_000 });
  const table = await openVote();
  const before = await table.copy();
  const mend = await breakWrites(table);

  await table.act(table.first, { action: 'vote', yes: true });
  // The write is tried and fails; the object tries again within 2 seconds.
  await runDurableObjectAlarm(table.stub).catch(() => {});
  await table.act(table.second, { action: 'vote', yes: false });
  const during = (await table.stored())!;
  expect(during.game.active!.votes).toEqual({
    [table.first.id]: true,
    [table.second.id]: false,
  });
  expect(during.meta.version).toBe(before.version + 2);
  expect(during.meta.projection).toMatchObject({
    version: before.version,
    target: before.version + 2,
  });
  expect(await table.wakesAt()).toBeLessThanOrEqual(Date.now() + 2000);
  expect((await table.copy()).version).toBe(before.version);

  await mend();
  await runDurableObjectAlarm(table.stub);
  const after = (await table.stored())!;
  expect(after.meta.projection).toBeUndefined();
  expect(after.game).toEqual(during.game);
  expect(await table.copy()).toMatchObject({
    version: before.version + 2,
    game: { active: { votes: during.game.active!.votes } },
  });
});
