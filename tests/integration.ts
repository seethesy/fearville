import test from 'node:test';
import { steps } from './cases.ts';
import type { Body, Command, GameView, Json, Reply } from './api.ts';
import { hostFixtureFetch } from './host-fixture.ts';
import { nightChoiceWindowClosed } from './wait-for.ts';
import { claimSeats } from './claim-seats.ts';
import assert from 'node:assert/strict';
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
  const data = (await r.json()) as Reply<P, B>['data'];
  return { status: r.status, data };
}

void test('A table over HTTP, from joining to a restored session', async (t) => {
  const step = steps(t);
  let state: GameView;

  const { host, code, tokens } = await step(
    'seven players join at once and each has a seat',
    async () => {
      const create = await call('/api/session', '', {
        action: 'create',
        name: 'Integration Host',
      });
      assert.equal(create.status, 200, JSON.stringify(create.data));
      const host = create.data.token,
        code = create.data.code;
      const joined = await Promise.all(
        Array.from({ length: 7 }, (_, i) =>
          call('/api/session', '', {
            action: 'join',
            code,
            name: 'Test ' + (i + 1),
          }),
        ),
      );
      assert.ok(
        joined.every((r) => r.status === 200),
        JSON.stringify(joined.map((r) => r.data.error)),
      );
      const tokens = joined.map((r) => r.data.token);
      await claimSeats(base, tokens);
      state = (await call('/api/game', host)).data;
      assert.equal(state.players.length, 7);
      assert.equal(new Set(state.players.map((p) => p.seat)).size, 7);
      return { host, code, tokens };
    },
  );

  await step('a request body that is not JSON is refused', async () => {
    // A malformed body gets a fixed 400, not the JSON parser's text.
    // Plain fetch: hostFixtureFetch parses the body itself.
    const malformed = await fetch(base + '/api/game', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + host,
      },
      body: '{"action":',
    });
    assert.equal(malformed.status, 400);
    const { requestId, ...malformedBody } = await malformed.json<Json>();
    assert.match(requestId, /^[0-9a-f-]{36}$/);
    assert.deepEqual(malformedBody, {
      error: 'The request body is not valid JSON.',
    });
  });
  async function action(payload: Command) {
    state = (await call('/api/game', host)).data;
    const r = await call('/api/game', host, {
      ...payload,
      version: state.version,
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    state = r.data.game;
    return r.data;
  }

  await step(
    'the Storyteller assigns roles, sets the timers and starts',
    async () => {
      const roleIDs = [
        'mortician',
        'hoflibrarian',
        'teacher',
        'judge',
        'watchman',
        'basilisk',
        'monster',
      ];
      for (let i = 0; i < 7; i++) {
        const p = state.players[i];
        await action({
          action: 'edit',
          player: p.id,
          name: p.name,
          seat: p.seat,
          role: roleIDs[i],
          alive: true,
          ghost: true,
        });
      }
      await action({
        action: 'configure',
        nightChoice: 5,
        discovery: 5,
        discussion: 5,
        nomination: 60,
        defense: 5,
        voting: 5,
        bluff1: 'doctor',
        bluff2: 'detective',
        bluff3: 'vigilante',
        redHerring: state.players[0].id,
      });
      // The Storyteller places the 7-player table's one curse.
      await action({ action: 'start', curse_sinful: state.players[3].id });
    },
  );

  const playerStates = await step(
    "each player sees their own role and no one else's",
    async () => {
      const playerStates = await Promise.all(
        tokens.map((t) => call('/api/game', t)),
      );
      assert.ok(playerStates.every((r) => r.data.character));
      for (const r of playerStates) {
        assert.ok(r.data.players.every((p) => !Object.hasOwn(p, 'role')));
        assert.equal(r.data.tasks.length, 0);
        // Their role, and for the Haunt and the Horror who they are with.
        assert.equal(r.data.messages.length, r.data.nightIntroduction ? 2 : 1);
      }
      state = (await call('/api/game', host)).data;
      return playerStates;
    },
  );

  await step('a player cannot end the game', async () => {
    const intrude = await call('/api/game', tokens[0], {
      action: 'end',
      winner: 'evil',
      version: state.version,
    });
    assert.equal(intrude.status, 400);
  });

  await step(
    'only the sender and the receiver see a private message',
    async () => {
      await action({
        action: 'chat',
        to: state.players[0].id,
        text: 'Private integration clue',
      });
      const visible = await Promise.all(
        tokens.map((t) => call('/api/game', t)),
      );
      assert.equal(
        visible.filter((r) =>
          r.data.messages.some((m) => m.text === 'Private integration clue'),
        ).length,
        1,
      );
    },
  );

  await step('previewing a night task changes nothing', async () => {
    // Storyteller night actions wait for the players' night-choice window.
    const before = await nightChoiceWindowClosed(
      async () => (await call('/api/game', host)).data,
      state.version,
    );
    const preview = await call('/api/game', host, {
      action: 'night',
      task: before.tasks.find((t) => !t.done)!.key,
      // The Basilisk's, who sent no choice.
      target: before.players[0].id,
      preview: true,
      version: before.version,
    });
    assert.equal(preview.status, 200, JSON.stringify(preview.data));
    const after = (await call('/api/game', host)).data;
    assert.equal(before.version, after.version);
    assert.equal(before.messages.length, after.messages.length);
  });

  await step('the day reaches nominations', async () => {
    await action({
      action: 'dawn',
      override: true,
      reason: 'Integration flow verification',
    });
    // The timers run out on the server; the Storyteller moves the day on.
    for (const phase of ['discussion', 'nomination']) {
      await action({ action: 'advance' });
      state = (await call('/api/game', host)).data;
      assert.equal(state.phase, phase);
    }
    assert.equal(state.phase, 'nomination');
  });

  const b = await step('a nomination opens a defense', async () => {
    const b = playerStates[1].data.me;
    const nomination = await call('/api/game', tokens[0], {
      action: 'nominate',
      target: b,
      version: state.version,
    });
    assert.equal(nomination.status, 200);
    assert.equal(nomination.data.game.phase, 'defense');
    return b;
  });

  await step('votes cast at the same time are all counted', async () => {
    await action({ action: 'advance' });
    const voteResults = await Promise.all(
      tokens
        .filter((_, i) => i !== 1)
        .map((t, i) => call('/api/game', t, { action: 'vote', yes: i < 4 })),
    );
    assert.ok(voteResults.every((r) => r.status === 200));
    await action({ action: 'advance' });
    state = (await call('/api/game', host)).data;
    assert.equal(state.ballots[0].count, 4);
    assert.equal(state.leader.target, b);
  });

  await step(
    'an unknown credential is refused and a known one is restored',
    async () => {
      const expired = await call('/api/game', 'invalid');
      assert.equal(expired.status, 401);
      const restored = await call('/api/session', host);
      assert.equal(restored.status, 200);
      assert.equal(restored.data.code, code);
    },
  );
});
