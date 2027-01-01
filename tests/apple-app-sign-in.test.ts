// Sign in with Apple through the iPhone's own sheet: the start and finish
// routes over a real database, with Apple's servers and key as stand-ins.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  exportJWK,
  exportPKCS8,
  generateKeyPair,
  SignJWT,
  decodeJwt,
} from 'jose';
import { migratedD1 } from './sqlite-d1.ts';
import { workerEnvironment } from './worker-modules.ts';

const apple = await generateKeyPair('RS256', { extractable: true });
const other = await generateKeyPair('RS256');
const secretKey = await generateKeyPair('ES256', { extractable: true });
const jwk = {
  ...(await exportJWK(apple.publicKey)),
  kid: 'test',
  alg: 'RS256',
};
const SITES = {
  production: { origin: 'https://fearville.app', bundle: 'app.fearville' },
  staging: {
    origin: 'https://staging.fearville.app',
    bundle: 'app.fearville.staging',
  },
};
const SERVICES_ID = 'app.fearville.web';

type Claims = { sub?: string; aud?: string; nonce?: string; email?: string };
const identityToken = (claims: Claims, key = apple.privateKey) =>
  new SignJWT({
    nonce: claims.nonce,
    email: claims.email ?? 'player@example.invalid',
    email_verified: 'true',
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'test' })
    .setIssuer('https://appleid.apple.com')
    .setSubject(claims.sub ?? 'apple-subject')
    .setAudience(claims.aud ?? SITES.production.bundle)
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(key);

const realFetch = globalThis.fetch;
test.afterEach(() => {
  globalThis.fetch = realFetch;
});

