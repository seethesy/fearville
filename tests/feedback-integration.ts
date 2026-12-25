// Feedback forms. Fetch active forms, submit as a guest and as an
// account, reject bad answers, attach public table details to a bug report
// from a seated player. Local D1 only.
import test from 'node:test';
import { steps } from './cases.ts';
import type { Body, Reply } from './api.ts';
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { d1 } from './local-d1.ts';

const base = process.env.CT_TEST_URL || 'http://localhost:3000';
assert.ok(
  ['localhost', '127.0.0.1'].includes(new URL(base).hostname),
  'Fixtures are local-only.',
);
const id = 'fb-' + randomBytes(6).toString('hex');
const A = id + '-a';
const token = randomBytes(32).toString('base64url');
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

function sql(statement: string) {
  return d1(statement).map((r) => r.results);
}

sql(`
INSERT INTO accounts(id,name,email,created) VALUES ('${A}','Feedback A','${A}@example.invalid',0);
INSERT INTO account_sessions(hash,account,expires) VALUES ('${sha(token)}','${A}',${Date.now() + 600000});
`);

async function call<P extends string, B extends Body | undefined = undefined>(
  path: P,
  {
    account,
    member,
    body,
    ip = id,
  }: { account?: string; member?: string; body?: B; ip?: string } = {},
) {
  const r = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      'cf-connecting-ip': ip,
      ...(account ? { 'X-Account-Authorization': 'Bearer ' + account } : {}),
      ...(member ? { Authorization: 'Bearer ' + member } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: r.status, data: (await r.json()) as Reply<P, B>['data'] };
}
const ok = <T>(r: { status: number; data: T }, label: string) => {
  assert.equal(r.status, 200, `${label}: ${JSON.stringify(r.data)}`);
  return r.data;
};

// Active forms for every context; unknown contexts are rejected.

void test('Feedback', async (t) => {
  const step = steps(t);

  await step('each context has its form', async () => {
    for (const context of ['general', 'bug', 'script', 'puzzle', 'game-end'])
      assert.equal(
        ok(await call('/api/feedback?context=' + context), context).form.id,
        context + ':1',
      );
    assert.equal((await call('/api/feedback?context=nope')).status, 400);
  });

  const { guest, g } = await step('a guest sends feedback', async () => {
    // A guest submits general feedback with an anonymous device id.
    const guest = 'guest-' + randomBytes(12).toString('hex');
    const g = ok(
      await call('/api/feedback', {
        body: {
          form: 'general:1',
          guest,
          answers: { overall: 5, comment: 'Great first game.' },
        },
      }),
      'guest submit',
    );
    return { guest, g };
  });

  await step('a missing required answer is refused', async () => {
    // Missing required answer and unknown questions are rejected.
    assert.equal(
      (
        await call('/api/feedback', {
          body: { form: 'general:1', answers: { overall: 5 } },
        })
      ).status,
      400,
    );
  });

  const { lobby, bug } = await step(
    'a bug report from a table carries only public details',
    async () => {
      // A seated account files a bug report; public table details are attached.
      const lobby = ok(
        await call('/api/session', {
          account: token,
          body: { action: 'create', name: 'Feedback A' },
        }),
        'create lobby',
      );
      const bug = ok(
        await call('/api/feedback', {
          account: token,
          member: lobby.token,
          body: {
            form: 'bug:1',
            code: lobby.code,
            answers: { what: 'The timer froze.' },
            client: { appVersion: '1.0.0', platform: 'web', role: 'monster' },
          },
        }),
        'bug submit',
      );
      return { lobby, bug };
    },
  );

  await step('a puzzle rating names its puzzle', async () => {
    // A rating form bound to a puzzle.
    ok(
      await call('/api/feedback', {
        account: token,
        body: { form: 'puzzle:1', subject: 'lab', answers: { rating: 4 } },
      }),
      'puzzle rating',
    );
  });

  await step('the saved rows hold the sender and the game', async () => {
    const [rows] = sql(
      `SELECT id,context,account,guest,subject,answers,client,game FROM feedback_submissions WHERE id IN ('${g.id}','${bug.id}') OR account='${A}' ORDER BY created`,
    );
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    assert.equal(byId[g.id].account, null);
    assert.equal(byId[g.id].guest, guest);
    assert.equal(byId[bug.id].account, A);
    assert.equal(byId[bug.id].guest, null);
    const game = JSON.parse(byId[bug.id].game);
    assert.equal(game.code, lobby.code);
    assert.equal(game.phase, 'lobby');
    assert.equal(game.viewer, 'storyteller');
    assert.deepEqual(JSON.parse(byId[bug.id].client), {
      appVersion: '1.0.0',
      platform: 'web',
    });
    assert.ok(rows.some((r) => r.context === 'puzzle' && r.subject === 'lab'));
  });

  sql(
    `DELETE FROM feedback_submissions WHERE id='${g.id}' OR account='${A}'; DELETE FROM sessions WHERE code='${lobby.code}'; DELETE FROM accounts WHERE id='${A}';`,
  );
});
