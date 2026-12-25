import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  addSmokeAccounts,
  removeSmokeAccounts,
  smokeAccounts,
} from '../scripts/smoke-accounts.mjs';
import { migratedD1 } from './sqlite-d1.ts';

function database() {
  const { sqlite } = migratedD1();
  const query = async (sql: string, params: (string | number)[] = []) => [
    { results: sqlite.prepare(sql).all(...params) as Record<string, never>[] },
  ];
  const count = (table: string) =>
    Number(sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()!.n);
  const table = (code: string, account: string, host: number) => {
    sqlite
      .prepare(
        'INSERT OR IGNORE INTO sessions(code,state,created) VALUES (?,?,0)',
      )
      .run(code, '{}');
    sqlite
      .prepare(
        'INSERT INTO account_seats(id,account,code,player,host) VALUES (?,?,?,?,?)',
      )
      .run(`${code}:${account}`, account, code, 'p-' + account, host);
  };
  return { sqlite, query, count, table };
}

void test('a smoke account signs in with its token until its credential expires', async () => {
  const { sqlite, query } = database();
  const accounts = smokeAccounts(2);
  assert.notEqual(accounts[0].token, accounts[1].token);
  await addSmokeAccounts(query, accounts, 1000);
  for (const { id, token } of accounts) {
    const session = sqlite
      .prepare('SELECT account,expires FROM account_sessions WHERE hash=?')
      .get(createHash('sha256').update(token).digest('hex'));
    assert.deepEqual({ ...session }, { account: id, expires: 301_000 });
  }
});

void test('removal deletes the smoke accounts and the tables they host, and nothing else', async () => {
  const { sqlite, query, count, table } = database();
  const accounts = smokeAccounts(2);
  await addSmokeAccounts(query, accounts);
  sqlite
    .prepare(
      "INSERT INTO accounts(id,name,email,created) VALUES ('real','R','r@example.invalid',0)",
    )
    .run();
  table('111111', accounts[0].id, 1);
  table('222222', 'real', 1);
  // A smoke account that only plays at somebody's table leaves it standing.
  table('222222', accounts[1].id, 0);
  await removeSmokeAccounts(query, accounts);
  assert.deepEqual(
    sqlite
      .prepare('SELECT code FROM sessions')
      .all()
      .map((r) => r.code),
    ['222222'],
  );
  assert.deepEqual(
    sqlite
      .prepare('SELECT id FROM accounts')
      .all()
      .map((r) => r.id),
    ['real'],
  );
  assert.equal(count('account_sessions'), 0);
  assert.equal(count('account_seats'), 1);
});

void test('removal fails loudly when a row is still there', async () => {
  const { query } = database();
  const accounts = smokeAccounts(1);
  await addSmokeAccounts(query, accounts);
  await assert.rejects(
    removeSmokeAccounts(
      async (sql: string, params: (string | number)[]) =>
        sql.startsWith('DELETE') ? [{ results: [] }] : query(sql, params),
      accounts,
    ),
    /were not removed/,
  );
});
