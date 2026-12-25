import { expect, test } from 'vitest';
import { database } from '@/db';
import { connect, openVote, until } from './table';

test('a seat’s connection gets a greeting, its own view and every later change', async () => {
  const table = await openVote();
  const [player, other] = [
    await connect(table, table.first),
    await connect(table, table.second),
  ];
  expect(player.status).toBe(101);
  await until(() => player.frames.length === 2);
  expect(player.frames[0]).toMatchObject({ type: 'hello' });
  expect(player.frames[1]).toMatchObject({
    type: 'view',
    data: { me: table.first.id },
  });

  other.send('vote-1', { action: 'vote', yes: true });
  const ack = await other.reply('vote-1');
  expect(ack).toMatchObject({ ok: true });
  await until(() => player.frames.length === 3);
  expect(player.frames[2]).toMatchObject({
    type: 'view',
    version: ack!.version,
    cause: 'vote-1',
    data: { me: table.first.id },
  });
});

test('a credential the table does not know is refused', async () => {
  const table = await openVote();
  const stranger = await connect(table, {
    ...table.first,
    credentialHash: 'unknown',
  });
  expect(stranger.status).toBe(401);
  expect(stranger.response.webSocket).toBeNull();
});

test('a revoked credential’s connection is closed at once and can do nothing more', async () => {
  const table = await openVote();
  const revoked = await connect(table, table.first);
  const kept = await connect(table, table.second);
  await until(() => revoked.frames.length === 2);

  await database()
    .prepare('DELETE FROM members WHERE token_hash=?')
    .bind(table.first.credentialHash)
    .run();
  await table.stub.notify(table.code);
  await until(() => revoked.closed());
  expect(revoked.closed()).toEqual({ code: 1008, reason: 'Session expired.' });

  expect((await connect(table, table.first)).status).toBe(401);
  expect(kept.closed()).toBeUndefined();
  kept.send('vote-1', { action: 'vote', yes: true });
  expect(await kept.reply('vote-1')).toMatchObject({ ok: true });
  expect(revoked.frames).toHaveLength(2);
});
