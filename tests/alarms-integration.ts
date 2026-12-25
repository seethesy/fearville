import test from 'node:test';
import { steps } from './cases.ts';
import type { Body, Reply } from './api.ts';
import assert from 'node:assert/strict';
import { hostFixtureFetch } from './host-fixture.ts';
import { waitFor } from './wait-for.ts';
import { assembleGame } from '../lib/game/parts.ts';
import { configureRite, tickRite, beginRiteNight } from '../lib/rite/engine.ts';
import type { Game } from '../lib/game/types.ts';
import type { BoardState } from '../lib/rite/types.ts';
import { d1 } from './local-d1.ts';
const base = process.env.CT_TEST_URL || 'http://127.0.0.1:3001';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
async function call<P extends string, B extends Body | undefined = undefined>(
  path: P,
  token = '',
  body?: B,
) {
  const response = await hostFixtureFetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = (await response.json()) as Reply<P, B>['data'];
  assert.equal(response.status, 200, JSON.stringify(data));
  return data;
}
function sql(statement: string) {
  return d1(statement)[0].results;
}
function raw(code: string): Game {
  const row = sql(
    `SELECT state,(SELECT json_group_array(json_array(part,state)) FROM session_parts WHERE code=s.code) AS parts FROM sessions s WHERE code='${code}'`,
  )[0];
  return assembleGame(row.state, JSON.parse(row.parts)).game;
}
function put(g: Game) {
  sql(
    `UPDATE sessions SET state='${JSON.stringify(g).replaceAll("'", "''")}',version=version+1 WHERE code='${g.code}'`,
  );
}

void test("A table's timers run with no client", async (t) => {
  const step = steps(t);

  const { host, g } = await step(
    'an idle phase ends on time and reading does not save',
    async () => {
      const host = await call('/api/session', '', {
        action: 'create',
        name: 'Alarm host',
      });
      for (let i = 0; i < 3; i++)
        await call('/api/session', '', {
          action: 'join',
          code: host.code,
          name: `Player ${i}`,
        });
      const g = raw(host.code);
      g.phase = 'discovery';
      g.deadline = Date.now() + 3000;
      g.timers.discussion = 60;
      put(g);
      const initial = await call('/api/game', host.token); // import fixture and schedule
      // Inspect D1 directly while waiting. No GET, POST or connected socket causes
      // the transition.
      await waitFor(() => raw(host.code).phase === 'discussion', {
        message: 'Idle phase alarm',
        interval: 500,
      });
      const advanced = await call('/api/game', host.token);
      const again = await call('/api/game', host.token);
      assert.ok(advanced.version > initial.version);
      assert.equal(again.version, advanced.version, 'GET must not save/tick');
      return { host, g };
    },
  );

  await step('an idle Night Rite turn passes on', async () => {
    g.phase = 'lobby';
    g.deadline = null;
    g.players.forEach((p) => (p.role = p.shown = 'watchman'));
    configureRite(g, {
      action: 'configureRite',
      config: {
        enabled: true,
        timed: true,
        patterns: ['board'],
        lockSeconds: 0,
      },
      redeal: true, // Shuffle
    });
    tickRite(g, Date.now());
    g.phase = 'night';
    g.night = 2;
    beginRiteNight(g, Date.now() + 1000);
    put(g);
    await call('/api/game', host.token);
    const handed = await waitFor(
      () => {
        const turn = (raw(host.code).rite!.squads[0].state as BoardState).turn;
        return turn!.log.some((entry) => entry.kind === 'timeout') && turn;
      },
      { message: 'Rite turn alarm', interval: 500 },
    );
    assert.ok(
      handed.log.some((entry) => entry.kind === 'timeout'),
      'turn advances with no clients',
    );
    assert.ok(handed.cursor > 0);
  });
});
