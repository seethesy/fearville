// Notifications over a real database, with Apple's push servers as stand-ins:
// who registers a phone, who is sent what, and when nothing is sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  exportPKCS8,
  generateKeyPair,
  decodeProtectedHeader,
  decodeJwt,
} from 'jose';
import { createStatements } from '../lib/game/part-store.ts';
import { buildFixture } from '../lib/staging/fixtures.ts';
import { migratedD1 } from './sqlite-d1.ts';
import { workerBackground, workerEnvironment } from './worker-modules.ts';

const ORIGIN = 'https://fearville.app';
const CODE = '123456';
const secret = await exportPKCS8(
  (await generateKeyPair('ES256', { extractable: true })).privateKey,
);
const phone = (n: number) => String(n).repeat(64);
const hash = (value: string) =>
  createHash('sha256').update(value).digest('hex');
const realFetch = globalThis.fetch;
test.afterEach(() => {
  globalThis.fetch = realFetch;
});

type Sent = {
  server: string;
  token: string;
  headers: Record<string, string>;
  body: { aps: { alert: unknown }; table: string };
};

/** `answer` is Apple's reason for refusing, or nothing when it accepts. */
async function site({
  on = true,
  key = true,
  environment = 'production',
  answer = (_: { server: string; token: string }): string | undefined =>
    undefined,
} = {}) {
  const { db, sqlite } = migratedD1();
  const now = Date.now();
  await db.batch(
    createStatements(db, buildFixture('lobby', now, { code: CODE }), now),
  );
  for (const name of Object.keys(workerEnvironment))
    delete workerEnvironment[name];
  Object.assign(workerEnvironment, {
    DB: db,
    ENVIRONMENT: environment,
    ...(key && { APNS_KEY_ID: 'KEY', APNS_PRIVATE_KEY: secret }),
    APNS_ENVIRONMENT: environment === 'staging' ? 'sandbox' : 'production',
  });
  const { forgetFlags } = await import('../lib/flags/flags.ts');
  const turn = (value: string) => {
    sqlite
      .prepare(
        "INSERT INTO feature_flags (environment,key,value,updated_by,updated_at) VALUES (?,'push',?,'admin',0) ON CONFLICT(environment,key) DO UPDATE SET value=excluded.value",
      )
      .run(environment, JSON.stringify(value));
    forgetFlags();
  };
  forgetFlags();
  if (on) turn('on');
  const sent: Sent[] = [];
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const { host, pathname } = new URL(String(url));
    const server = {
      'api.push.apple.com': 'production',
      'api.sandbox.push.apple.com': 'sandbox',
    }[host];
    assert.ok(server, host);
    const token = pathname.replace('/3/device/', '');
    sent.push({
      server,
      token,
      headers: init?.headers as Record<string, string>,
      body: JSON.parse(init?.body as string) as Sent['body'],
    });
    const reason = answer({ server, token });
    return reason
      ? Response.json(
          { reason },
          { status: reason === 'Unregistered' ? 410 : 400 },
        )
      : new Response(null);
  }) as typeof fetch;
  const { POST } = await import('../app/api/push/route.ts');
  /** Signs `name` in, and gives the way their app talks to the server. */
  const player = (name: string, expires = Date.now() + 1e9) => {
    sqlite
      .prepare(
        'INSERT OR IGNORE INTO accounts(id,name,email,created) VALUES (?,?,?,0)',
      )
      .run(name, name, `${name}@example.invalid`);
    sqlite
      .prepare(
        'INSERT INTO account_sessions(hash,account,expires,issued) VALUES (?,?,?,0)',
      )
      .run(hash(`${name}-session`), name, expires);
    return (body: unknown) =>
      POST(
        new Request(ORIGIN + '/api/push', {
          method: 'POST',
          headers: { origin: ORIGIN, cookie: `ct_account=${name}-session` },
          body: JSON.stringify(body),
        }),
      );
  };
  /** Registers a phone for each of `names`, each with a seat at the table. */
  const seat = async (...names: string[]) => {
    for (const [i, name] of names.entries()) {
      const post = player(name);
      const answer = await post({ action: 'register', token: phone(i + 1) });
      assert.equal(answer.status, 200);
      sqlite
        .prepare(
          'INSERT INTO account_seats(id,account,code,player,host) VALUES (?,?,?,?,0)',
        )
        .run(`${CODE}:p${i + 1}`, name, CODE, `p${i + 1}`);
    }
  };
  const devices = () =>
    sqlite
      .prepare(
        'SELECT token,account,environment FROM push_devices ORDER BY token',
      )
      .all()
      .map((row) => ({ ...row }));
  return { db, sqlite, sent, player, seat, devices, turn };
}

