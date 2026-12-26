import test from 'node:test';
import { steps } from './cases.ts';
import type { Body, GameView, Reply, Json } from './api.ts';
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { cleanHex } from './clean-handles.ts';
import { claimSeats } from './claim-seats.ts';
import { dealRoles, startPicks } from './start-picks.ts';
import { d1 } from './local-d1.ts';
const base = process.env.CT_TEST_URL || 'http://localhost:3000';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
// The test's handle, and the ones it renames to, are built from this suffix.
const suffix = cleanHex(6, (hex) =>
  ['', 'a', 'b', 'x'].map((tail) => 'hu_' + hex + tail),
);
const prefix = 'hub-' + suffix;
const ids = Array.from({ length: 4 }, (_, i) => `${prefix}-${i}`);
const tokens = ids.map(() => randomBytes(32).toString('base64url'));
const rooms: string[] = [];
function sql(source: string) {
  d1(source);
}
async function call<P extends string, B extends Body | undefined = undefined>(
  path: P,
  account = '',
  body?: B,
  member = '',
) {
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
    data: (await response.json()) as Reply<P, B>['data'],
  };
}
async function ok<T>(promise: Promise<{ status: number; data: T }>) {
  const result = await promise;
  assert.equal(result.status, 200, JSON.stringify(result.data));
  return result.data;
}
sql(
  `INSERT INTO accounts(id,name,email,created) VALUES ${ids.map((id, i) => `('${id}','Hub ${i}','${id}@example.invalid',0)`).join(',')}; INSERT INTO account_sessions(hash,account,expires) VALUES ${ids.map((id, i) => `('${createHash('sha256').update(tokens[i]).digest('hex')}','${id}',${Date.now() + 3600000})`).join(',')};`,
);

