// Signing in from a page, in the app shell and in a browser. The shell is the
// real adapter (lib/native/capacitor.ts) over a fake sign-in plugin; the
// server is a fake fetch that checks PKCE as /api/accounts/exchange does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { signIn } from '../lib/accounts/sign-in.ts';
import { installCapacitorBridge } from '../lib/native/capacitor.ts';

const g = globalThis as Record<string, unknown>;
const original = {
  window: g.window,
  location: g.location,
  fetch: g.fetch,
};
const set = (name: string, value: unknown) =>
  Object.defineProperty(globalThis, name, {
    value,
    configurable: true,
    writable: true,
  });
test.afterEach(() => {
  for (const [name, value] of Object.entries(original)) set(name, value);
});

const AUTHORIZE = 'https://fearville.app/api/accounts/authorize?ticket=t';
type Sent = { path: string; body: Record<string, string> };

/** The start and exchange routes. `refuse` makes the exchange fail. */
function fakeServer({ refuse = false, offline = false } = {}) {
  const sent: Sent[] = [];
  set('fetch', async (path: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string) as Record<string, string>;
    sent.push({ path, body });
    if (path === '/api/accounts/start')
      return Response.json({ url: AUTHORIZE });
    assert.equal(path, '/api/accounts/exchange');
    if (offline) throw new TypeError('Load failed');
    const issued = sent.findLast((s) => s.path === '/api/accounts/start')!;
    const proof = createHash('sha256')
      .update(body.verifier)
      .digest('base64url');
    return refuse || proof !== issued.body.nativeChallenge
      ? Response.json({ error: 'This code expired.' }, { status: 400 })
      : Response.json({ ok: true });
  });
  return sent;
}

/** A page in the app shell, or in a browser when no plugins are given. */
function fakePage(plugins?: Record<string, unknown>) {
  const visited: string[] = [];
  const page = new EventTarget() as EventTarget & Record<string, unknown>;
  if (plugins)
    page.Capacitor = {
      isNativePlatform: () => true,
      isPluginAvailable: (name: string) => name in plugins,
      Plugins: plugins,
    };
  set('window', page);
  set('location', { assign: (url: string) => visited.push(url) });
  installCapacitorBridge();
  return visited;
}

/** The shell's sign-in window: what it opened, and how it ends. */
function fakeWindow(end: () => Promise<Record<string, unknown>>) {
  const opened: string[] = [];
  return {
    opened,
    plugins: {
      FearvilleAuth: {
        start: ({ url }: { url: string }) => {
          opened.push(url);
          return end();
        },
      },
    },
  };
}
const returns = (query: string) => async () => ({
  url: 'fearville://signin?' + query,
});

void test('in the app, sign-in opens the shell window and exchanges the code without navigating', async () => {
  const sent = fakeServer();
  const shell = fakeWindow(returns('code=one-time'));
  const visited = fakePage(shell.plugins);
  assert.equal(await signIn('google', false), 'signed-in');

  assert.deepEqual(shell.opened, [AUTHORIZE]);
  assert.deepEqual(visited, []);
  const [start, exchange] = sent;
  assert.equal(start.body.provider, 'google');
  assert.equal(start.body.link, false);
  // The start route accepts exactly this shape.
  assert.match(start.body.nativeChallenge, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(
    start.body.nativeChallenge,
    createHash('sha256').update(exchange.body.verifier).digest('base64url'),
  );
  assert.equal('verifier' in start.body, false);
  assert.equal(exchange.body.code, 'one-time');
});

void test('connecting a provider in the app takes the same path', async () => {
  const sent = fakeServer();
  const visited = fakePage(fakeWindow(returns('code=c')).plugins);
  assert.equal(await signIn('apple', true), 'signed-in');
  assert.equal(sent[0].body.provider, 'apple');
  assert.equal(sent[0].body.link, true);
  assert.ok(sent[0].body.nativeChallenge);
  assert.deepEqual(visited, []);
});

void test('closing the shell window ends the attempt without an error or an exchange', async () => {
  const sent = fakeServer();
  fakePage(fakeWindow(async () => ({ cancelled: true })).plugins);
  assert.equal(await signIn('google', false), 'closed');
  assert.deepEqual(
    sent.map((s) => s.path),
    ['/api/accounts/start'],
  );
});

void test('a failed attempt in the app gives a message to show', async () => {
  const retry = { message: 'Could not finish sign-in. Please try again.' };

  // The provider or the callback refused: its own message comes back.
  fakeServer();
  fakePage(fakeWindow(returns('error=This%20account%20is%20banned.')).plugins);
  await assert.rejects(signIn('google', false), {
    message: 'This account is banned.',
  });

  // A return with neither a code nor an error, and a window that cannot open.
  fakePage(fakeWindow(returns('')).plugins);
  await assert.rejects(signIn('google', false), retry);
  fakePage(
    fakeWindow(async () => {
      throw new Error('Could not open sign-in.');
    }).plugins,
  );
  await assert.rejects(signIn('google', false), retry);

  // The exchange refuses the code, or never answers.
  fakePage(fakeWindow(returns('code=late')).plugins);
  fakeServer({ refuse: true });
  await assert.rejects(signIn('google', false), {
    message: 'This code expired.',
  });
  fakeServer({ offline: true });
  await assert.rejects(signIn('google', false), retry);
});

void test('every attempt in the app uses a new verifier and challenge', async () => {
  const sent = fakeServer();
  fakePage(fakeWindow(returns('code=c')).plugins);
  await signIn('google', false);
  await signIn('google', false);
  const values = (path: string, key: string) =>
    new Set(sent.filter((s) => s.path === path).map((s) => s.body[key]));
  assert.equal(values('/api/accounts/start', 'nativeChallenge').size, 2);
  assert.equal(values('/api/accounts/exchange', 'verifier').size, 2);
});

void test('a browser, and a shell without the auth capability, go to the provider', async () => {
  for (const plugins of [undefined, { Haptics: {} }]) {
    const sent = fakeServer();
    const visited = fakePage(plugins);
    assert.equal(await signIn('google', false), 'leaving');
    assert.deepEqual(visited, [AUTHORIZE]);
    assert.deepEqual(sent, [
      {
        path: '/api/accounts/start',
        body: { provider: 'google', link: false },
      },
    ]);
  }
});

void test('a refused start shows the reason and opens nothing', async () => {
  set('fetch', async () =>
    Response.json({ error: 'Not available yet.' }, { status: 503 }),
  );
  const shell = fakeWindow(returns('code=c'));
  const visited = fakePage(shell.plugins);
  await assert.rejects(signIn('apple', false), {
    message: 'Not available yet.',
  });
  assert.deepEqual([...shell.opened, ...visited], []);
});
