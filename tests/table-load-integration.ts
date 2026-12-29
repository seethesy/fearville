import test from 'node:test';
import { steps } from './cases.ts';
import type { Body, Reply, SessionAnswer } from './api.ts';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { hostFixtureFetch } from './host-fixture.ts';
import { assembleGame } from '../lib/game/parts.ts';
import { configureRite, tickRite, beginRiteNight } from '../lib/rite/engine.ts';
import { snapshot, execute, setPhase } from '../lib/game/engine.ts';
import { boardMoves } from '../lib/rite/board.ts';
import { pour } from '../lib/rite/lab.ts';
import type { Game } from '../lib/game/types.ts';
import type { BoardState, GridState, LabState } from '../lib/rite/types.ts';
import { d1 } from './local-d1.ts';

const base = process.env.CT_TEST_URL || 'http://127.0.0.1:3001';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
const timings: number[] = [];
async function call<P extends string, B extends Body | undefined = undefined>(
  path: P,
  token = '',
  body?: B,
) {
  const label = (body?.action as string | undefined) ?? 'GET';
  const start = performance.now();
  const response = await hostFixtureFetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      // Fixture SQL subprocesses can outlive workerd's idle HTTP connection.
      // Use a fresh connection for each measured request, as separate phones do.
      Connection: 'close',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }).catch((cause) => {
    throw new Error(`${path} ${label} failed`, { cause });
  });
  const data = (await response.json()) as Reply<P, B>['data'];
  timings.push(performance.now() - start);
  assert.equal(
    response.status,
    200,
    `${path} ${label}: ${JSON.stringify(data)}`,
  );
  return data;
}
function sql(statement: string) {
  return d1(statement)[0].results;
}
// Tables are stored as a core row plus parts (lib/game/parts.ts). Writing a
// whole blob back (put) is the old layout, which the server reads and converts.
function raw(code: string): Game {
  const [row] = sql(
    `SELECT state, (SELECT json_group_array(json_array(part, state)) FROM session_parts WHERE code=s.code) AS parts FROM sessions s WHERE code='${code}'`,
  );
  return assembleGame(row.state, JSON.parse(row.parts)).game;
}
function put(game: Game) {
  const state = JSON.stringify(game);
  const statements = [
    `UPDATE sessions SET state='',version=version+1 WHERE code='${game.code}'`,
  ];
  for (let offset = 0; offset < state.length; offset += 40000)
    statements.push(
      `UPDATE sessions SET state=state||'${state.slice(offset, offset + 40000).replaceAll("'", "''")}' WHERE code='${game.code}'`,
    );
  sql(statements.join(';\n') + ';');
}

