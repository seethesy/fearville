// The Worker's cron handler deletes rows that have lapsed and leaves the
// ones still in use. Needs the integration runner's server: the handler is
// reached through its loopback endpoint, not over the public API.
import test from 'node:test';
import type { Json } from './api.ts';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { hostFixtureFetch } from './host-fixture.ts';
import { d1 } from './local-d1.ts';

const base = process.env.CT_TEST_URL || 'http://localhost:3000';
if (!process.env.CT_D1_URL) {
  console.log('SKIP: the cron handler is only reachable under the runner.');
  process.exit(0);
}

void test('The daily clean-up deletes lapsed records and keeps live tables', async () => {
  const tag = 'cleanup-' + randomBytes(6).toString('hex');
  const past = Date.now() - 60_000;
  const future = Date.now() + 3_600_000;

  const created = await hostFixtureFetch(base + '/api/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'create', name: 'Cleanup Host' }),
  });
  assert.equal(created.status, 200);
  const { code, token } = await created.json<Json>();

  const account = tag + '-account';
  d1(
    [
      `INSERT INTO accounts (id,name,email,created) VALUES ('${account}','Cleanup','${tag}@example.invalid',0)`,
      ...['lapsed', 'live'].flatMap((state) => {
        const id = `${tag}-${state}`;
        const expires = state === 'lapsed' ? past : future;
        return [
          `INSERT INTO account_sessions (hash,account,expires) VALUES ('${id}','${account}',${expires})`,
          `INSERT INTO oauth_flows (hash,provider,verifier,nonce,expires) VALUES ('${id}','google','v','n',${expires})`,
          `INSERT INTO native_codes (hash,account,challenge,expires) VALUES ('${id}','${account}','c',${expires})`,
          `INSERT INTO rate_limits (key,count,expires) VALUES ('${id}',1,${expires})`,
          `INSERT INTO lobby_closures (token_hash,closed,expires) VALUES ('${id}',${past},${expires})`,
          `INSERT INTO members (token_hash,code,player,host,expires) VALUES ('${id}','${code}','${id}',0,${expires})`,
          `INSERT INTO admin_views (session,admin,viewer,created) VALUES ('${id}','${account}','player',${past})`,
          `INSERT INTO admin_table_grants (token,admin,code,mode,created) VALUES ('${id}','${account}','${code}','observe',${past})`,
        ];
      }),
    ].join(';\n'),
  );

  const ran = await fetch(new URL('/scheduled', process.env.CT_D1_URL), {
    method: 'POST',
  });
  assert.equal(ran.status, 200, await ran.clone().text());
  assert.equal((await ran.json<Json>()).outcome, 'ok');

  const tables = {
    account_sessions: 'hash',
    oauth_flows: 'hash',
    native_codes: 'hash',
    rate_limits: 'key',
    lobby_closures: 'token_hash',
    members: 'token_hash',
    admin_views: 'session',
    admin_table_grants: 'token',
  };
  const left = d1(
    Object.entries(tables)
      .map(
        ([table, key]) =>
          `SELECT ${key} AS id FROM ${table} WHERE ${key} LIKE '${tag}-%'`,
      )
      .join(';\n'),
  );
  Object.keys(tables).forEach((table, i) =>
    assert.deepEqual(
      left[i].results.map((row) => row.id),
      [`${tag}-live`],
      table,
    ),
  );

  // The Storyteller's own credential is in use and still works.
  const still = await hostFixtureFetch(base + '/api/game?code=' + code, {
    headers: { Authorization: 'Bearer ' + token },
  });
  assert.equal(still.status, 200);

  d1(
    [
      ...Object.entries(tables).map(
        ([table, key]) => `DELETE FROM ${table} WHERE ${key} LIKE '${tag}-%'`,
      ),
      `DELETE FROM accounts WHERE id='${account}'`,
      `DELETE FROM sessions WHERE code='${code}'`,
    ].join(';\n'),
  );
});
