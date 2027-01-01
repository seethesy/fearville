// The App Review sign-in, through its route and a real database.
import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewLoginConfig } from '../lib/accounts/review-login.ts';
import { migratedD1 } from './sqlite-d1.ts';
import { workerEnvironment } from './worker-modules.ts';

const PASSWORD = 'correct-horse-battery-staple';
const ORIGIN = 'https://staging.fearville.app';
const staging = {
  ENVIRONMENT: 'staging',
  REVIEW_LOGIN_USERNAME: 'app-review',
  REVIEW_LOGIN_PASSWORD: PASSWORD,
};

async function worker(values: Record<string, unknown> = staging) {
  for (const key of Object.keys(workerEnvironment))
    delete workerEnvironment[key];
  const { db, sqlite } = migratedD1();
  Object.assign(workerEnvironment, values, { DB: db });
  const { POST } = await import('../app/api/accounts/review/route.ts');
  const { accountView } = await import('../lib/accounts/service.ts');
  const send = (body: unknown, origin = ORIGIN) =>
    POST(
      new Request(ORIGIN + '/api/accounts/review', {
        method: 'POST',
        headers: { origin, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    );
  const account = (cookie = '') =>
    accountView(new Request(ORIGIN + '/api/accounts', { headers: { cookie } }));
  return { send, account, sqlite };
}
const right = { username: 'app-review', password: PASSWORD };
const cookieOf = (response: Response) =>
  (response.headers.get('set-cookie') ?? '').split(';')[0];

void test('with both secrets on staging, the form signs in one synthetic player', async () => {
  const { send, account, sqlite } = await worker();
  assert.equal((await account()).reviewSignIn, true);
  const response = await send(right);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('set-cookie') ?? '', /HttpOnly; Secure/);
  const view = await account(cookieOf(response));
  assert.equal(view.account?.id, 'review-signin');
  assert.equal(view.account?.role, 'player');
  assert.match(view.account?.email ?? '', /@example\.invalid$/);

  // The account is kept between sign-ins and comes back once deleted.
  assert.equal((await send(right)).status, 200);
  sqlite.exec("DELETE FROM accounts WHERE id='review-signin'");
  assert.equal((await account(cookieOf(response))).account, null);
  const again = await send(right);
  assert.equal(
    (await account(cookieOf(again))).account?.handle,
    'app_reviewer',
  );
});

void test('anything but the exact username and password is refused and signs nobody in', async () => {
  const wrong = [
    { ...right, password: 'wrong' },
    { ...right, username: 'other' },
    { ...right, password: PASSWORD + ' ' },
    { username: '', password: '' },
    { ...right, password: ['x'] },
  ];
  const { send, sqlite } = await worker();
  for (const body of wrong) {
    const response = await send(body);
    assert.equal(response.status, 401, JSON.stringify(body));
    assert.equal(response.headers.get('set-cookie'), null);
  }
  // The sixth try in a minute is not even looked at.
  assert.equal((await send(right)).status, 429);
  assert.equal(sqlite.prepare('SELECT id FROM accounts').all().length, 0);
});

void test('another site cannot use the form', async () => {
  const { send } = await worker();
  assert.equal((await send(right, 'https://elsewhere.example')).status, 400);
});

void test('the route is not there outside staging or without both secrets', async () => {
  const without: Record<string, unknown>[] = [
    { ENVIRONMENT: 'production' },
    { ENVIRONMENT: 'local' },
    { ENVIRONMENT: undefined },
    { REVIEW_LOGIN_USERNAME: undefined },
    { REVIEW_LOGIN_PASSWORD: '' },
  ];
  for (const change of without) {
    const { send, account } = await worker({ ...staging, ...change });
    assert.equal((await send(right)).status, 404, JSON.stringify(change));
    assert.equal((await account()).reviewSignIn, false);
  }
});

void test('a username or password that is too short keeps the sign-in off', () => {
  assert.equal(
    reviewLoginConfig({ ...staging, REVIEW_LOGIN_USERNAME: 'ab' }),
    null,
  );
  assert.equal(
    reviewLoginConfig({ ...staging, REVIEW_LOGIN_PASSWORD: 'fifteen-letters' }),
    null,
  );
});
