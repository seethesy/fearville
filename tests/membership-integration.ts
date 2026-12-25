import test from 'node:test';
import { steps } from './cases.ts';
import type { Body, GameView, Reply } from './api.ts';
import { hostFixtureFetch } from './host-fixture.ts';
import { claimSeats } from './claim-seats.ts';
import assert from 'node:assert/strict';
import { dealRoles, startPicks } from './start-picks.ts';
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
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: r.status, data: (await r.json()) as Reply<P, B>['data'] };
}
function ok<T>(r: { status: number; data: T }) {
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
}

void test('Members of a table', async (t) => {
  const step = steps(t);

  const { host, players } = await step('five players join', async () => {
    const host = ok(
      await call('/api/session', '', {
        action: 'create',
        name: 'Membership Host',
      }),
    );
    const players = [];
    for (let i = 0; i < 5; i++)
      players.push(
        ok(
          await call('/api/session', '', {
            action: 'join',
            code: host.code,
            name: 'Member ' + i,
          }),
        ),
      );
    await claimSeats(
      base,
      players.map((p) => p.token),
    );
    return { host, players };
  });
  let g: GameView;

  await step(
    'a player cannot remove a player or delete the lobby',
    async () => {
      g = ok(await call('/api/game', host.token));
      assert.equal(
        (
          await call('/api/session', players[0].token, {
            action: 'remove',
            player: g.players[1].id,
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await call('/api/session', players[0].token, {
            action: 'deleteLobby',
          })
        ).status,
        400,
      );
    },
  );

  await step('a player renames themself', async () => {
    ok(
      await call('/api/session', players[0].token, {
        action: 'rename',
        name: 'New name',
      }),
    );
  });

  await step(
    'a direct message sent twice arrives once and only for its receiver',
    async () => {
      const chat = {
        action: 'chat',
        to: g.players[0].id,
        text: 'Private direct message',
        messageId: crypto.randomUUID(),
      };
      ok(await call('/api/game', host.token, chat));
      ok(await call('/api/game', host.token, chat));
      assert.equal(
        ok(await call('/api/game', players[0].token)).messages.filter(
          (m) => m.id === chat.messageId,
        ).length,
        1,
      );
      assert.equal(
        ok(await call('/api/game', players[1].token)).messages.length,
        0,
      );
    },
  );

  await step(
    'a removed player is signed out and the seats close up',
    async () => {
      ok(
        await call('/api/session', host.token, {
          action: 'remove',
          player: g.players[4].id,
        }),
      );
      assert.equal((await call('/api/game', players[4].token)).status, 401);
      assert.equal((await call('/api/session', players[4].token)).status, 401);
      g = ok(await call('/api/game', host.token));
      assert.equal(g.players.length, 4);
      assert.deepEqual(
        g.players.map((p) => p.seat),
        [1, 2, 3, 4],
      );
    },
  );

  await step(
    'a new player takes the free seat and the game starts',
    async () => {
      players[4] = ok(
        await call('/api/session', '', {
          action: 'join',
          code: host.code,
          name: 'Replacement',
        }),
      );
      ok(
        await call('/api/game', players[4].token, {
          action: 'claimSeat',
          seat: 5,
        }),
      );
      g = ok(await call('/api/game', host.token));
      await dealRoles(g, async (command) => {
        g = ok(
          await call('/api/game', host.token, {
            ...command,
            version: g.version,
          }),
        ).game;
      });
      g = ok(
        await call('/api/game', host.token, {
          action: 'start',
          ...startPicks(g),
          version: g.version,
        }),
      ).game;
    },
  );

  await step(
    'a player removed during the game is signed out and one who leaves is not',
    async () => {
      ok(
        await call('/api/session', host.token, {
          action: 'remove',
          player: g.players[3].id,
        }),
      );
      assert.equal((await call('/api/game', players[3].token)).status, 401);
      ok(await call('/api/session', players[2].token, { action: 'leave' }));
      assert.equal((await call('/api/game', players[2].token)).status, 200);
      ok(await call('/api/session', players[2].token));
    },
  );

  await step(
    'a departed player keeps their seat and the lobby cannot be deleted',
    async () => {
      g = ok(await call('/api/game', host.token));
      assert.equal(g.players.length, 5);
      assert.equal(g.players.filter((p) => p.departed).length, 1);
      assert.equal(
        (
          await call('/api/game', host.token, {
            action: 'undo',
            version: g.version,
          })
        ).status,
        400,
      );
      assert.equal(
        (await call('/api/session', host.token, { action: 'deleteLobby' }))
          .status,
        400,
      );
    },
  );
});

void test('Deleting a lobby signs out everyone in it', async () => {
  const lobby = ok(
    await call('/api/session', '', { action: 'create', name: 'Delete QA' }),
  );
  const guest = ok(
    await call('/api/session', '', {
      action: 'join',
      code: lobby.code,
      name: 'Delete guest',
    }),
  );
  ok(await call('/api/session', lobby.token, { action: 'deleteLobby' }));
  assert.equal((await call('/api/game', lobby.token)).status, 401);
  assert.equal((await call('/api/game', guest.token)).status, 401);
});
