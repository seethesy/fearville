// A table described by its code before anyone joins it, a script chosen as a
// table is made, and the facts beside the way back in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { steps } from './cases.ts';
import type { Body, Json } from './api.ts';
import { hostFixtureFetch } from './host-fixture.ts';
import { d1 } from './local-d1.ts';

const base = process.env.CT_TEST_URL || 'http://localhost:3000';

async function call(
  path: string,
  {
    token,
    body,
    address = 'preview-suite',
  }: { token?: string; body?: Body; address?: string } = {},
) {
  const response = await hostFixtureFetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      'cf-connecting-ip': address,
      ...(token ? { Cookie: 'ct_session=' + token } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, data: (await response.json()) as Json };
}
const preview = (code: string, token?: string, address?: string) =>
  call('/api/session/preview?code=' + code, { token, address });

async function make(script?: string) {
  const made = await call('/api/session', {
    body: { action: 'create', name: 'Mara', ...(script ? { script } : {}) },
  });
  assert.equal(made.status, 200, JSON.stringify(made.data));
  return made.data as { code: string; token: string };
}
async function join(code: string, name: string, address?: string) {
  const joined = await call('/api/session', {
    body: { action: 'join', code, name },
    address,
  });
  assert.equal(joined.status, 200, JSON.stringify(joined.data));
  return joined.data as { token: string };
}
/** Move a table to another phase; it loads the new row on its next read. */
const setPhase = (code: string, phase: string, night = 0) =>
  d1(
    `UPDATE sessions SET version=version+1,state=json_set(state,'$.phase','${phase}','$.night',${night}) WHERE code='${code}'`,
  );

void test('A table described by its code', async (t) => {
  const step = steps(t);

  const { host, player } = await step(
    'a guest reads whose table it is and no player’s name',
    async () => {
      const host = await make();
      const player = await join(host.code, 'Secret Ada');
      await join(host.code, 'Secret Bram');
      const { status, data } = await preview(host.code);
      assert.equal(status, 200, JSON.stringify(data));
      const { hostAvatar, ...facts } = data;
      assert.deepEqual(facts, {
        code: host.code,
        hostName: 'Mara',
        script: 'horrors',
        scriptName: 'Horrors of Fearville',
        players: 2,
        seats: 10,
        lobby: true,
      });
      assert.match(hostAvatar, /^\S+$/, 'the Storyteller’s own picture');
      assert.doesNotMatch(JSON.stringify(data), /Secret/);
      return { host, player };
    },
  );

  await step('a player of the table is told they have a seat', async () => {
    assert.equal((await preview(host.code, player.token)).data.seated, true);
    assert.equal((await preview(host.code, host.token)).data.seated, true);
  });

  await step('the way back in on night 2 names it and the seated', async () => {
    setPhase(host.code, 'night', 2);
    for (const token of [host.token, player.token]) {
      const { status, data } = await call('/api/session', { token });
      assert.equal(status, 200, JSON.stringify(data));
      assert.equal(data.phase, 'night');
      assert.equal(data.night, 2);
      assert.equal(data.players, 2);
      assert.equal(data.scriptName, 'Horrors of Fearville');
      assert.match(data.hostAvatar, /^\S+$/);
    }
  });

  await step(
    'an unknown code, a closed table, a sandbox and a finished game answer alike',
    async () => {
      const closed = await make();
      const shut = await call('/api/session', {
        token: closed.token,
        body: { action: 'deleteLobby' },
      });
      assert.equal(shut.status, 200, JSON.stringify(shut.data));
      const sandbox = await call('/api/session', {
        body: { action: 'createSandbox', name: 'Mara' },
      });
      assert.equal(sandbox.status, 200, JSON.stringify(sandbox.data));
      setPhase(host.code, 'ended', 2);
      const answers = [];
      for (const code of [
        '999999',
        closed.code,
        sandbox.data.code,
        host.code,
      ]) {
        const { status, data } = await preview(code);
        const { requestId, ...rest } = data;
        assert.ok(requestId);
        answers.push({ status, rest });
      }
      assert.equal(answers[0].status, 404);
      for (const answer of answers) assert.deepEqual(answer, answers[0]);
      // A player of the finished game still gets back to its recap.
      assert.equal((await preview(host.code, player.token)).data.seated, true);
    },
  );

  await step('previews run out before joining does', async () => {
    const table = await make();
    let limitedAt = 0;
    // A burst can straddle two minute windows, so 61 requests always reach 429.
    for (let sent = 1; !limitedAt && sent <= 61; sent++) {
      const { status } = await preview('999999', '', 'preview-guesser');
      if (status === 429) limitedAt = sent;
      else assert.equal(status, 404);
    }
    assert.ok(limitedAt > 30, `previews limited after ${limitedAt}`);
    await join(table.code, 'Still welcome', 'preview-guesser');
  });

  await step('a new table opens on the script its maker chose', async () => {
    const { code } = await make('holyMoonStars');
    const { data } = await preview(code);
    assert.equal(data.scriptName, 'Divine Celestials');
    assert.equal(data.lobby, true);
    const unknown = await call('/api/session', {
      body: { action: 'create', name: 'Mara', script: 'toString' },
    });
    assert.equal(unknown.status, 400);
  });
});
