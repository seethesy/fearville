import { runInDurableObject } from 'cloudflare:test';
import { afterEach, expect, test, vi } from 'vitest';
import { TABLE_ACTION_LIMIT } from '@/lib/game/store';
import type { Actor } from '@/lib/game/types';
import { connect, openVote, type Table } from './table';

afterEach(() => vi.useRealTimers());

/** Spend `times` HTTP actions of a credential's minute; the last one's error. */
const spend = (table: Table, by: Actor, times: number) =>
  runInDurableObject(table.stub, (object) => {
    let refused: string | undefined;
    for (let sent = 0; sent < times; sent++)
      try {
        object.limitAction(by);
      } catch (error) {
        refused ??= `${sent + 1}: ${(error as Error).message}`;
      }
    return refused;
  });

test('a credential gets one budget a minute over HTTP and its connection together', async () => {
  // The start of a minute, so the test never crosses into the next one.
  vi.useFakeTimers({
    toFake: ['Date'],
    now: Math.ceil(Date.now() / 60_000) * 60_000,
  });
  const table = await openVote();
  const socket = await connect(table, table.first);
  expect(await spend(table, table.first, TABLE_ACTION_LIMIT - 1)).toBe(
    undefined,
  );
  socket.send('last', { action: 'vote', yes: true });
  expect(await socket.reply('last')).toMatchObject({ ok: true });

  socket.send('over', { action: 'vote', yes: false });
  expect(await socket.reply('over')).toMatchObject({
    ok: false,
    status: 429,
    error: 'Too many attempts. Wait a minute and try again.',
  });
  expect((await table.stored())!.game.active!.votes).toEqual({
    [table.first.id]: true,
  });
  expect(await spend(table, table.first, 1)).toMatch(/^1: /);

  // Another seat has its own budget, and the next minute brings a new one.
  expect(await spend(table, table.second, 1)).toBeUndefined();
  vi.setSystemTime(Date.now() + 60_000);
  socket.send('next', { action: 'vote', yes: false });
  expect(await socket.reply('next')).toMatchObject({ ok: true });
});
