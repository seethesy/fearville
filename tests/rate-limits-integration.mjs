// HTTP table actions share the socket path's limit of 600 a minute
// per player credential; other players at the table keep their own budget.
// Sign-in routes share one bucket per client address.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { hostFixtureFetch } from './host-fixture.mjs';
const base = process.env.CT_TEST_URL || 'http://localhost:3000';
async function call(path, token, body) {
  const r = await hostFixtureFetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: r.status, data: await r.json() };
}
const create = await call('/api/session', '', {
  action: 'create',
  name: 'Rate Host',
});
assert.equal(create.status, 200, JSON.stringify(create.data));
const code = create.data.code;
const joined = await Promise.all(
  ['Burst', 'Calm'].map((name) =>
    call('/api/session', '', { action: 'join', code, name }),
  ),
);
assert.ok(joined.every((r) => r.status === 200));
const [burst, calm] = joined.map((r) => r.data.token);

// `{}` passes the limiter, then fails validation without touching the table.
// A burst can straddle two minute windows, so 1201 requests always reach 429.
let limitedAt = 0;
for (let sent = 0; !limitedAt && sent < 1201; sent += 25) {
  const batch = await Promise.all(
    Array.from({ length: Math.min(25, 1201 - sent) }, () =>
      call('/api/game', burst, {}),
    ),
  );
  for (const r of batch) {
    if (r.status === 429) {
      assert.equal(
        r.data.error,
        'Too many attempts. Wait a minute and try again.',
      );
      limitedAt = sent + batch.length;
    } else assert.equal(r.status, 400, JSON.stringify(r.data));
  }
}
assert.ok(limitedAt > 600, `limited after ${limitedAt} requests`);
// Rite actions over HTTP share the same credential bucket.
assert.equal((await call('/api/rite', burst, {})).status, 429);
// Another player at the same table is unaffected.
const other = await call('/api/game', calm, {});
assert.equal(other.status, 400, JSON.stringify(other.data));
assert.equal(other.data.error, 'Choose an action.');
// Reads are not limited.
assert.equal((await call('/api/game', burst)).status, 200);
console.log(
  'PASS: HTTP game and Rite actions are limited per player credential; other players and reads are unaffected.',
);

// ---- Sign-in routes -------------------------------------------------------
// `authorize` and both callbacks count against one bucket per client address
// before any sign-in flow is read or written.
const oauthClient = 'oauth-' + randomBytes(6).toString('hex');
async function oauth(path, init = {}, client = oauthClient) {
  const headers = new Headers(init.headers);
  headers.set('cf-connecting-ip', client);
  return fetch(base + path, { ...init, headers, redirect: 'manual' });
}
const signIn = [
  () => oauth('/api/accounts/authorize?ticket=bad'),
  () => oauth('/api/accounts/callback/google?state=bad'),
  () =>
    oauth('/api/accounts/callback/apple', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'state=bad',
    }),
];
let oauthLimitedAt = 0;
// A burst can straddle two minute windows, so 61 requests always reach 429.
for (let sent = 0; !oauthLimitedAt && sent < 61; sent++) {
  const r = await signIn[sent % signIn.length]();
  if (r.status === 429) oauthLimitedAt = sent + 1;
  // Before the limit: a refused ticket (400) or a redirect with its reason.
  else assert.ok([400, 303].includes(r.status), String(r.status));
}
assert.ok(oauthLimitedAt > 30, `sign-in limited after ${oauthLimitedAt}`);
for (const send of signIn) assert.equal((await send()).status, 429);

// Apple's form post is refused unread past its size cap, with a safe reason.
const huge = await oauth(
  '/api/accounts/callback/apple',
  {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'state=' + 'a'.repeat(64 * 1024),
  },
  'oauth-' + randomBytes(6).toString('hex'),
);
assert.equal(huge.status, 303);
assert.match(
  decodeURIComponent(huge.headers.get('location') ?? ''),
  /error=The sign-in response is too large\.$/,
);
console.log(
  'PASS: sign-in routes share one limit per client address; oversized Apple posts are refused.',
);
