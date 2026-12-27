import { afterEach, expect, test, vi } from 'vitest';
import { READ_MARK_LIMIT } from '@/lib/game/store';
import { connect, openTable, until } from './table';

afterEach(() => vi.useRealTimers());

/** A table where the first seat wrote to the Storyteller. */
const written = () =>
  openTable('discovery', (game, now) => {
    const from = game.players.find((p) => p.alive)!.id;
    game.messages = ['one', 'two'].map((id, i) => ({
      id,
      from,
      to: 'host',
      text: id,
      at: now + i,
      kind: 'chat' as const,
    }));
  });

test('reading a message reaches the two people of the conversation, and is kept', async () => {
  const table = await written();
  const [host, writer, other] = [
    await connect(table, table.host),
    await connect(table, table.first),
    await connect(table, table.second),
  ];
  await until(() => other.frames.length === 2);
  const read = (id: string, message: string) => {
    host.send(id, {
      action: 'readMessages',
      message,
      player: table.first.id,
      viewByPush: true,
    });
    return host.reply(id);
  };
  const ack = await read('r1', 'two');
  expect(ack).toMatchObject({ ok: true });
  const [, second] = (await table.stored())!.game.messages;
  const marks = { [table.first.id]: { host: second.at } };
  await until(() => writer.frames.length === 3);
  expect(writer.frames[2].data!.messageReads).toEqual(marks);
  expect((await table.stored())!.game.messageReads).toEqual(marks);
  // The same mark again, and an older one: no new version, and no push.
  expect(await read('r2', 'two')).toMatchObject({
    ok: true,
    version: ack!.version,
  });
  expect(await read('r3', 'one')).toMatchObject({
    ok: true,
    version: ack!.version,
  });
  // A second device of the writer has it from the start.
  const again = await connect(table, table.first);
  await until(() => again.frames.length === 2);
  expect(again.frames[1].data!.messageReads).toEqual(marks);
  // Nobody else at the table was sent anything.
  expect(writer.frames).toHaveLength(3);
  expect(other.frames).toHaveLength(2);
  expect(JSON.stringify(other.frames)).not.toContain(`"host":${second.at}`);
});

test('marking as read has a small budget of its own, and playing goes on without it', async () => {
  vi.useFakeTimers({
    toFake: ['Date'],
    now: Math.ceil(Date.now() / 60_000) * 60_000,
  });
  const table = await written();
  const host = await connect(table, table.host);
  const read = {
    action: 'readMessages',
    message: 'one',
    player: table.first.id,
  };
  for (let i = 0; i < READ_MARK_LIMIT; i++) host.send(`r${i}`, read);
  expect(await host.reply(`r${READ_MARK_LIMIT - 1}`)).toMatchObject({
    ok: true,
  });
  host.send('over', read);
  expect(await host.reply('over')).toMatchObject({ ok: false, status: 429 });
  host.send('chat', { action: 'chat', to: table.first.id, text: 'Hello' });
  expect(await host.reply('chat')).toMatchObject({ ok: true });
});
