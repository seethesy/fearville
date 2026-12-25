// Tutorial progress API integration test. Requires the development
// server (or the local API test server) and the local D1 database with all
// migrations applied, including 0004_tutorial_progress.
import test from 'node:test';
import { steps } from './cases.ts';
import type { Body, Json } from './api.ts';
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { d1 } from './local-d1.ts';

void test('Tutorial progress', async (t) => {
  const step = steps(t);
  const base = process.env.CT_TEST_URL || 'http://localhost:3000';
  const prefix = 'tutorials-' + randomBytes(4).toString('hex');
  const ids = ['a', 'b'].map((x) => prefix + '-' + x);
  const tokens = ids.map(() => randomBytes(32).toString('base64url'));
  const hash = (s: string) => createHash('sha256').update(s).digest('hex');
  d1(
    `INSERT INTO accounts(id,name,email,created) VALUES ${ids.map((id, i) => `('${id}','Tutorial ${i}','${id}@example.invalid',0)`).join(',')};
INSERT INTO account_sessions(hash,account,expires) VALUES ${ids.map((id, i) => `('${hash(tokens[i])}','${id}',${Date.now() + 600000})`).join(',')};`,
  );
  const [tA, tB] = tokens;
  async function call(account: string, body?: Body) {
    const response = await fetch(base + '/api/tutorials', {
      method: body ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        'cf-connecting-ip': prefix,
        ...(account ? { 'X-Account-Authorization': 'Bearer ' + account } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, data: await response.json<Json>() };
  }
  try {
    let r: Awaited<ReturnType<typeof call>>;

    await step("a guest's progress stays on the device", async () => {
      // Guests are told to keep progress on the device; nothing is stored.
      r = await call('');
      assert.deepEqual(r, { status: 200, data: { account: false, seen: [] } });
      r = await call('', {
        action: 'mark',
        id: 'section.rules',
        status: 'skipped',
      });
      assert.equal(r.status, 401);
    });

    await step('an account starts with nothing seen', async () => {
      // Accounts start empty.
      r = await call(tA);
      assert.deepEqual(r.data, { account: true, seen: [] });
    });

    await step('marks are stored in one request or several', async () => {
      // Batch from the web, single item from the iPhone.
      r = await call(tA, {
        action: 'mark',
        items: [
          { id: 'walkthrough.lobby', status: 'completed' },
          { id: 'section.flow', status: 'skipped' },
        ],
      });
      assert.equal(r.status, 200, JSON.stringify(r.data));
      r = await call(tA, {
        action: 'mark',
        id: 'section.night',
        status: 'skipped',
      });
      assert.equal(r.status, 200);
      assert.deepEqual(r.data.seen, [
        { id: 'section.flow', status: 'skipped' },
        { id: 'section.night', status: 'skipped' },
        { id: 'walkthrough.lobby', status: 'completed' },
      ]);
    });

    await step('a finished tutorial is not undone by a skip', async () => {
      // A completion is never downgraded; a skip can be upgraded.
      await call(tA, {
        action: 'mark',
        id: 'walkthrough.lobby',
        status: 'skipped',
      });
      await call(tA, {
        action: 'mark',
        id: 'section.flow',
        status: 'completed',
      });
      r = await call(tA);
      assert.deepEqual(
        Object.fromEntries(r.data.seen.map((s: Json) => [s.id, s.status])),
        {
          'section.flow': 'completed',
          'section.night': 'skipped',
          'walkthrough.lobby': 'completed',
        },
      );
    });

    await step('accounts do not share progress', async () => {
      // Progress is per account (the same account on any device sees the same).
      r = await call(tB);
      assert.deepEqual(r.data.seen, []);
    });

    await step('an unknown tutorial, status or action is refused', async () => {
      // Validation.
      r = await call(tA, { action: 'mark', id: 'nope', status: 'skipped' });
      assert.equal(r.status, 400);
      r = await call(tA, {
        action: 'mark',
        id: 'section.flow',
        status: 'later',
      });
      assert.equal(r.status, 400);
      r = await call(tA, { action: 'explode' });
      assert.equal(r.status, 400);
    });

    await step('a reset clears one account only', async () => {
      // Reset (account settings) clears everything for that account only.
      await call(tB, {
        action: 'mark',
        id: 'section.rules',
        status: 'completed',
      });
      r = await call(tA, { action: 'reset' });
      assert.deepEqual(r.data, { account: true, seen: [] });
      r = await call(tB);
      assert.equal(r.data.seen.length, 1);
    });
  } finally {
    // Account deletion cascades to tutorial progress.
    d1(
      `DELETE FROM accounts WHERE id IN (${ids.map((id) => `'${id}'`).join(',')});`,
    );
  }
});