/** Three players, before and after the vote on the third opens. */
function votes() {
  const before = buildFixture('voting-no-rite', Date.now(), { code: CODE });
  delete before.sandbox;
  before.players = before.players.slice(0, 3);
  before.players.forEach((p, i) => {
    p.id = `p${i + 1}`;
    p.alive = true;
  });
  before.active = { ...before.active!, target: 'p3', votes: {} };
  const after = structuredClone(before);
  before.phase = 'defense';
  return [before, after] as const;
}

void test('an open vote sends each voter one notification that names the table', async () => {
  const { sent, seat, devices } = await site();
  await seat('ann', 'bea', 'cat');
  const { callPlayers } = await import('../lib/push/send.ts');
  await callPlayers(...votes(), CODE);
  // The third player is the one voted on.
  assert.deepEqual(sent.map((s) => s.token).sort(), [phone(1), phone(2)]);
  const [{ server, headers, body }] = sent;
  assert.equal(server, 'production');
  assert.deepEqual(body, {
    aps: {
      alert: { title: 'A vote is open', body: 'Cast your vote at the table.' },
      sound: 'default',
      'thread-id': CODE,
    },
    table: CODE,
  });
  const token = headers.authorization.replace('bearer ', '');
  assert.equal(decodeProtectedHeader(token).kid, 'KEY');
  assert.equal(decodeJwt(token).iss, 'TV2PQGFFGU');
  assert.ok(Date.now() / 1000 - decodeJwt(token).iat! < 1801);
  assert.equal(headers['apns-topic'], 'app.fearville');
  assert.equal(headers['apns-push-type'], 'alert');
  assert.equal(headers['apns-collapse-id'], `table-${CODE}`);
  assert.deepEqual(
    devices().map((d) => d.environment),
    ['production', 'production', null],
  );
});

void test('with the switch off, or without a key, no phone registers and nothing is sent', async () => {
  const { sent, seat, player, turn } = await site();
  await seat('ann', 'bea', 'cat');
  const { callPlayers, callInvited } = await import('../lib/push/send.ts');
  turn('off');
  await callPlayers(...votes(), CODE);
  await callInvited('ann', CODE, Date.now() + 1000);
  assert.deepEqual(sent, []);
  const refused = await player('dot')({ action: 'register', token: phone(4) });
  assert.equal(refused.status, 400);

  for (const options of [{ on: false }, { key: false }]) {
    const other = await site(options);
    const answer = await other.player('ann')({
      action: 'register',
      token: phone(1),
    });
    assert.equal(answer.status, 400);
    assert.deepEqual(other.devices(), []);
  }
});

void test('the account says whether the app may offer notifications', async () => {
  for (const [options, offered] of [
    [{}, true],
    [{ on: false }, false],
    [{ key: false }, false],
  ] as const) {
    const { player } = await site(options);
    player('ann');
    const { accountView } = await import('../lib/accounts/service.ts');
    const view = await accountView(
      new Request(ORIGIN + '/api/accounts', {
        headers: { cookie: 'ct_account=ann-session' },
      }),
    );
    assert.equal(view.push, offered);
  }
});

