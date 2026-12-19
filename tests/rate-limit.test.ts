// Per-credential and per-account limits counted in D1 rate_limits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { countAttempt } from '../lib/http/rate-count.ts';
import { errorResponse, RATE_LIMITED } from '../lib/http/response.ts';

function rateDB() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(
    'CREATE TABLE rate_limits (key TEXT PRIMARY KEY NOT NULL, count INTEGER NOT NULL, expires INTEGER NOT NULL)',
  );
  const db = {
    prepare(sql: string) {
      let values: (string | number)[] = [];
      return {
        bind(...args: (string | number)[]) {
          values = args;
          return this;
        },
        async first() {
          return sqlite.prepare(sql).get(...values) ?? null;
        },
        async run() {
          sqlite.prepare(sql).run(...values);
          return { results: [], meta: {} };
        },
      };
    },
  };
  return { db: db as unknown as D1Database, sqlite };
}

const now = 1_800_000_000_000;
const never = () => 1;

void test('a burst beyond 600 table actions from one credential is refused', async () => {
  const { db } = rateDB();
  for (let i = 0; i < 600; i++)
    await countAttempt(db, 'credential-a', 'table-action', 600, now, never);
  await assert.rejects(
    countAttempt(db, 'credential-a', 'table-action', 600, now, never),
    { message: RATE_LIMITED },
  );
  // Another player at the same table has their own credential and bucket.
  await countAttempt(db, 'credential-b', 'table-action', 600, now, never);
  // The next minute starts a new window.
  await countAttempt(
    db,
    'credential-a',
    'table-action',
    600,
    now + 60000,
    never,
  );
});

void test('kinds count separately and keys keep the existing format', async () => {
  const { db, sqlite } = rateDB();
  await countAttempt(db, 'account-1', 'account-write', 1, now, never);
  await countAttempt(db, 'account-1', 'table-action', 1, now, never);
  await assert.rejects(
    countAttempt(db, 'account-1', 'account-write', 1, now, never),
    { message: RATE_LIMITED },
  );
  const key = createHash('sha256')
    .update('account-1:account-write:' + Math.floor(now / 60000))
    .digest('hex');
  assert.deepEqual(
    {
      ...sqlite
        .prepare('SELECT count, expires FROM rate_limits WHERE key=?')
        .get(key),
    },
    { count: 2, expires: now + 120000 },
  );
});

void test('expired rows are cleaned up occasionally', async () => {
  const { db, sqlite } = rateDB();
  sqlite.exec("INSERT INTO rate_limits VALUES ('old', 5, 1)");
  await countAttempt(db, 'x', 'entry', 30, now, () => 0);
  assert.equal(
    sqlite
      .prepare("SELECT count(*) AS n FROM rate_limits WHERE key='old'")
      .get()!.n,
    0,
  );
});

void test('a refused attempt returns 429 with the rate-limit text', async () => {
  const response = errorResponse(Error(RATE_LIMITED), '/api/game');
  assert.equal(response.status, 429);
  const { requestId, ...body } = (await response.json()) as {
    requestId: string;
  };
  assert.match(requestId, /^[0-9a-f-]{36}$/);
  assert.deepEqual(body, { error: RATE_LIMITED });
});
