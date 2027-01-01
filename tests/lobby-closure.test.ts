import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  closeLeftStatements,
  closeLobbyStatements,
  closureOf,
  LOBBY_CLOSED,
  TABLE_LEFT,
  wasLeft,
} from '../lib/game/closures.ts';
import { entryCopy, SAVED_LOBBIES } from '../app/table/page/entry-copy.ts';

function fixture() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  for (const file of readdirSync('drizzle')
    .filter((f) => f.endsWith('.sql'))
    .sort())
    for (const sql of readFileSync(`drizzle/${file}`, 'utf8').split(
      '--> statement-breakpoint',
    ))
      if (sql.trim()) sqlite.exec(sql);
  type Value = string | number | null;
  const statement = (sql: string, params: Value[] = []) => ({
    sql,
    params,
    bind: (...values: unknown[]) => statement(sql, values as Value[]),
    first: async () => sqlite.prepare(sql).get(...params) ?? null,
  });
  const db = {
    prepare: (sql: string) => statement(sql),
    batch: async (list: ReturnType<typeof statement>[]) => {
      sqlite.exec('BEGIN');
      for (const s of list) sqlite.prepare(s.sql).run(...s.params);
      sqlite.exec('COMMIT');
    },
  } as unknown as D1Database;
  return { sqlite, db };
}

/** Two tables with seats, one of them about to close. */
function tables() {
  const { sqlite, db } = fixture();
  // Fill only the session columns that must be set; the tests need the row.
  const columns = (
    sqlite.prepare('PRAGMA table_info(sessions)').all() as {
      name: string;
      notnull: number;
    }[]
  ).filter((c) => c.notnull);
  const insertSession = (code: string) =>
    sqlite
      .prepare(
        `INSERT INTO sessions (${columns.map((c) => c.name).join(',')}) VALUES (${columns.map(() => '?').join(',')})`,
      )
      .run(...columns.map((c) => (c.name === 'code' ? code : 0)));
  insertSession('CLOSED');
  insertSession('OTHERS');
  const member = (token: string, code: string, host: number, expires: number) =>
    sqlite
      .prepare(
        'INSERT INTO members (token_hash,code,player,host,expires) VALUES (?,?,?,?,?)',
      )
      .run(token, code, 'p-' + token, host, expires);
  member('guest', 'CLOSED', 0, 5000);
  member('lapsed', 'CLOSED', 0, 500);
  member('host', 'CLOSED', 1, 5000);
  member('elsewhere', 'OTHERS', 0, 5000);
  return { sqlite, db };
}

void test('closing a lobby lets its seated credentials report the closure', async () => {
  const { sqlite, db } = tables();
  await db.batch(closeLobbyStatements(db, 'CLOSED', 1000) as never);
  assert.equal(
    sqlite.prepare("SELECT 1 FROM sessions WHERE code='CLOSED'").get(),
    undefined,
  );
  assert.equal(
    sqlite.prepare("SELECT 1 FROM members WHERE code='CLOSED'").get(),
    undefined,
    'members cascade with the session',
  );
  assert.deepEqual(await closureOf(db, 'guest', 1000), LOBBY_CLOSED);
  assert.equal(
    await closureOf(db, 'guest', 5000),
    null,
    'lapses with the credential',
  );
  for (const token of ['lapsed', 'host', 'elsewhere', 'unknown'])
    assert.equal(await closureOf(db, token, 1000), null, token);
  assert.equal(await wasLeft(db, 'CLOSED', 1000), false);
});

void test('a table that everyone left tells every seat and its code, until the last seat would have lapsed', async () => {
  const { sqlite, db } = tables();
  await db.batch(closeLeftStatements(db, 'CLOSED', 1000) as never);
  const left = () =>
    sqlite.prepare('SELECT code FROM sessions ORDER BY code').all();
  assert.deepEqual(
    left().map((r) => r.code),
    ['OTHERS'],
  );
  for (const token of ['guest', 'host'])
    assert.deepEqual(await closureOf(db, token, 1000), TABLE_LEFT, token);
  for (const token of ['lapsed', 'elsewhere', 'unknown'])
    assert.equal(await closureOf(db, token, 1000), null, token);
  assert.equal(await wasLeft(db, 'CLOSED', 4999), true);
  assert.equal(await wasLeft(db, 'CLOSED', 5000), false);
  assert.equal(await wasLeft(db, 'OTHERS', 1000), false);

  // A second run, as after a restart in between, finds nothing to change.
  await db.batch(closeLeftStatements(db, 'CLOSED', 2000) as never);
  assert.deepEqual(await closureOf(db, 'guest', 2000), TABLE_LEFT);
  assert.equal(await wasLeft(db, 'CLOSED', 2000), true);

  // A later table with the same code that its Storyteller closes is not
  // said to have been left.
  await db.batch(closeLobbyStatements(db, 'CLOSED', 3000) as never);
  assert.equal(await wasLeft(db, 'CLOSED', 3000), false);
});

void test('a closed lobby tells guests so without pointing them at accounts', () => {
  const copy = entryCopy({
    closure: 'lobbyClosed',
    signedIn: false,
    code: '123456',
  });
  assert.match(copy.heading, /Storyteller closed this lobby/);
  assert.deepEqual(copy.links, [{ href: '/', label: 'Join another game →' }]);
  assert.doesNotMatch(JSON.stringify(copy), /account|saved lobbies|expired/i);
});

void test('signed-in players at a closed lobby are offered their saved lobbies', () => {
  const copy = entryCopy({ closure: 'lobbyClosed', signedIn: true });
  assert.match(copy.heading, /closed/);
  assert.ok(copy.links.some((l) => l.href === SAVED_LOBBIES.href));
});

void test('a table that everyone left says why it is gone and leads home', () => {
  const guest = entryCopy({
    closure: 'everyoneLeft',
    signedIn: false,
    code: '123456',
  });
  assert.match(guest.heading, /closed/);
  assert.match(guest.message, /Everyone had left/);
  assert.deepEqual(guest.links, [{ href: '/', label: 'Back to Play →' }]);
  // A finished game is still in a signed-in player's history.
  assert.ok(
    entryCopy({ closure: 'everyoneLeft', signedIn: true }).links.includes(
      SAVED_LOBBIES,
    ),
  );
});

void test('an invalid credential at a live table asks to rejoin, not about closing', () => {
  for (const signedIn of [false, true]) {
    const copy = entryCopy({ signedIn, code: '123456' });
    assert.equal(copy.heading, 'Return to your seat');
    assert.doesNotMatch(JSON.stringify(copy), /closed/i);
    assert.equal(copy.links[0].href, '/?join=123456');
    assert.equal(
      copy.links.some((l) => l.href === SAVED_LOBBIES.href),
      signedIn,
    );
    if (!signedIn)
      assert.doesNotMatch(JSON.stringify(copy), /account|saved lobbies/i);
  }
  assert.equal(entryCopy({ signedIn: false }).links[0].href, '/');
});