void test('a phone belongs to the sign-in that registered it', async () => {
  const { db, sqlite, sent, player, seat, devices } = await site();
  await seat('ann', 'bea');
  const { callInvited } = await import('../lib/push/send.ts');

  // Apple gave the phone a new token: the old one goes.
  const ann = player('ann-again');
  await ann({ action: 'register', token: phone(7) });
  await ann({ action: 'register', token: phone(8) });
  assert.deepEqual(
    devices().map((d) => [d.token, d.account]),
    [
      [phone(1), 'ann'],
      [phone(2), 'bea'],
      [phone(8), 'ann-again'],
    ],
  );
  // Somebody else signed in on the same phone: it is theirs now.
  await player('cat')({ action: 'register', token: phone(8) });
  await callInvited('ann-again', CODE, Date.now() + 1000);
  assert.deepEqual(sent, []);

  // Turned off on the phone, signed out, signed out everywhere, deleted.
  assert.equal((await ann({ action: 'forget' })).status, 200);
  const cat = { token: phone(8), account: 'cat', environment: null };
  assert.deepEqual(devices()[2], cat);
  sqlite
    .prepare('DELETE FROM account_sessions WHERE hash=?')
    .run(hash('cat-session'));
  const { deleteAccountData } = await import('../lib/accounts/deletion.ts');
  await deleteAccountData(db, 'bea');
  assert.deepEqual(
    devices().map((d) => d.account),
    ['ann'],
  );
  // A sign-in that ran out, and a ban.
  sqlite.exec('UPDATE account_sessions SET expires=1');
  await callInvited('ann', CODE, Date.now() + 1000);
  sqlite.exec(
    "UPDATE account_sessions SET expires=9e15; UPDATE accounts SET banned='x'",
  );
  await callInvited('ann', CODE, Date.now() + 1000);
  assert.deepEqual(sent, []);
});

void test('the staging app is found on either of Apple’s servers, and remembered', async () => {
  const { sent, seat, devices } = await site({
    environment: 'staging',
    // A TestFlight build: its token is unknown to the sandbox.
    answer: ({ server }) =>
      server === 'sandbox' ? 'BadDeviceToken' : undefined,
  });
  await seat('ann');
  const { callInvited } = await import('../lib/push/send.ts');
  const call = () => callInvited('ann', CODE, Date.now() + 1000);
  await call();
  assert.deepEqual(
    sent.map((s) => s.server),
    ['sandbox', 'production'],
  );
  assert.equal(sent[1].headers['apns-topic'], 'app.fearville.staging');
  assert.equal(devices()[0].environment, 'production');
  await call();
  assert.deepEqual(
    sent.slice(2).map((s) => s.server),
    ['production'],
  );
});

void test('a phone Apple no longer knows is forgotten, and other refusals are logged without it', async (t) => {
  const reasons: Record<string, string> = {
    [phone(1)]: 'Unregistered',
    [phone(2)]: 'InvalidProviderToken',
    [phone(3)]: 'BadDeviceToken',
  };
  const { seat, devices } = await site({
    answer: ({ token }) => reasons[token],
  });
  await seat('ann', 'bea', 'cat');
  const errors = t.mock.method(console, 'error', () => {});
  const { callInvited } = await import('../lib/push/send.ts');
  for (const name of ['ann', 'bea', 'cat'])
    await callInvited(name, CODE, Date.now() + 1000);
  assert.deepEqual(
    devices().map((d) => d.account),
    ['bea'],
  );
  assert.deepEqual(
    errors.mock.calls.map((c) => c.arguments),
    [
      [
        {
          event: 'push_refused',
          table: CODE,
          reasons: ['InvalidProviderToken'],
        },
      ],
    ],
  );
});

void test('a push server that cannot be reached never reaches the game', async (t) => {
  const { seat } = await site();
  await seat('ann', 'bea', 'cat');
  const errors = t.mock.method(console, 'error', () => {});
  globalThis.fetch = (async () => {
    throw new Error(`no route to ${phone(1)}`);
  }) as typeof fetch;
  const { callPlayers } = await import('../lib/push/send.ts');
  await callPlayers(...votes(), CODE);
  assert.equal(errors.mock.callCount(), 2);
  assert.doesNotMatch(
    JSON.stringify(errors.mock.calls.map((c) => c.arguments)),
    new RegExp(phone(1)),
  );
});

void test('only a signed-in player on the site itself can register a phone', async () => {
  const { player, devices } = await site();
  const ann = player('ann');
  for (const token of [undefined, 7, '', 'not hex'.repeat(10), 'a'.repeat(201)])
    assert.equal((await ann({ action: 'register', token })).status, 400);
  assert.equal((await ann({ action: 'other' })).status, 400);
  const { POST } = await import('../app/api/push/route.ts');
  const register = (headers: Record<string, string>) =>
    POST(
      new Request(ORIGIN + '/api/push', {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'register', token: phone(1) }),
      }),
    );
  assert.equal((await register({ origin: ORIGIN })).status, 401);
  assert.equal(
    (
      await register({
        origin: 'https://elsewhere.example',
        cookie: 'ct_account=ann-session',
      })
    ).status,
    400,
  );
  assert.deepEqual(devices(), []);
  assert.equal(workerBackground.length, 0);
});
