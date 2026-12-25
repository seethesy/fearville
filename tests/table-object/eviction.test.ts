import { abortAllDurableObjects, runInDurableObject } from 'cloudflare:test';
import { expect, test } from 'vitest';
import { openVote, type Table } from './table';

/** Whether the object in memory now has loaded its table yet. */
const loaded = (table: Table) =>
  runInDurableObject(
    table.stub,
    (object) => !!(object as unknown as { game?: unknown }).game,
  );

test('a table put out of memory comes back from its own storage as it was', async () => {
  const table = await openVote();
  await table.act(table.first, { action: 'vote', yes: true });
  const before = (await table.stored())!;
  expect(before.game.active!.votes).toEqual({ [table.first.id]: true });
  expect(await loaded(table)).toBe(true);

  await abortAllDurableObjects();
  expect(await loaded(table)).toBe(false);
  const back = (await table.stored())!;
  expect(back.game).toEqual(before.game);
  expect(back.meta.version).toBe(before.meta.version);

  // The next action goes on from there.
  const reply = await table.act(table.second, { action: 'vote', yes: false });
  expect(reply).toMatchObject({ game: { version: before.meta.version + 1 } });
  expect((await table.stored())!.game.active!.votes).toEqual({
    [table.first.id]: true,
    [table.second.id]: false,
  });
});

test('an action sent again after the table was out of memory is answered, not repeated', async () => {
  const table = await openVote();
  const vote = { action: 'vote', yes: true, requestId: 'vote-1' };
  await table.act(table.first, vote);
  const { version } = (await table.stored())!.meta;

  await abortAllDurableObjects();
  // The player changed their mind in between.
  await table.act(table.first, { action: 'vote', yes: false });
  const again = await table.act(table.first, vote);
  expect(again).not.toHaveProperty('error');
  const after = (await table.stored())!;
  expect(after.meta.version).toBe(version + 1);
  expect(after.game.active!.votes).toEqual({ [table.first.id]: false });
});
