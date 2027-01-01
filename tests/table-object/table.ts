// One live table per test, opened from a staging fixture, and ways to look
// at it from inside: what the object holds, what it stored and what D1 has.
import { runInDurableObject } from 'cloudflare:test';
import { vi } from 'vitest';
import { database } from '@/db';
import { ObjectParts } from '@/lib/game/object-storage';
import { createStatements } from '@/lib/game/part-store';
import { readD1 } from '@/lib/game/store';
import { table } from '@/lib/game/table-client';
import type { Actor, Command, Game } from '@/lib/game/types';
import { buildFixture, type FixtureId } from '@/lib/staging/fixtures';

/** One message from the table: `hello`, `view` or `ack`. */
type Frame = {
  type: string;
  id?: string;
  ok?: boolean;
  status?: number;
  error?: string;
  version?: number;
  cause?: string;
  data?: Record<string, unknown> & { me?: string; version?: number };
};

let opened = 0;

/** A table in D1 with a credential for the Storyteller and for two seats that
 * may vote, already loaded by its object. `prepare` changes the game first. */
export async function openTable(
  fixture: FixtureId,
  prepare?: (game: Game, now: number) => void,
  code = `TEST${String(++opened).padStart(2, '0')}`,
) {
  const now = Date.now();
  const game = buildFixture(fixture, now, { code });
  // Fixtures are sandbox tables, whose clocks never run. This is a real one.
  delete game.sandbox;
  prepare?.(game, now);
  const actor = (id: string): Actor => ({
    id,
    host: id === 'host',
    credentialHash: `${code}-${id}`,
  });
  const host = actor('host');
  const [first, second] = game.players
    .filter((p) => p.alive && p.id !== game.active?.target)
    .map((p) => actor(p.id));
  const db = database();
  await db.batch([
    ...createStatements(db, game, now),
    ...[host, first, second].map((a) =>
      db
        .prepare(
          'INSERT INTO members (token_hash,code,player,host,expires) VALUES (?,?,?,?,?)',
        )
        .bind(a.credentialHash, code, a.id, Number(a.host), now + 1e12),
    ),
  ]);
  // A table the server runs has no Storyteller.
  await table(code).read(code, game.automatic ? first : host);
  return {
    code,
    /** The object, addressed afresh each time as every request does: one that
     * was put out of memory is reached through a new stub. */
    get stub() {
      return table(code);
    },
    host,
    first,
    second,
    /** An action as a table connection sends it: the reply leaves before D1
     * is written. */
    act: (by: Actor, command: Command) =>
      table(code).action(code, by, command, false, true),
    /** The game and its bookkeeping as the object stored them. */
    stored: () =>
      runInDurableObject(table(code), (_, state) => {
        const stored = new ObjectParts(state.storage).load();
        return stored && structuredClone(stored);
      }),
    /** What the object keeps of who was there last: see `presence.ts`. */
    mark: () =>
      runInDurableObject(
        table(code),
        (_, state) =>
          state.storage.sql
            .exec<{ at: number; held: number }>('SELECT at,held FROM presence')
            .toArray()[0],
      ),
    /** When the object next wakes by itself. */
    wakesAt: () =>
      runInDurableObject(table(code), (_, state) => state.storage.getAlarm()),
    /** The copy in D1. */
    copy: () => readD1(code),
  };
}

/** Wait until `check` holds. Longer than it ever takes, for a busy runner. */
export const until = <T>(check: () => T | Promise<T>) =>
  vi.waitUntil(check, { timeout: 4000, interval: 10 });

/** A table whose vote is open and nobody has answered yet. */
export const openVote = () =>
  openTable('voting', (game) => {
    game.active!.votes = {};
  });

export type Table = Awaited<ReturnType<typeof openTable>>;

/** Connect as `by`, and keep what arrives. */
export async function connect(table: Table, by: Actor) {
  const response = await table.stub.fetch(
    'https://table.test/api/table/socket',
    {
      headers: {
        Upgrade: 'websocket',
        'X-Table-Code': table.code,
        'X-Table-Actor': JSON.stringify(by),
      },
    },
  );
  const socket = response.webSocket;
  const frames: Frame[] = [];
  let closed: { code: number; reason: string } | undefined;
  socket?.addEventListener('message', ({ data }) => {
    frames.push(JSON.parse(data as string) as Frame);
  });
  socket?.addEventListener('close', ({ code, reason }) => {
    closed = { code, reason };
  });
  socket?.accept();
  return {
    status: response.status,
    response,
    frames,
    /** The close code and reason, once the table closed it. */
    closed: () => closed,
    send: (id: string, command: Command) =>
      socket!.send(JSON.stringify({ type: 'action', id, command })),
    /** Any other message. */
    post: (frame: object) => socket!.send(JSON.stringify(frame)),
    hangUp: () => socket!.close(1000, 'Done.'),
    /** The reply to the action sent as `id`. */
    reply: (id: string) =>
      until(() => frames.find((f) => f.type === 'ack' && f.id === id)),
  };
}
