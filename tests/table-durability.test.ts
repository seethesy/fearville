// What the table object keeps beside the game stays small, and what it
// owes the saved copy survives a reload.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { execute } from '../lib/game/engine.ts';
import {
  ObjectParts,
  pendingSnapshots,
  type TableMeta,
  type TableStorage,
} from '../lib/game/object-storage.ts';
import { PART_LIMIT } from '../lib/game/parts.ts';
import {
  createStatements,
  prepareWrite,
  runWrite,
} from '../lib/game/part-store.ts';
import { savedGame } from '../lib/game/saved-state.ts';
import {
  RECEIPTS_BYTES,
  RECEIPTS_PER_SEAT,
  withReceipt,
} from '../lib/game/table-object/receipts.ts';
import { handledThroughMethod } from '../lib/game/table-object/timer.ts';
import { newGame, newPlayer, type Game } from '../lib/game/types.ts';
import { migratedD1 } from './sqlite-d1.ts';

const host = { id: 'host', host: true };
function memoryStorage(): TableStorage {
  const db = new DatabaseSync(':memory:');
  return {
    sql: {
      exec(query: string, ...values: (string | number)[]) {
        const result = db.prepare(query).all(...values);
        return { toArray: () => result };
      },
    },
    transactionSync<T>(fn: () => T) {
      db.exec('BEGIN');
      try {
        const result = fn();
        db.exec('COMMIT');
        return result;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  } as unknown as TableStorage;
}
function table(code = 'DURABL') {
  const g = newGame(code, 'Storyteller');
  g.sandbox = true;
  g.players = ['mortician', 'teacher', 'judge', 'basilisk', 'monster'].map(
    (r, i) => ({ ...newPlayer(`Player ${i + 1}`, i + 1), role: r, shown: r }),
  );
  return g;
}
const meta = (g: Game): TableMeta => ({
  code: g.code,
  version: 1,
  created: 1,
  retainAt: 9e12,
});
const bytes = (value: unknown) =>
  new TextEncoder().encode(JSON.stringify(value)).length;

void test('120 longest chat messages leave the metadata far below its limit, and retries still find their receipt', () => {
  const g = table(),
    parts = new ObjectParts(memoryStorage());
  const m = meta(g);
  // Three bytes a character in UTF-8, the most a chat body can take.
  const body = '界'.repeat(4000);
  const sent: { seat: string; id: string }[] = [];
  for (let i = 0; i < 120; i++) {
    const seat = g.players[i % 3].id,
      id = `chat-${i}`;
    const summary = execute(
      g,
      { id: seat, host: false },
      { action: 'chat', to: 'all', text: body },
      i,
    );
    assert.ok(bytes(summary) > 12_000);
    m.receipts = withReceipt(m.receipts, seat, {
      type: 'ack',
      id,
      ok: true,
      summary,
      version: ++m.version,
    });
    sent.push({ seat, id });
    parts.save(g, m);
  }
  assert.ok(bytes(m) < PART_LIMIT / 10, `metadata is ${bytes(m)} bytes`);
  // Every one of them is still answered from its receipt.
  for (const { seat, id } of sent) {
    const kept = m.receipts![seat].find((ack) => ack.id === id);
    assert.ok(kept?.ok);
    assert.match(kept.summary!, /^Send this message to /);
  }
  // A refusal with a long text is kept short as well.
  m.receipts = withReceipt(m.receipts, 'host', {
    type: 'ack',
    id: 'refused',
    ok: false,
    error: '😀'.repeat(5000),
    status: 400,
  });
  const refused = m.receipts.host[0];
  assert.ok(refused.error!.length < 300);
  assert.doesNotMatch(refused.error!, /[\ud800-\udbff]…$/);
  parts.save(g, m);
  assert.equal(
    new ObjectParts(parts['storage']).load()!.meta.version,
    m.version,
  );
});

void test('receipts stay inside their budget whatever is sent, by however many seats', () => {
  let receipts: TableMeta['receipts'];
  // Escapes make a short text long once it is stored as JSON.
  const summary = '\u0001'.repeat(4000);
  for (let i = 0; i < 1200; i++)
    receipts = withReceipt(receipts, `seat-${i % 21}`, {
      type: 'ack',
      id: `request-${i}`,
      ok: true,
      summary,
      version: i,
    });
  assert.ok(bytes(receipts) <= RECEIPTS_BYTES, `${bytes(receipts)} bytes`);
  assert.ok(RECEIPTS_BYTES < PART_LIMIT / 2);
  // The newest receipt of every seat is there to answer a retry.
  for (let i = 1200 - 21; i < 1200; i++)
    assert.ok(
      receipts![`seat-${i % 21}`].some((ack) => ack.id === `request-${i}`),
    );
  // A seat on its own keeps its newest hundred.
  let one: TableMeta['receipts'];
  for (let i = 0; i < 150; i++)
    one = withReceipt(one, 'p1', { type: 'ack', id: `r${i}`, ok: true });
  assert.equal(one!.p1.length, RECEIPTS_PER_SEAT);
  assert.equal(one!.p1[0].id, 'r50');
  // Receipts stored before there was a budget are trimmed by the next one.
  const old = Object.fromEntries(
    Array.from({ length: 10 }, (_, s) => [
      `old-${s}`,
      Array.from({ length: 100 }, (_, i) => ({
        type: 'ack' as const,
        id: `old-${s}-${i}`,
        ok: true,
        summary: '界'.repeat(4000),
      })),
    ]),
  );
  assert.ok(bytes(old) > PART_LIMIT);
  const trimmed = withReceipt(old, 'p1', { type: 'ack', id: 'new', ok: true });
  assert.ok(bytes(trimmed) <= RECEIPTS_BYTES);
  assert.equal(trimmed.p1.at(-1)!.id, 'new');
});

void test('a table reloaded before its saved copy was written still writes the rewind snapshot there', async () => {
  const { db, sqlite } = migratedD1();
  const storage = memoryStorage();
  const g = table('SNAPS1');
  await db.batch(createStatements(db, g, 1));
  // A socket action: the commit writes this object's storage and replies;
  // the saved copy is owed.
  const next = structuredClone(g);
  execute(next, host, { action: 'start' }, 1000);
  const entry = next.history.at(-1)!;
  assert.ok(entry.before);
  const m: TableMeta = {
    ...meta(g),
    version: 1,
    projection: {
      id: 'write-1',
      version: 0,
      target: 1,
      credentials: [],
      syncRanked: false,
      snapshots: pendingSnapshots(undefined, next),
    },
  };
  assert.deepEqual(m.projection!.snapshots, [entry.id]);
  new ObjectParts(storage).save(next, m);
  // The object is evicted. What wakes holds the history without its text.
  const parts = new ObjectParts(storage),
    woken = parts.load()!;
  assert.equal(woken.game.history.at(-1)!.before, '');
  parts.restore(woken.game, woken.meta.projection!.snapshots);
  const results = await runWrite(
    db,
    prepareWrite(db, woken.game, 0, '', [], 'write-1', 1),
  );
  assert.equal(results?.[0].meta.changes, 1);
  const row = sqlite
    .prepare('SELECT state FROM session_snapshots WHERE code=? AND id=?')
    .get('SNAPS1', entry.id) as { state: string } | undefined;
  assert.equal(row?.state, entry.before);
  // A table rebuilt from the saved copy can undo the deal.
  const rebuilt = woken.game;
  rebuilt.history.at(-1)!.before = row!.state;
  assert.equal(savedGame(row!.state).phase, 'lobby');
  execute(rebuilt, host, { action: 'undo' }, 2000);
  assert.equal(rebuilt.phase, 'lobby');
  // A snapshot a rewind removed is no longer owed; one already owed stays.
  assert.deepEqual(pendingSnapshots([entry.id, 'gone'], rebuilt), []);
  assert.deepEqual(pendingSnapshots([entry.id], woken.game), []);
  const later = structuredClone(next);
  for (const h of later.history) h.before = '';
  assert.deepEqual(pendingSnapshots([entry.id], later), [entry.id]);
});

void test('an alarm whose commit fails leaves its deadline to be handled again', async () => {
  const g = table('ALARM1');
  const m: TableMeta = { ...meta(g), timerThrough: 500 };
  let fail = true;
  const saved: number[] = [];
  const context = {
    game: g,
    meta: m as TableMeta | undefined,
    parts: {
      save(_: Game, kept: TableMeta) {
        saved.push(kept.timerThrough!);
      },
    },
    async commit(this: void, next: Game) {
      if (fail) throw Error('storage is unavailable');
      // A commit that is written replaces the metadata, as the table does.
      context.meta = { ...context.meta!, version: context.meta!.version + 1 };
      context.game = next;
    },
    async schedule() {},
  };
  const run = (now: number, due: number | null, changed = false) =>
    handledThroughMethod.call(
      context as unknown as ThisParameterType<typeof handledThroughMethod>,
      structuredClone(context.game),
      changed,
      due,
      now,
    );
  await assert.rejects(run(2000, 1500), /unavailable/);
  assert.equal(context.meta!.timerThrough, 500);
  // The next alarm takes the same deadline again and it goes through.
  fail = false;
  await run(2100, 1500);
  assert.equal(context.meta!.timerThrough, 2100);
  assert.equal(context.meta!.version, 2);
  // With nothing due only the mark is written.
  await run(2200, null);
  assert.deepEqual(saved, [2200]);
  // A table that never had a mark gets none from a failed alarm.
  delete context.meta!.timerThrough;
  fail = true;
  await assert.rejects(run(2300, 2250, true), /unavailable/);
  assert.equal('timerThrough' in context.meta!, false);
});