void test('Eighteen players act at once', async (t) => {
  const step = steps(t);
  const host = await call('/api/session', '', {
    action: 'create',
    name: 'Load test host',
  });
  const other = await call('/api/session', '', {
    action: 'create',
    name: 'Independent table',
  });
  // Eighteen seats need Horrors of Fearville Plus.
  await call('/api/game', host.token, {
    action: 'setScript',
    script: 'horrorsPlus',
    version: (await call('/api/game', host.token)).version,
  });
  const seats: SessionAnswer[] = [];
  for (let i = 0; i < 18; i++)
    seats.push(
      await call('/api/session', '', {
        action: 'join',
        code: host.code,
        name: `Player ${i + 1}`,
      }),
    );

  const { game, legacyBytes, compact, initial } = await step(
    'a table saved as one row is split and made smaller',
    async () => {
      const game = raw(host.code);
      game.players.forEach((p, i) => {
        p.seat = i + 1;
        p.role = p.shown = i === 17 ? 'monster' : 'watchman';
        p.notes = 'Historical reminder. '.repeat(5);
      });
      configureRite(game, {
        action: 'configureRite',
        config: { enabled: true },
        plans: ['board', 'lab', 'board', 'lab', 'board', 'lab'].map(
          (kind, i) => ({
            id: `vigil-${i}`,
            kind,
            members: game.players.slice(i * 3, i * 3 + 3).map((p) => p.id),
          }),
        ),
      });
      tickRite(game, Date.now());
      game.phase = 'night';
      game.night = 2;
      game.gameStartedAt = Date.now();
      beginRiteNight(game, Date.now());
      for (let i = 0; i < 40; i++)
        snapshot(game, `Legacy decision ${i}`, Date.now());
      const legacyBytes = JSON.stringify(game).length;
      put(game);
      console.log(`Migrating ${legacyBytes} bytes of legacy table state`);
      await call('/api/game', host.token, {
        action: 'chat',
        to: 'all',
        text: 'Migrate saved decisions',
        messageId: randomUUID(),
      });
      const compact = raw(host.code);
      assert.ok(compact.history.every((h) => h.before === ''));
      assert.equal(
        sql(
          `SELECT COUNT(*) AS n FROM session_snapshots WHERE code='${host.code}'`,
        )[0].n,
        41, // the 40 legacy decisions plus the earlier switch to Plus
      );
      assert.ok(JSON.stringify(compact).length < legacyBytes / 5);
      const initial = await call('/api/game', host.token);
      return { game, legacyBytes, compact, initial };
    },
  );
  const tokenFor = (id: string) =>
    seats[game.players.findIndex((p) => p.id === id)].token;

  await step(
    'three bursts of simultaneous actions keep every change',
    async () => {
      timings.length = 0;
      for (let round = 0; round < 3; round++) {
        console.log(`Concurrent burst ${round + 1}/3`);
        const current = await call('/api/rite', host.token);
        const actions: Promise<unknown>[] = seats.flatMap((seat, i) => [
          call('/api/game', seat.token, {
            action: 'chat',
            text: `burst-${round}-${i}`,
            messageId: randomUUID(),
            version: initial.version,
          }),
          call('/api/game', seat.token, {
            action: 'saveNotebook',
            started: game.gameStartedAt,
            notebook: { text: `notes-${round}-${i}`, roles: {}, players: {} },
            version: initial.version,
          }),
          call('/api/game', seat.token),
        ]);
        for (const squad of current.rite.squads) {
          const state = squad.state as BoardState | LabState,
            turn = state.turn;
          const move =
            state.type === 'board'
              ? {
                  action: 'riteBoardMove',
                  ...boardMoves(state.blocks, state.size)[0].move,
                }
              : (() => {
                  for (const from of state.vials)
                    for (const to of state.vials)
                      if (pour(state.vials, { from: from.id, to: to.id }))
                        return {
                          action: 'riteLabPour',
                          from: from.id,
                          to: to.id,
                        };
                  return { action: 'ritePass' };
                })();
          actions.push(
            call('/api/rite', tokenFor(turn!.order[turn!.cursor]), {
              ...move,
              turn: turn!.token,
              epoch: current.rite.epoch,
              night: game.night,
            }),
          );
        }
        actions.push(call('/api/game', other.token));
        await Promise.all(actions);
        const saved = raw(host.code);
        for (let i = 0; i < 18; i++) {
          assert.ok(
            saved.messages.some((m) => m.text === `burst-${round}-${i}`),
          );
          assert.equal(
            saved.notebooks![game.players[i].id].text,
            `notes-${round}-${i}`,
          );
        }
        assert.ok(
          saved.rite!.squads.every(
            (s) => (s.state as BoardState).turn!.log.length >= round + 1,
          ),
        );
      }
    },
  );

  await step('seventeen simultaneous votes are all counted', async () => {
    // Shared ballots still need an ordered commit. Every simultaneous vote must
    // survive while independent messages continue to arrive.
    const voting = raw(host.code);
    voting.phase = 'nomination';
    voting.day = 2;
    execute(
      voting,
      { id: voting.players[0].id, host: false },
      { action: 'nominate', target: voting.players[17].id },
      Date.now(),
    );
    setPhase(voting, 'voting', Date.now(), 300);
    put(voting);
    await Promise.all(
      seats.slice(0, 17).flatMap((seat, i) => [
        call('/api/game', seat.token, {
          action: 'vote',
          ballot: voting.active!.id,
          yes: true,
          version: initial.version,
        }),
        call('/api/game', seat.token, {
          action: 'chat',
          text: `voting-${i}`,
          messageId: randomUUID(),
          version: initial.version,
        }),
      ]),
    );
    // The vote waits, with every answer in, for the Storyteller to close it.
    const afterVote = raw(host.code);
    assert.equal(afterVote.phase, 'voting');
    assert.equal(Object.keys(afterVote.active!.votes).length, 17);
    assert.equal(
      afterVote.messages.filter((m) => m.text.startsWith('voting-')).length,
      17,
    );
  });

  await step(
    'an undo keeps names, messages and notes written since',
    async () => {
      // Restoring a separately stored snapshot preserves renamed membership and
      // independently saved notes/messages, including after an unrelated update.
      const hg = await call('/api/game', host.token);
      const undo = hg.controls.find((c) => c.action === 'undo');
      await call('/api/session', host.token, {
        action: 'rename',
        name: 'Renamed host',
      });
      await call('/api/game', host.token, {
        action: 'undo',
        ...Object.fromEntries(undo!.fields.map((f) => [f.key, f.value])),
        version: hg.version,
      });
      const restored = raw(host.code);
      assert.equal(restored.hostName, 'Renamed host');
      assert.equal(
        restored.messages.filter((m) => m.text.startsWith('burst-')).length,
        54,
      );
      assert.equal(restored.notebooks![game.players[0].id].text, 'notes-2-0');
    },
  );

  await step(
    'eighteen puzzle answers and a message are saved together',
    async () => {
      // Nineteen simultaneous accepted commands: all eighteen players submit their
      // own Rite solution while the Storyteller sends an announcement.
      const gridGame = raw(host.code);
      gridGame.phase = 'lobby';
      configureRite(gridGame, {
        action: 'configureRite',
        config: { enabled: true },
        plans: Array.from({ length: 6 }, (_, i) => ({
          id: `grid-${i}`,
          kind: 'grid',
          members: gridGame.players.slice(i * 3, i * 3 + 3).map((p) => p.id),
        })),
      });
      gridGame.phase = 'night';
      gridGame.night = 3;
      beginRiteNight(gridGame, Date.now());
      put(gridGame);
      await Promise.all([
        ...gridGame.players.map((player) => {
          const squad = gridGame.rite!.squads.find((s) =>
            s.members.includes(player.id),
          );
          return call('/api/rite', tokenFor(player.id), {
            action: 'riteGridSubmit',
            epoch: gridGame.rite!.epoch,
            night: gridGame.night,
            solution: (squad!.state as GridState).solution,
          });
        }),
        call('/api/game', host.token, {
          action: 'chat',
          to: 'all',
          text: 'nineteenth command',
          messageId: randomUUID(),
        }),
      ]);
      const submitted = raw(host.code);
      assert.ok(
        submitted.rite!.squads.every(
          (s) => Object.keys((s.state as GridState).submissions).length === 3,
        ),
      );
      assert.ok(
        submitted.messages.some((m) => m.text === 'nineteenth command'),
      );
    },
  );
  timings.sort((a, b) => a - b);
  console.log(
    `PASS: 18 players, 6 vigils, 3 simultaneous bursts, 17 simultaneous votes, independent table reads, snapshot migration and undo. ${timings.length} requests; p95 ${Math.round(timings[Math.floor(timings.length * 0.95)])} ms, max ${Math.round(timings.at(-1)!)} ms. Live record ${JSON.stringify(compact).length} bytes (was ${legacyBytes}).`,
  );
});
