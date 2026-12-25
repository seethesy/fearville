import test from 'node:test';
import { steps } from './cases.ts';
import type { Body, Command, GameView, Reply } from './api.ts';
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
  const response = await hostFixtureFetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return {
    status: response.status,
    data: (await response.json()) as Reply<P, B>['data'],
  };
}

void test('A Sandbox table', async (t) => {
  const step = steps(t);

  const token = await step('nobody can join a Sandbox table', async () => {
    const created = await call('/api/session', '', {
      action: 'createSandbox',
      name: 'Sandbox QA',
    });
    assert.equal(created.status, 200, JSON.stringify(created.data));
    const { token, code } = created.data;
    const rejected = await call('/api/session', '', {
      action: 'join',
      code,
      name: 'Live player',
    });
    assert.equal(rejected.status, 400);
    return token;
  });
  async function act(action: Command, pov?: string) {
    const result = await call('/api/game', token, {
      ...action,
      ...(pov ? { pov } : {}),
      version: game.version,
    });
    assert.equal(result.status, 200, JSON.stringify(result.data));
    game = result.data.game;
    return result.data;
  }
  let game: GameView;

  const ids = await step(
    'dummy players start a game with no timers',
    async () => {
      game = (await call('/api/game', token)).data;

      // A new Sandbox seats 6; four dummies fill Standard's 10 seats.
      for (let i = 1; i <= 4; i++)
        await act({ action: 'addDummy', name: `Dummy ${i}` });
      const ids = game.players.map((player) => player.id);
      assert.ok(game.players.every((player) => player.dummy));
      await dealRoles(game, act);
      await act({ action: 'start', ...startPicks(game) });
      assert.equal(game.deadline, null);
      assert.equal(game.nightChoiceDeadline, null);
      return ids;
    },
  );

  await step(
    'the Storyteller sees the game as one of the players',
    async () => {
      const pov = await call(`/api/game?pov=${ids[0]}`, token);
      assert.equal(pov.status, 200, JSON.stringify(pov.data));
      assert.equal(pov.data.host, false);
      assert.equal(pov.data.sandboxHost, true);
      assert.equal(pov.data.me, ids[0]);
      assert.ok(pov.data.character);
    },
  );

  await step(
    'a finished game keeps its recap and returns to the lobby',
    async () => {
      await act({ action: 'end', winner: 'good' });
      assert.equal(game.phase, 'ended');
      assert.equal(game.recaps.at(-1)!.players.length, ids.length);
      assert.ok(
        game.controls.some((control) => control.action === 'returnLobby'),
      );
      await act({ action: 'returnLobby' }, ids[0]);
      assert.equal(game.phase, 'lobby');
      assert.deepEqual(
        game.players.map((player) => player.id),
        ids,
      );
      assert.ok(game.players.every((player) => !player.role));
      assert.equal(game.recaps.length, 1);
      assert.ok(game.recaps[0].decisions.length > 0);
    },
  );
});

void test('A finished table returns to its lobby', async (t) => {
  const step = steps(t);
  async function sharedAct(tokenForAction: string, action: Command) {
    const result = await call('/api/game', tokenForAction, {
      ...action,
      version: shared.version,
    });
    assert.equal(result.status, 200, JSON.stringify(result.data));
    shared = result.data.game;
  }
  let shared: GameView;

  const seats = await step('five players start and finish a game', async () => {
    const lobby = await call('/api/session', '', {
      action: 'create',
      name: 'Reusable Lobby QA',
    });
    assert.equal(lobby.status, 200, JSON.stringify(lobby.data));
    const seats = [];
    for (let i = 1; i <= 5; i++) {
      const joined = await call('/api/session', '', {
        action: 'join',
        code: lobby.data.code,
        name: `Lobby Player ${i}`,
      });
      assert.equal(joined.status, 200, JSON.stringify(joined.data));
      seats.push(joined.data);
    }
    await claimSeats(
      base,
      seats.map((s) => s.token),
    );
    shared = (await call('/api/game', lobby.data.token)).data;
    await dealRoles(shared, (command) => sharedAct(lobby.data.token, command));
    await sharedAct(lobby.data.token, {
      action: 'start',
      ...startPicks(shared),
    });
    await sharedAct(lobby.data.token, { action: 'end', winner: 'evil' });
    return seats;
  });

  await step(
    'a player returns everyone to the lobby in the same seats',
    async () => {
      const sharedIds = shared.players.map((player) => player.id);
      await sharedAct(seats[0].token, { action: 'returnLobby' });
      assert.equal(shared.phase, 'lobby');
      assert.deepEqual(
        shared.players.map((player) => player.id),
        sharedIds,
      );
    },
  );

  await step('a player who leaves the lobby is signed out', async () => {
    assert.equal((await call('/api/game', seats[1].token)).status, 200);
    const left = await call('/api/session', seats[1].token, {
      action: 'leaveLobby',
    });
    assert.equal(left.status, 200, JSON.stringify(left.data));
    assert.equal((await call('/api/game', seats[1].token)).status, 401);
  });
});