void test('Accounts, tables and recaps', async (t) => {
  const step = steps(t);
  try {
    await step('a guest cannot host', async () => {
      for (const action of ['create', 'createSandbox'])
        assert.equal(
          (await call('/api/session', '', { action, name: 'Guest' })).status,
          401,
        );
    });

    await step('handles are unique and changed once a month', async () => {
      const handle = 'hu_' + prefix.slice(4);
      await ok(
        call('/api/accounts', tokens[0], {
          action: 'handle',
          handle: handle.toUpperCase(),
        }),
      );
      assert.equal(
        (await ok(call('/api/accounts', tokens[0]))).account.handle,
        handle,
      );
      assert.equal(
        (
          await call('/api/accounts', tokens[1], {
            action: 'handle',
            handle: handle.toUpperCase(),
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await call('/api/accounts', tokens[0], {
            action: 'handle',
            handle: handle + 'x',
          })
        ).status,
        400,
      );
      await ok(call('/api/accounts', tokens[0], { action: 'handle', handle })); // No-op preserves cooldown.
      sql(
        `UPDATE accounts SET handle_changed_at=${Date.now() - 31 * 86400000} WHERE id='${ids[0]}';`,
      );
      const renames = await Promise.all(
        ['a', 'b'].map((suffix) =>
          call('/api/accounts', tokens[0], {
            action: 'handle',
            handle: handle + suffix,
          }),
        ),
      );
      assert.deepEqual(
        renames.map((r) => r.status).sort((a, b) => a - b),
        [200, 400],
      );
      for (const token of tokens.slice(1, 3))
        await ok(
          call('/api/accounts', token, {
            action: 'profile',
            lobbyName: 'Same name',
            avatar: 'ghost',
            deathEffect: 'embers',
          }),
        );
      assert.equal(
        (
          await call('/api/accounts', tokens[1], {
            action: 'profile',
            lobbyName: 'Name',
            avatar: 'invalid',
            deathEffect: 'embers',
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await call('/api/accounts', tokens[1], {
            action: 'preferences',
            settings: { music: 101 },
          })
        ).status,
        400,
      );
    });
    let game: GameView;

    const { host, a, b } = await step(
      'joining a table twice keeps one seat',
      async () => {
        const host = await ok(
          call('/api/session', tokens[0], { action: 'create' }),
        );
        rooms.push(host.code);
        assert.match(host.code, /^[0-9]{6}$/);
        const a = await ok(
          call('/api/session', tokens[1], { action: 'join', code: host.code }),
        );
        const b = await ok(
          call('/api/session', tokens[2], { action: 'join', code: host.code }),
        );
        game = await ok(call('/api/game', '', undefined, host.token));
        assert.deepEqual(
          game.players.map((p) => p.name),
          ['Same name', 'Same name'],
        );
        // The retired 'ghost' preset saves as its mapped avatar and color
        //; the second player keeps the avatar on a free color.
        assert.equal(game.players[0].avatar, 'scarf:sea');
        assert.notEqual(game.players[1].avatar, 'scarf:sea');
        assert.match(game.players[1].avatar!, /^scarf:/);
        assert.equal(
          (await ok(call('/api/accounts', tokens[2]))).profile.avatar,
          'scarf:sea',
        );
        const resumed = await ok(
          call('/api/session', tokens[1], { action: 'join', code: host.code }),
        );
        assert.equal(resumed.resumed, true);
        assert.equal(
          (await ok(call('/api/game', '', undefined, resumed.token))).me,
          game.players[0].id,
        );
        return { host, a, b };
      },
    );

    await step("a friend's presence follows their setting", async () => {
      sql(
        `INSERT INTO friendships(requester,addressee,status,created,updated) VALUES ('${ids[1]}','${ids[2]}','accepted',0,0);`,
      );
      await ok(call('/api/accounts/presence', tokens[1], { online: true }));
      assert.equal(
        (await ok(call('/api/social', tokens[2]))).friends[0].online,
        true,
      );
      await ok(
        call('/api/accounts', tokens[1], {
          action: 'preferences',
          settings: {
            music: 25,
            sfx: 35,
            showOnline: false,
            reducedMotion: true,
          },
        }),
      );
      assert.equal(
        (await ok(call('/api/social', tokens[2]))).friends[0].online,
        false,
      );
      assert.equal(
        (await ok(call('/api/accounts', tokens[1]))).profile.settings.music,
        25,
      );
      // The setting saved by itself does the same, and another leaves it.
      const online = async (settings: Record<string, boolean>) => {
        await ok(
          call('/api/accounts', tokens[1], { action: 'settings', settings }),
        );
        await ok(call('/api/accounts/presence', tokens[1], { online: true }));
        return (await ok(call('/api/social', tokens[2]))).friends[0].online;
      };
      assert.equal(await online({ showOnline: true }), true);
      assert.equal(await online({ largerText: true }), true);
      assert.equal(await online({ showOnline: false }), false);
      assert.equal(await online({ largerText: false }), false);
    });
    async function act(body?: Body, member = host.token) {
      game = await ok(call('/api/game', '', undefined, member));
      game = (
        await ok(
          call('/api/game', '', { ...body, version: game.version }, member),
        )
      ).game;
    }

    const recap = await step(
      "a finished game's recap keeps private notes private",
      async () => {
        const members = [a, b];
        for (let i = 0; i < 3; i++)
          members.push(
            await ok(
              call('/api/session', '', {
                action: 'join',
                name: 'Guest ' + i,
                code: host.code,
              }),
            ),
          );
        await claimSeats(
          base,
          members.map((p) => p.token),
        );
        await dealRoles(
          await ok(call('/api/game', '', undefined, host.token)),
          act,
        );
        await act({ action: 'start', ...startPicks(game) });
        await act(
          {
            action: 'saveNotebook',
            started: game.gameStartedAt,
            notebook: { text: 'A lasting clue', roles: {}, players: {} },
          },
          a.token,
        );
        await act({ action: 'end', winner: 'good' });
        const recap = game.recaps.at(-1)!.id,
          target = game.players[0].id;
        await act({ action: 'mvpVote', recap, player: target }, b.token);
        const saved = await ok(
          call('/api/social/recap?id=' + encodeURIComponent(recap), tokens[1]),
        );
        assert.equal(
          saved.recaps[0].players.find((p: Json) => p.id === target).notebook
            .text,
          'A lasting clue',
        );
        assert.equal(saved.recaps[0].mvpCounts[target], 1);
        assert.ok(!('progression' in saved.recaps[0]));
        assert.ok(!('votes' in saved.recaps[0]));
        assert.equal(
          (
            await call(
              '/api/social/recap?id=' + encodeURIComponent(recap),
              tokens[3],
            )
          ).status,
          404,
        );
        assert.equal(
          (await call('/api/social/recap?id=' + encodeURIComponent(recap)))
            .status,
          401,
        );
        return recap;
      },
    );

    await step(
      'a closed lobby is told apart from a seat given up',
      async () => {
        await act({ action: 'returnLobby', recap });
        await ok(call('/api/session', '', { action: 'leaveLobby' }, a.token));
        assert.equal(
          (await call('/api/game', '', undefined, a.token)).status,
          401,
        );
        await ok(
          call('/api/session', '', { action: 'deleteLobby' }, host.token),
        );
        // A still-seated player learns the lobby closed; a player who
        // left earlier just has an invalid credential.
        const closed = await call('/api/game', '', undefined, b.token);
        assert.equal(closed.status, 401);
        assert.equal(closed.data.reason, 'lobbyClosed');
        assert.equal(
          (await call('/api/game', '', undefined, a.token)).data.reason,
          undefined,
        );
        assert.equal(
          (
            await ok(
              call(
                '/api/social/recap?id=' + encodeURIComponent(recap),
                tokens[1],
              ),
            )
          ).recaps[0].id,
          recap,
        );
      },
    );
  } finally {
    sql(
      rooms
        .map(
          (code) =>
            `DELETE FROM games WHERE code='${code}'; DELETE FROM sessions WHERE code='${code}';`,
        )
        .join('\n') +
        ids.map((id) => `DELETE FROM accounts WHERE id='${id}';`).join('\n'),
    );
  }
});
