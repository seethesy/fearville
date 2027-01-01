import test from 'node:test';
import { steps } from './cases.ts';
import type { Body } from './api.ts';
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { d1 } from './local-d1.ts';
const base = process.env.CT_TEST_URL || 'http://localhost:3000'; // Fixtures are restricted to the local D1 database.
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
const prefix = 'test-' + randomBytes(8).toString('hex'),
  a = prefix + '-a',
  b = prefix + '-b',
  c = prefix + '-c',
  d = prefix + '-d';
const tokenA = randomBytes(32).toString('base64url'),
  tokenB = randomBytes(32).toString('base64url'),
  tokenC = randomBytes(32).toString('base64url'),
  tokenD = randomBytes(32).toString('base64url');
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const nativeCode = randomBytes(32).toString('base64url'),
  expiredCode = randomBytes(32).toString('base64url'),
  verifier = randomBytes(32).toString('base64url');
d1(
  `INSERT INTO accounts(id,name,email,created) VALUES ('${a}','Test A','a@example.invalid',0),('${b}','Test B','b@example.invalid',0),('${c}','Test C','c@example.invalid',0),('${d}','Test D','d@example.invalid',0);
INSERT INTO account_sessions(hash,account,expires) VALUES ('${hash(tokenA)}','${a}',${Date.now() + 600000}),('${hash(tokenB)}','${b}',${Date.now() + 600000}),('${hash(tokenC)}','${c}',${Date.now() + 600000}),('${hash(tokenD)}','${d}',${Date.now() + 600000});
INSERT INTO identities(id,account,provider) VALUES ('google:${a}','${a}','google'),('google:${b}','${b}','google'),('google:${c}','${c}','google');
INSERT INTO native_codes(hash,account,challenge,expires) VALUES ('${hash(nativeCode)}','${a}','${createHash('sha256').update(verifier).digest('base64url')}',${Date.now() + 60000}),('${hash(expiredCode)}','${a}','${createHash('sha256').update(verifier).digest('base64url')}',${Date.now() - 1000});`,
);
async function call(path: string, account = '', body?: Body, member = '') {
  const response = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      'cf-connecting-ip': prefix,
      ...(account ? { 'X-Account-Authorization': 'Bearer ' + account } : {}),
      ...(member ? { Authorization: 'Bearer ' + member } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return {
    status: response.status,
    cookie: response.headers.get('set-cookie') || '',
    data: await json(response, path),
  };
}

void test('Accounts and saved seats', async (t) => {
  const step = steps(t);

  await step(
    'a signed-out device has no account and no provider to sign in with',
    async () => {
      const guest = await call('/api/accounts');
      assert.equal(guest.status, 200);
      assert.equal(guest.data.account, null);
      assert.deepEqual(guest.data.providers, { google: false, apple: false });
      assert.equal(
        (await call('/api/accounts/start', '', { provider: 'google' })).status,
        503,
      );
      assert.equal(
        (await call('/api/accounts/start', '', { provider: 'unknown' })).status,
        400,
      );
      assert.equal(guest.data.reviewSignIn, false);
      assert.equal(
        (
          await call('/api/accounts/review', '', {
            username: 'app-review',
            password: 'correct-horse-battery-staple',
          })
        ).status,
        404,
      );
      assert.equal(
        (
          await call('/api/accounts', '', {
            action: 'resume',
            seat: 'not-owned',
          })
        ).status,
        401,
      );
    },
  );

  await step(
    'an account with no name yet hosts and comes back, and its sign-in name stays private',
    async () => {
      for (const action of ['create', 'createSandbox']) {
        const made = await call('/api/session', tokenD, { action });
        assert.equal(made.status, 200, JSON.stringify(made.data));
        const table = await call(
          '/api/session',
          '',
          undefined,
          made.data.token,
        );
        assert.equal(table.data.hostName, 'Storyteller');
        // Another device of the same account goes back in, still unnamed.
        const back = await call('/api/session', tokenD, {
          action: 'join',
          code: made.data.code,
        });
        assert.equal(back.status, 200, JSON.stringify(back.data));
        assert.equal(back.data.resumed, true);
        assert.equal(back.data.code, made.data.code);
        const stranger = await call('/api/session', '', {
          action: 'join',
          code: made.data.code,
        });
        assert.equal(stranger.status, 400);
        assert.equal(stranger.data.error, 'Enter your name.');
      }
    },
  );

  const { member, resumed } = await step(
    'an account restores only its own seats',
    async () => {
      const started = await call('/api/session', tokenA, {
        action: 'create',
        name: 'Account test host',
      });
      assert.equal(started.status, 200);
      const member = started.data.token;
      const own = await call('/api/accounts', tokenA);
      assert.equal(own.data.seats.length, 1);
      const seat = own.data.seats[0];
      assert.equal(
        (
          await call('/api/accounts', tokenB, {
            action: 'resume',
            seat: seat.id,
          })
        ).status,
        400,
      );
      const resumed = await call('/api/accounts', tokenA, {
        action: 'resume',
        seat: seat.id,
      });
      assert.equal(resumed.status, 200);
      assert.equal(resumed.data.code, started.data.code);
      await call('/api/accounts', tokenB, { action: 'attach' }, member);
      assert.equal((await call('/api/accounts', tokenB)).data.seats.length, 0);
      return { member, resumed };
    },
  );

  const tokenA2 = await step(
    'a sign-in code from the iPhone app works once and with its verifier',
    async () => {
      assert.equal(
        (
          await call('/api/accounts/exchange', '', {
            code: nativeCode,
            verifier: 'wrong',
          })
        ).status,
        400,
      );
      const exchanged = await call('/api/accounts/exchange', '', {
        code: nativeCode,
        verifier,
      });
      assert.equal(exchanged.status, 200);
      // The session is in the HttpOnly cookie alone, never where page scripts read.
      assert.deepEqual(exchanged.data, { ok: true });
      const tokenA2 = /ct_account=([^;]+); HttpOnly; Secure/.exec(
        exchanged.cookie,
      )?.[1];
      assert.ok(tokenA2, 'the exchange sets the session cookie');
      const byCookie = await fetch(base + '/api/accounts', {
        headers: {
          Cookie: 'ct_account=' + tokenA2,
          'cf-connecting-ip': prefix,
        },
      });
      assert.equal((await json(byCookie, '/api/accounts')).account.id, a);
      for (const code of [nativeCode, expiredCode])
        assert.equal(
          (await call('/api/accounts/exchange', '', { code, verifier })).status,
          400,
          'a used or expired code is refused',
        );
      return tokenA2;
    },
  );

  await step(
    "the tips setting is shared by the account's sessions",
    async () => {
      assert.equal((await call('/api/accounts', tokenA2)).data.account.id, a);
      assert.equal(
        (await call('/api/accounts', tokenA2)).data.profile.settings.showTips,
        true,
      );
      assert.equal(
        (
          await call('/api/accounts', tokenA2, {
            action: 'roleTips',
            enabled: false,
          })
        ).status,
        200,
      );
      assert.equal(
        (await call('/api/accounts', tokenA)).data.profile.settings.showTips,
        false,
        'tips preference is shared by account sessions',
      );
      assert.equal(
        (
          await call('/api/accounts', tokenA, {
            action: 'roleTips',
            enabled: true,
          })
        ).status,
        200,
      );
      assert.equal(
        (await call('/api/accounts', tokenA2)).data.profile.settings.showTips,
        true,
      );
    },
  );

  await step(
    "the question before one-time abilities is shared by the account's sessions",
    async () => {
      const asks = async (token: string) =>
        (await call('/api/accounts', token)).data.profile.settings.askOnce;
      assert.equal(await asks(tokenA2), true);
      for (const askOnce of [false, true]) {
        const saved = await call('/api/accounts', tokenA2, {
          action: 'settings',
          settings: { askOnce },
        });
        assert.equal(saved.status, 200);
        assert.equal(await asks(tokenA), askOnce);
      }
    },
  );

  await step(
    'the volumes and mutes are saved apart from the other settings',
    async () => {
      const save = (body: Body) => call('/api/accounts', tokenB, body);
      const saved = async () =>
        (await call('/api/accounts', tokenB)).data.profile.settings;
      // The first save of an account that has no profile yet.
      assert.equal(
        (await save({ action: 'sound', sound: { music: 0 } })).status,
        200,
      );
      assert.equal((await saved()).music, 0);
      assert.equal((await saved()).sfx, 60);
      const settings = { ...(await saved()), reducedMotion: true };
      await save({ action: 'preferences', settings });
      const sound = { music: 25, sfx: 80, musicMuted: true, sfxMuted: false };
      const answer = await save({
        action: 'sound',
        sound: { ...sound, reducedMotion: false },
      });
      assert.deepEqual(answer.data, { sound });
      assert.deepEqual(await saved(), { ...settings, ...sound });
      assert.equal(
        (await save({ action: 'sound', sound: { sfx: 101 } })).status,
        400,
      );
      assert.deepEqual(await saved(), { ...settings, ...sound });
    },
  );

  await step('each setting is saved apart from the others', async () => {
    const save = (settings: unknown) =>
      call('/api/accounts', tokenB, { action: 'settings', settings });
    const saved = async () =>
      (await call('/api/accounts', tokenB)).data.profile.settings;
    const before = await saved();
    const change = {
      largerText: true,
      keepAwake: false,
      muteInBackground: false,
    };
    // Saved at the same moment, none undoes another.
    const answers = await Promise.all(
      Object.entries(change).map(([key, on]) => save({ [key]: on })),
    );
    for (const answer of answers) assert.equal(answer.status, 200);
    assert.deepEqual(answers[0].data, { settings: { largerText: true } });
    assert.deepEqual(await saved(), { ...before, ...change });
    for (const refused of [{ largerText: 'no' }, { theme: 'day' }, {}, null])
      assert.equal((await save(refused)).status, 400);
    assert.deepEqual(await saved(), { ...before, ...change });
  });

  await step('signing out ends that session and its seat', async () => {
    assert.equal(
      (await call('/api/accounts', tokenA, { action: 'signout' }, member))
        .status,
      200,
    );
    assert.equal((await call('/api/accounts', tokenA)).data.account, null);
    assert.equal((await call('/api/game', '', undefined, member)).status, 401);
  });

  await step(
    'deleting an account needs a confirmation and ends every session',
    async () => {
      assert.equal(
        (
          await call('/api/accounts', tokenA2, {
            action: 'delete',
            confirm: 'wrong',
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await call('/api/accounts', tokenA2, {
            action: 'delete',
            confirm: 'DELETE',
          })
        ).status,
        200,
      );
      assert.equal((await call('/api/accounts', tokenA2)).data.account, null);
      assert.equal(
        (await call('/api/game', '', undefined, resumed.data.token)).status,
        401,
      );
      assert.equal((await call('/api/accounts', tokenB)).data.account.id, b);
    },
  );

  await step('account writes are limited for each account', async () => {
    // Account writes are limited to 60 a minute per account. A burst can
    // straddle two minute windows, so 121 writes always reach 429.
    let accountLimitedAt = 0;
    for (let sent = 0; !accountLimitedAt && sent < 121; sent++) {
      const r = await call('/api/accounts', tokenC, {
        action: 'roleTips',
        enabled: sent % 2 === 0,
      });
      if (r.status === 429) {
        assert.equal(
          r.data.error,
          'Too many attempts. Wait a minute and try again.',
        );
        accountLimitedAt = sent + 1;
      } else assert.equal(r.status, 200, JSON.stringify(r.data));
    }
    assert.ok(
      accountLimitedAt > 60,
      `limited after ${accountLimitedAt} writes`,
    );
    // Another account from the same client address keeps its own budget.
    assert.equal(
      (
        await call('/api/accounts', tokenB, {
          action: 'roleTips',
          enabled: true,
        })
      ).status,
      200,
    );
  });
  await call('/api/accounts', tokenB, { action: 'delete', confirm: 'DELETE' });
});

async function json(response: Response, path: string) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    throw Error(path + ' returned ' + response.status + ': ' + text);
  }
}