async function site(
  environment: keyof typeof SITES = 'production',
  /** Whose code Apple says it exchanged. */
  codeOf = 'apple-subject',
) {
  const { origin } = SITES[environment];
  const { db, sqlite } = migratedD1();
  Object.assign(workerEnvironment, {
    DB: db,
    ENVIRONMENT: environment,
    APPLE_SERVICES_ID: SERVICES_ID,
    APPLE_TEAM_ID: 'TEAM',
    APPLE_KEY_ID: 'KEY',
    APPLE_PRIVATE_KEY: await exportPKCS8(secretKey.privateKey),
    AUTH_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64url'),
  });
  /** What the server asked Apple, without the keys it fetches once. */
  const asked: { path: string; form: Record<string, string> }[] = [];
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const { host, pathname } = new URL(String(url));
    assert.equal(host, 'appleid.apple.com');
    if (pathname === '/auth/keys') return Response.json({ keys: [jwk] });
    const form = Object.fromEntries(init?.body as URLSearchParams);
    asked.push({ path: pathname, form });
    if (pathname === '/auth/revoke') return new Response(null);
    return Response.json({
      id_token: await identityToken({ sub: codeOf }),
      refresh_token: 'refresh-of-' + form.client_id,
    });
  }) as typeof fetch;
  const routes = {
    '/api/accounts/start': (await import('../app/api/accounts/start/route.ts'))
      .POST,
    '/api/accounts/apple': (await import('../app/api/accounts/apple/route.ts'))
      .POST,
  };
  const { accountView, revokeApple } =
    await import('../lib/accounts/service.ts');
  const send = (path: keyof typeof routes, body: unknown, cookie = '') =>
    routes[path](
      new Request(origin + path, {
        method: 'POST',
        headers: { origin, cookie, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    );
  /** The page's first step: a ticket, and the nonce Apple must return. */
  const start = async (link = false, cookie = '') => {
    const response = await send(
      '/api/accounts/start',
      { provider: 'apple', link, appleSheet: true },
      cookie,
    );
    assert.equal(response.status, 200);
    return (await response.json()) as { ticket: string; nonce: string };
  };
  const finish = (body: Record<string, unknown>, cookie = '') =>
    send('/api/accounts/apple', { code: 'one-time', ...body }, cookie);
  const account = async (response: Response) =>
    (
      await accountView(
        new Request(origin + '/api/accounts', {
          headers: { cookie: cookieOf(response) },
        }),
      )
    ).account;
  return { send, start, finish, account, asked, sqlite, revokeApple };
}
const cookieOf = (response: Response) =>
  (response.headers.get('set-cookie') ?? '').split(';')[0];
const errorOf = async (response: Response) =>
  ((await response.json()) as { error: string }).error;

void test('each app signs in on its own site, with its bundle ID as the client', async () => {
  for (const environment of ['production', 'staging'] as const) {
    const { bundle } = SITES[environment];
    const { start, finish, account, asked } = await site(environment);
    const { ticket, nonce } = await start();
    const response = await finish({
      ticket,
      identityToken: await identityToken({ nonce, aud: bundle }),
      name: 'Xavier Quill',
    });
    assert.equal(response.status, 200);
    // The session is in the HttpOnly cookie alone.
    assert.deepEqual(await response.json(), { ok: true });
    assert.match(
      response.headers.get('set-cookie') ?? '',
      /^ct_account=[\w-]+; HttpOnly; Secure/,
    );
    const signedIn = await account(response);
    assert.equal(signedIn?.name, 'Xavier Quill');
    assert.equal(signedIn?.role, 'player');
    const [{ path, form }] = asked;
    assert.equal(path, '/auth/token');
    assert.equal(form.client_id, bundle);
    assert.equal(decodeJwt(form.client_secret).sub, bundle);
    assert.equal(form.code, 'one-time');
    assert.equal('redirect_uri' in form, false);
  }
});

void test('a player who signed in with Apple on the web gets the same account in the app', async () => {
  const { start, finish, account, sqlite } = await site();
  sqlite.exec(
    `INSERT INTO accounts(id,name,email,created) VALUES ('web-account','Web name','w@example.invalid',0);
     INSERT INTO identities(id,account,provider,refresh_token) VALUES ('apple:apple-subject','web-account','apple','web-token')`,
  );
  const { ticket, nonce } = await start();
  const response = await finish({
    ticket,
    identityToken: await identityToken({ nonce }),
  });
  const signedIn = await account(response);
  assert.equal(signedIn?.id, 'web-account');
  assert.equal(signedIn?.name, 'Web name');
  const identities = sqlite.prepare('SELECT * FROM identities').all();
  assert.equal(identities.length, 1);
  assert.equal(identities[0].refresh_token, 'web-token');
  assert.ok(identities[0].app_refresh_token);
});

void test('an identity token with the wrong audience, nonce or signature is refused', async () => {
  const { start, finish, sqlite, asked } = await site();
  const wrong: [string, (nonce: string) => Promise<string>][] = [
    [
      'another app',
      (nonce) => identityToken({ nonce, aud: SITES.staging.bundle }),
    ],
    ['the web client', (nonce) => identityToken({ nonce, aud: SERVICES_ID })],
    ['another attempt', () => identityToken({ nonce: 'another-nonce' })],
    ['no nonce', () => identityToken({})],
    ['another key', (nonce) => identityToken({ nonce }, other.privateKey)],
    ['not a token', async () => 'nonsense'],
  ];
  for (const [name, token] of wrong) {
    const { ticket, nonce } = await start();
    const response = await finish({
      ticket,
      identityToken: await token(nonce),
    });
    assert.equal(response.status, 400, name);
    assert.equal(response.headers.get('set-cookie'), null, name);
  }
  assert.deepEqual(asked, []);
  assert.equal(sqlite.prepare('SELECT * FROM accounts').all().length, 0);
});

void test('a ticket works once, and a code of someone else signs nobody in', async () => {
  const { start, finish } = await site();
  const { ticket, nonce } = await start();
  const token = await identityToken({ nonce });
  assert.equal((await finish({ ticket, identityToken: token })).status, 200);
  const again = await finish({ ticket, identityToken: token });
  assert.equal(again.status, 400);
  assert.match(await errorOf(again), /already used/);

  const { start: begin, finish: end } = await site('production', 'someone');
  const second = await begin();
  const stolen = await end({
    ticket: second.ticket,
    identityToken: await identityToken({ nonce: second.nonce }),
  });
  assert.equal(stolen.status, 400);
});

void test('Apple connects to the signed-in account, and only for that account', async () => {
  const { start, finish, account, sqlite } = await site();
  const signIn = async (sub: string) => {
    const { ticket, nonce } = await start();
    return finish({
      ticket,
      identityToken: await identityToken({ nonce, sub }),
    });
  };
  // An account that signs in with Google alone.
  const mine = await signIn('apple-subject');
  const owner = (await account(mine))!.id;
  sqlite.exec(
    "UPDATE identities SET id='google:g',provider='google' WHERE id='apple:apple-subject'",
  );
  const attempt = await start(true, cookieOf(mine));
  const token = await identityToken({ nonce: attempt.nonce });
  const signedOut = await finish({
    ticket: attempt.ticket,
    identityToken: token,
  });
  assert.equal(signedOut.status, 400);

  const second = await start(true, cookieOf(mine));
  const linked = await finish(
    {
      ticket: second.ticket,
      identityToken: await identityToken({ nonce: second.nonce }),
    },
    cookieOf(mine),
  );
  assert.equal(linked.status, 200);
  assert.equal((await account(linked))?.id, owner);
  assert.equal(sqlite.prepare('SELECT * FROM accounts').all().length, 1);
});

void test('deleting the account ends the web sign-in and the app sign-in at Apple', async () => {
  const { start, finish, account, asked, sqlite, revokeApple } = await site();
  const { ticket, nonce } = await start();
  const response = await finish({
    ticket,
    identityToken: await identityToken({ nonce }),
  });
  const { id } = (await account(response))!;
  // The same encryption as the web callback, for a token of its own.
  const { encryptToken } = await import('../lib/accounts/oidc.ts');
  sqlite
    .prepare('UPDATE identities SET refresh_token=?')
    .run(
      await encryptToken(
        'refresh-of-web',
        String(workerEnvironment.AUTH_ENCRYPTION_KEY),
      ),
    );
  asked.length = 0;
  await revokeApple(id);
  assert.deepEqual(
    asked.map(({ path, form }) => [
      path,
      form.client_id,
      decodeJwt(form.client_secret).sub,
      form.token,
    ]),
    [
      ['/auth/revoke', SERVICES_ID, SERVICES_ID, 'refresh-of-web'],
      [
        '/auth/revoke',
        'app.fearville',
        'app.fearville',
        'refresh-of-app.fearville',
      ],
    ],
  );
});

void test('only Apple has a sheet of its own, and the web sign-in still gets an address', async () => {
  const { send } = await site();
  Object.assign(workerEnvironment, {
    GOOGLE_CLIENT_ID: 'google',
    GOOGLE_CLIENT_SECRET: 'secret',
  });
  const google = await send('/api/accounts/start', {
    provider: 'google',
    appleSheet: true,
  });
  assert.equal(google.status, 400);
  const web = await send('/api/accounts/start', { provider: 'apple' });
  const answer = (await web.json()) as Record<string, string>;
  assert.deepEqual(Object.keys(answer), ['url']);
});
