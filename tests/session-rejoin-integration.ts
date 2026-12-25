import test from 'node:test';
import { steps } from './cases.ts';
import type { Body, Command, Reply, SessionAnswer } from './api.ts';
import { hostFixtureFetch } from './host-fixture.ts';
import { claimSeats } from './claim-seats.ts';
import assert from 'node:assert/strict';
import { startPicks } from './start-picks.ts';
import { dealCommands } from '../lib/staging/role-set.ts';
const base = process.env.CT_TEST_URL || 'http://localhost:3000';
async function call<P extends string, B extends Body | undefined = undefined>(
  path: P,
  token = '',
  body?: B,
) {
  const r = await hostFixtureFetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Cookie: 'ct_session=' + token } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return {
    status: r.status,
    data: (await r.json()) as Reply<P, B>['data'],
    cookie: r.headers.get('set-cookie'),
  };
}
function ok<T>(r: { status: number; data: T }) {
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
}

void test('Returning to a table', async (t) => {
  const step = steps(t);

  const { host, players, initial } = await step(
    'the Storyteller gets a lasting cookie and five players join',
    async () => {
      const created = await call('/api/session', '', {
        action: 'create',
        name: 'Returning Host',
      });
      const host = ok(created);
      assert.match(created.cookie!, /HttpOnly/);
      assert.match(created.cookie!, /Max-Age=2592000/);
      const players: SessionAnswer[] = [];
      for (let i = 0; i < 5; i++)
        players.push(
          ok(
            await call('/api/session', '', {
              action: 'join',
              name: 'Returning ' + i,
              code: host.code,
            }),
          ),
        );
      await claimSeats(
        base,
        players.map((p) => p.token),
      );
      const initial = ok(await call('/api/game', host.token));
      return { host, players, initial };
    },
  );

  await step('a returning credential changes nothing', async () => {
    for (const token of [host.token, players[0].token]) {
      const before = ok(await call('/api/game', token));
      const resumed = ok(
        await call('/api/session', token, {
          action: 'join',
          code: host.code,
          name: 'Do not create another seat',
        }),
      );
      assert.equal(resumed.resumed, true);
      assert.equal(resumed.token, token);
      const after = ok(await call('/api/game', token));
      assert.equal(after.me, before.me);
      assert.equal(after.host, before.host);
      assert.equal(after.players.length, 5);
      assert.equal(
        resumed.token,
        token,
        'resume retains the credential used for socket reconnect',
      );
      assert.equal(after.version, before.version);
      const info = ok(await call('/api/session', token));
      assert.equal(info.host, before.host);
      assert.equal(info.phase, 'lobby');
      assert.equal(info.name, before.host ? 'Returning Host' : 'Returning 0');
    }
  });

  await step("a name does not claim another player's seat", async () => {
    // An unauthenticated device cannot claim an existing identity merely by name.
    // Name collisions are allowed; only credentials recover the saved seat.
    const duplicate = ok(
      await call('/api/session', '', {
        action: 'join',
        code: host.code,
        name: 'Returning 0',
      }),
    );
    assert.notEqual(
      ok(await call('/api/game', duplicate.token)).me,
      initial.players[0].id,
    );
    ok(await call('/api/session', duplicate.token, { action: 'leaveLobby' }));
    initial.version = ok(await call('/api/game', host.token)).version;
  });

  const { placements, preview } = await step(
    'only the Storyteller places roles and a preview places none',
    async () => {
      // The Storyteller saves a role set, then places each role on a seat.
      const [saveSet, ...placements] = dealCommands(initial);
      initial.version = ok(
        await call('/api/game', host.token, {
          ...saveSet,
          version: initial.version,
        }),
      ).game.version;
      assert.equal(
        (
          await call('/api/game', players[0].token, {
            ...placements[0],
            version: initial.version,
          })
        ).status,
        400,
      );
      const preview = ok(
        await call('/api/game', host.token, {
          ...placements[0],
          preview: true,
          version: initial.version,
        }),
      );
      assert.deepEqual(
        ok(await call('/api/game', host.token)).players,
        initial.players,
      );
      return { placements, preview };
    },
  );
  let assigned: Reply<'/api/game', Command>['data'];

  await step('the Storyteller places every role', async () => {
    let version = preview.version;
    for (const [i, placement] of placements.entries()) {
      assigned = ok(
        await call('/api/game', host.token, { ...placement, version }),
      );
      if (i === 0) assert.equal(assigned.summary, preview.summary);
      version = assigned.game.version;
    }
    // Only the Detective's Sinful Villager can be left to choose.
    assert.ok(assigned.game.issues.every((i) => /Sinful Villager/.test(i)));
  });

  await step(
    'a placed role can still be edited and the game starts',
    async () => {
      // Manual controls remain available after placing the roles.
      const edit = assigned.game.controls.find((c) => c.action === 'edit');
      const values = Object.fromEntries(
        edit!.fields.map((f) => [f.key, f.value ?? '']),
      );
      const edited = ok(
        await call('/api/game', host.token, {
          ...values,
          action: 'edit',
          version: assigned.game.version,
        }),
      );
      const started = ok(
        await call('/api/game', host.token, {
          action: 'start',
          ...startPicks(edited.game),
          version: edited.game.version,
        }),
      );
      assert.equal(started.game.phase, 'night');
    },
  );

  await step(
    'a returning credential keeps its seat during the game',
    async () => {
      for (const token of [host.token, players[0].token]) {
        const before = ok(await call('/api/game', token));
        ok(
          await call('/api/session', token, {
            action: 'join',
            code: host.code,
          }),
        );
        const restored = await call('/api/session', token);
        ok(restored);
        assert.equal(restored.data.host, before.host);
        const after = ok(await call('/api/game', token));
        assert.equal(after.me, before.me);
        assert.equal(after.host, before.host);
        assert.deepEqual(after.character, before.character);
        assert.equal(after.players.length, 5);
      }
    },
  );

  await step(
    'a running game takes no new player and an unknown credential is refused',
    async () => {
      assert.equal(
        (
          await call('/api/session', '', {
            action: 'join',
            name: 'Returning 0',
            code: host.code,
          })
        ).status,
        400,
      );
      assert.equal((await call('/api/session', 'invalid-key')).status, 401);
    },
  );
});
