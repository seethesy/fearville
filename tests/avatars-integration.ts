import test from 'node:test';
import { steps } from './cases.ts';
import type { Body, Command, GameView, Reply } from './api.ts';
import { hostFixtureFetch } from './host-fixture.ts';
import assert from 'node:assert/strict';
import {
  AVATARS,
  AVATAR_COLORS,
  presetAvatar,
  type AvatarId,
} from '../lib/game/avatars.ts';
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
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: r.status, data: (await r.json()) as Reply<P, B>['data'] };
}

void test('Avatars at a table', async (t) => {
  const step = steps(t);
  let game: GameView;

  const token = await step('a Sandbox table opens', async () => {
    const created = await call('/api/session', '', {
      action: 'createSandbox',
      name: 'Avatar uniqueness QA',
    });
    assert.equal(created.status, 200);
    const token = created.data.token;
    game = (await call('/api/game', token)).data;
    return token;
  });
  async function act(command: Command) {
    const r = await call('/api/game', token, {
      ...command,
      version: game.version,
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    game = r.data.game;
    return r;
  }

  await step('players who join get different avatars', async () => {
    await act({ action: 'addDummy', name: 'First' });
    await act({ action: 'addDummy', name: 'Second' });
    assert.equal(
      new Set(game.players.map((p) => p.avatar)).size,
      game.players.length,
    );
  });

  const free = await step(
    'two players who claim one avatar at once do not both get it',
    async () => {
      const ids = game.players.slice(0, 2).map((p) => p.id);
      // A preset is an avatar and color pair; find one nobody uses.
      const free = AVATARS.flatMap((a) =>
        AVATAR_COLORS.map((c) => presetAvatar(a.id, c.id)),
      ).find((preset) => game.players.every((p) => p.avatar !== preset));
      const race = await Promise.all(
        ids.map((pov) =>
          call('/api/game', token, {
            action: 'setAvatar',
            avatar: free,
            pov,
            version: game.version,
          }),
        ),
      );
      assert.equal(race.filter((r) => r.status === 200).length, 1);
      assert.ok(
        race
          .filter((r) => r.status !== 200)
          .every((r) => [400, 409].includes(r.status)),
      );
      game = (await call('/api/game', token)).data;
      assert.equal(game.players.filter((p) => p.avatar === free).length, 1);
      return free;
    },
  );

  const loser = await step('an avatar in use is refused', async () => {
    const loser = game.players.find((p) => p.avatar !== free);
    const duplicate = await call('/api/game', token, {
      action: 'setAvatar',
      avatar: free,
      pov: loser!.id,
      version: game.version,
    });
    assert.equal(duplicate.status, 400);
    assert.match(duplicate.data.error, /already taken/);
    return loser;
  });

  await step('a second colour of an avatar in use is allowed', async () => {
    // The same avatar on another color is allowed.
    const [freeAvatar] = free!.split(':') as [AvatarId];
    const otherColor = AVATAR_COLORS.map((c) =>
      presetAvatar(freeAvatar, c.id),
    ).find((preset) => game.players.every((p) => p.avatar !== preset));
    await act({ action: 'setAvatar', avatar: otherColor, pov: loser!.id });
    assert.equal(
      game.players.find((p) => p.id === loser!.id)!.avatar,
      otherColor,
    );
  });

  await step(
    'once the game starts a player still changes, and the Storyteller does not',
    async () => {
      await act({ action: 'overridePhase', phase: 'night' });
      const player = game.players.find((p) => p.id === loser!.id)!;
      const unused = AVATARS.flatMap((a) =>
        AVATAR_COLORS.map((c) => presetAvatar(a.id, c.id)),
      ).find((preset) => game.players.every((p) => p.avatar !== preset))!;
      await act({ action: 'setAvatar', avatar: unused, pov: player.id });
      assert.equal(
        game.players.find((p) => p.id === player.id)!.avatar,
        unused,
      );
      const taken = await call('/api/game', token, {
        action: 'setAvatar',
        avatar: game.players.find((p) => p.id !== player.id)!.avatar,
        pov: player.id,
        version: game.version,
      });
      assert.equal(taken.status, 400);
      assert.match(taken.data.error, /already taken/);
      const locked = await call('/api/game', token, {
        action: 'setAvatar',
        avatar: unused,
        version: game.version,
      });
      assert.equal(locked.status, 400);
      assert.match(locked.data.error, /only be changed in the lobby/);
    },
  );
});
