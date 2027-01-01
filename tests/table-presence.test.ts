// The times of a table that everyone has left, and the scheduled look at
// tables. What the live object does with them is in `table-object/left.test.ts`.
import assert from 'node:assert/strict';
import test from 'node:test';
import { FALLBACK_POLL_MS } from '../lib/game/socket-client.ts';
import {
  ASKED_LATELY,
  goneAt,
  isHere,
  LEFT_GAME,
  LEFT_IDLE,
} from '../lib/game/table-object/presence.ts';
import { lookAtTables, TABLES_PER_RUN } from '../lib/runtime/expiry.ts';
import { buildFixture } from '../lib/staging/fixtures.ts';
import { openTable } from './real-table.ts';
import { migratedD1 } from './sqlite-d1.ts';

const MINUTE = 60_000;

void test('a left lobby and a finished game have 30 minutes, a game in progress 3 hours', () => {
  const left = 1_000_000;
  assert.equal(goneAt({ phase: 'lobby' }, left), left + 30 * MINUTE);
  for (const phase of ['night', 'discussion', 'voting', 'dayReview'] as const)
    assert.equal(goneAt({ phase }, left), left + 180 * MINUTE, phase);
  const ended = (gameEndedAt?: number) =>
    goneAt({ phase: 'ended', gameEndedAt }, left) - left;
  assert.equal(ended(), LEFT_IDLE);
  assert.equal(ended(left - MINUTE), LEFT_IDLE);
  // It ended by itself after everyone had gone.
  assert.equal(ended(left + 60 * MINUTE), 90 * MINUTE);
  assert.equal(ended(left + 179 * MINUTE), LEFT_GAME);
});

void test('a page that asks over HTTP is not forgotten between two requests', () => {
  assert.ok(ASKED_LATELY > FALLBACK_POLL_MS);
  // What a restart loses of the last request stays under a minute, so a
  // table is never deleted before minute 29.
  assert.ok(ASKED_LATELY < MINUTE);
});

void test('a seat is here while its page is connected, and the alarm waits for the last one', async () => {
  const table = await openTable(
    buildFixture('discussion', Date.now(), { code: 'HERE01' }),
  );
  const { inside } = table;
  const [first, second] = inside.game!.players.map((p) => p.id);
  const socket = table.connect(first);
  await inside.schedule();
  assert.equal(isHere(inside, first), true);
  assert.equal(isHere(inside, second), false);
  assert.ok(table.alarmAt()! < Date.now() + LEFT_IDLE);
  const before = Date.now();
  await table.table.webSocketClose(socket as unknown as WebSocket);
  assert.equal(isHere(inside, first), false);
  assert.ok(table.alarmAt()! >= before + LEFT_GAME);
  assert.ok(table.alarmAt()! <= Date.now() + LEFT_GAME);
});

void test('the scheduled look takes so many tables a run, none too young, and one failure stops no other', async () => {
  const { db, sqlite } = migratedD1();
  const now = 10 * LEFT_GAME;
  const insert = sqlite.prepare(
    "INSERT INTO sessions (code,state,version,created) VALUES (?,'{}',0,?)",
  );
  insert.run('YOUNG', now - LEFT_IDLE + 1);
  for (let i = 0; i < TABLES_PER_RUN + 20; i++) insert.run(`OLD${i}`, 0);
  const { error } = console;
  const logged: unknown[] = [];
  console.error = (...entry) => void logged.push(...entry);
  const seen: string[] = [];
  let busy = 0,
    most = 0;
  try {
    await lookAtTables(db, now, async (code) => {
      most = Math.max(most, ++busy);
      await new Promise((resolve) => setImmediate(resolve));
      busy--;
      seen.push(code);
      if (seen.length === 5) throw Error('Judge is the Monster');
    });
  } finally {
    console.error = error;
  }
  assert.equal(seen.length, TABLES_PER_RUN);
  assert.equal(new Set(seen).size, TABLES_PER_RUN);
  assert.ok(!seen.includes('YOUNG'));
  assert.ok(most <= 10);
  assert.equal(logged.length, 1);
  assert.doesNotMatch(JSON.stringify(logged), /Monster/);
});
