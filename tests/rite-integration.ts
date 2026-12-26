import test from 'node:test';
import { steps } from './cases.ts';
import type { Body, Command, GameView, Reply, SessionAnswer } from './api.ts';
import assert from 'node:assert/strict';
import { hostFixtureFetch } from './host-fixture.ts';
import { claimSeats } from './claim-seats.ts';
import { assembleGame } from '../lib/game/parts.ts';
import { beginNight } from '../lib/game/engine.ts';
import { generateBoard, boardMoves } from '../lib/rite/board.ts';
import { generateLab, solveLab } from '../lib/rite/lab.ts';
import type {
  BoardState,
  GridState,
  LabState,
  RitualState,
} from '../lib/rite/types.ts';
import { d1 } from './local-d1.ts';
import { resetSwitch, setSwitch } from './local-switches.ts';
const base = process.env.CT_TEST_URL || 'http://localhost:3001';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
async function call<P extends string, B extends Body | undefined = undefined>(
  path: P,
  token = '',
  body?: B,
  expected = 200,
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
  assert.equal(response.status, expected, JSON.stringify(data));
  if (expected === 200 && path === '/api/rite') {
    assert.match(response.headers.get('cache-control')!, /no-store/);
    assert.ok(response.headers.get('cache-control')!.includes('private'));
  }
  return data;
}
function sql(query: string) {
  return d1(query)[0].results;
}

void test('The Night Rite at a twelve-player table', async (t) => {
  const step = steps(t);
  // One vigil has the Ritual of Divination, which starts off.
  await setSwitch(base, 'rite.ritual', 'on');
  t.after(() => resetSwitch(base, 'rite.ritual'));
  const host = await call('/api/session', '', {
      action: 'create',
      name: 'Rite HTTP QA',
    }),
    seats: SessionAnswer[] = [];
  // Twelve seats need Horrors of Fearville Plus.
  await call('/api/game', host.token, {
    action: 'setScript',
    script: 'horrorsPlus',
    version: (await call('/api/game', host.token)).version,
  });
  for (let i = 0; i < 12; i++)
    seats.push(
      await call('/api/session', '', {
        action: 'join',
        name: `Rite ${i + 1}`,
        code: host.code,
      }),
    );
  await claimSeats(
    base,
    seats.map((s) => s.token),
  );
  let hg: GameView = await call('/api/game', host.token);
  const kinds = ['grid', 'ritual', 'board', 'lab'],
    plans = kinds.map((kind, i) => ({
      id: `vigil-${kind}`,
      kind,
      members: hg.players.slice(i * 3, i * 3 + 3).map((p) => p.id),
    }));
  let hr = await call('/api/rite', host.token);
  hr = await call('/api/rite', host.token, {
    action: 'configureRite',
    version: hr.version,
    config: { enabled: true, ritualFirstNight: 2 },
    plans,
  });
  assert.equal(hr.rite.plans.length, 4);
  // Off again: this Night Rite has the Ritual and plays it to the end.
  await resetSwitch(base, 'rite.ritual');

  await step('a player cannot force the Night Rite', async () => {
    await call('/api/rite', seats[0].token, { action: 'riteForce' }, 400);
  });
  // Read the assembled table (core row plus parts); persist() writes it back as
  // an old-layout blob, which the server reads and converts.
  const stored = sql(
    `SELECT state, (SELECT json_group_array(json_array(part, state)) FROM session_parts WHERE code=s.code) AS parts FROM sessions s WHERE code='${host.code}'`,
  )[0];
  const raw = assembleGame(stored.state, JSON.parse(stored.parts)).game;
  raw.players.forEach((p, i) => {
    p.role = p.shown =
      i === 0 ? 'basilisk' : i === 11 ? 'monster' : 'vigilante';
    p.used = true;
    p.alive = i !== 7;
  });
  raw.rite!.prepared = Object.fromEntries(
    plans
      .filter((p) => ['board', 'lab'].includes(p.kind))
      .map((p) => [
        `${p.id}:${p.kind}:3`,
        p.kind === 'board'
          ? generateBoard('http-board', 3)
          : generateLab('http-lab', 3),
      ]),
  );
  beginNight(raw, Date.now());
  beginNight(raw, Date.now());
  function persist() {
    sql(
      `UPDATE sessions SET state='${JSON.stringify(raw).replaceAll("'", "''")}',version=version+1 WHERE code='${host.code}'`,
    );
  }
  persist();
  const tokenFor = (id: string) =>
    seats[hg.players.findIndex((p) => p.id === id)].token;
  let own: Reply<'/api/rite', Command>['data'];

  const grid = await step(
    'a player sees their own puzzle and no solution',
    async () => {
      hr = await call('/api/rite', host.token);
      const grid = hr.rite.squads.find((s) => s.kind === 'grid');
      own = await call('/api/rite', seats[0].token);
      assert.equal(own.rite.puzzle!.phase, 'turn');
      assert.equal(own.rite.puzzle!.clues!.filter((c) => c.hidden).length, 2);
      assert.ok(own.rite.puzzle!.clues!.some((c) => c.forged));
      assert.ok(!JSON.stringify(own.rite).includes('solution'));
      await call('/api/rite', seats[0].token, {
        action: 'riteGridSubmit',
        epoch: own.rite.epoch,
        night: 2,
        solution: (grid!.state as GridState).solution,
      });
      return grid;
    },
  );

  await step('dawn waits for the Night Rite', async () => {
    hr = await call('/api/rite', host.token);
    await call(
      '/api/game',
      host.token,
      { action: 'dawn', version: hr.version },
      400,
    );
    raw.nightChoiceDeadline = Date.now() - 1;
    persist();
  });

  await step("no player gets another vigil's private fields", async () => {
    const privateKeys = [
      'order',
      'cursor',
      'snapshots',
      'ballots',
      'history',
      'distance',
      'par',
      'target',
      'decoys',
      'seed',
      'preparing',
      'solution',
      'submissions',
    ];
    for (const seat of seats) {
      const v = await call('/api/rite', seat.token);
      const keys = JSON.stringify(v.rite);
      for (const key of privateKeys)
        assert.ok(!keys.includes(`"${key}":`), key);
      assert.equal(v.rite.squad.members.length, 3);
    }
  });

  await step('players of one vigil answer at the same time', async () => {
    // Cross-platform player writes deliberately ignore the global optimistic version:
    // independent submissions must survive simultaneous polling/other-player writes.
    own = await call('/api/rite', seats[0].token);
    await Promise.all(
      grid!.members.slice(0, 2).map((id) =>
        call('/api/rite', tokenFor(id), {
          action: 'riteGridSubmit',
          version: 0,
          epoch: own.rite.epoch,
          night: 2,
          solution: (grid!.state as GridState).solution,
        }),
      ),
    );
  });
  let mover: string;

  const lab = await step(
    'a board move passes the turn and cannot be repeated',
    async () => {
      const board = raw.rite!.squads.find((s) => s.kind === 'board'),
        lab = raw.rite!.squads.find((s) => s.kind === 'lab');
      mover = (board!.state as BoardState).turn!.order[0];
      const bv = await call('/api/rite', tokenFor(mover));
      const { blocks, size } = bv.rite.puzzle!;
      const move = boardMoves(blocks!, size)[0].move;
      const moved = await call('/api/rite', tokenFor(mover), {
        action: 'riteBoardMove',
        epoch: bv.rite.epoch,
        night: 2,
        turn: bv.rite.puzzle!.turn,
        ...move,
      });
      assert.equal(moved.rite.puzzle!.phase, 'wait');
      assert.equal(moved.rite.puzzle!.deadline, undefined);
      await call(
        '/api/rite',
        tokenFor(mover),
        {
          action: 'riteBoardMove',
          epoch: bv.rite.epoch,
          night: 2,
          turn: bv.rite.puzzle!.turn,
          ...move,
        },
        400,
      );
      const next = await call(
        '/api/rite',
        tokenFor((board!.state as BoardState).turn!.order[1]),
      );
      assert.equal(next.rite.puzzle!.phase, 'turn');
      return lab;
    },
  );

  await step('a lab call is put to a vote', async () => {
    mover = (lab!.state as LabState).turn!.order[0];
    let lv = await call('/api/rite', tokenFor(mover));
    const optimal = solveLab(lv.rite.puzzle!.vials!)![0];
    lv = await call('/api/rite', tokenFor(mover), {
      action: 'riteLabPour',
      epoch: lv.rite.epoch,
      night: 2,
      turn: lv.rite.puzzle!.turn,
      ...optimal,
    });
    assert.equal(lv.rite.puzzle!.phase, 'turn');
    const anotherPour = solveLab(lv.rite.puzzle!.vials!)![0];
    lv = await call('/api/rite', tokenFor(mover), {
      action: 'riteLabPour',
      epoch: lv.rite.epoch,
      night: 2,
      turn: lv.rite.puzzle!.turn,
      ...anotherPour,
    });
    assert.equal(lv.rite.puzzle!.phase, 'turn');
    const caller = mover;
    const called = await call('/api/rite', tokenFor(caller), {
      action: 'riteLabCall',
      epoch: lv.rite.epoch,
      night: 2,
      turn: lv.rite.puzzle!.turn,
      kind: 'undo',
    });
    assert.ok(called.rite.puzzle!.vote);
    await Promise.all(
      lab!.members
        .filter((id) => id !== caller)
        .map(async (id) => {
          const v = await call('/api/rite', tokenFor(id));
          assert.ok(!('ballots' in v.rite.puzzle!.vote!));
          return call('/api/rite', tokenFor(id), {
            action: 'riteLabBallot',
            epoch: v.rite.epoch,
            night: 2,
            vote: v.rite.puzzle!.vote!.id,
            yes: true,
          });
        }),
    );
    assert.equal(
      (await call('/api/rite', tokenFor(caller))).rite.puzzle!.voteResult!
        .passed,
      true,
    );
  });

  await step(
    'a Ritual begun before its switch went off is played',
    async () => {
      const off = (await call('/api/flags')).off;
      assert.ok(off.includes('rite.ritual'));
      hr = await call('/api/rite', host.token);
      const vigil = hr.rite.squads.find((s) => s.kind === 'ritual')!;
      const performer = vigil.members[0];
      const { target } = (vigil.state as RitualState).rituals[performer];
      const seat = await call('/api/rite', tokenFor(performer));
      await call('/api/rite', tokenFor(performer), {
        action: 'riteRitualPerform',
        epoch: seat.rite.epoch,
        night: 2,
        altar: target,
      });
      const after = await call('/api/rite', tokenFor(performer));
      assert.equal(after.rite.puzzle!.performed, true);
    },
  );

  await step('the Storyteller forces the rest and the night ends', async () => {
    hr = await call('/api/rite', host.token);
    await call('/api/rite', host.token, {
      action: 'riteForce',
      version: hr.version,
    });
    for (let i = 0; i < 30; i++) {
      hg = await call('/api/game', host.token);
      if (!hg.controls.some((c) => c.action === 'nightSkip')) break;
      await call('/api/game', host.token, {
        action: 'nightSkip',
        version: hg.version,
      });
    }
    hg = await call('/api/game', host.token);
    hg = (
      await call('/api/game', host.token, {
        action: 'dawn',
        version: hg.version,
      })
    ).game;
    assert.ok(hg.rite!.squads!.find((s) => s.kind === 'grid')!.completeNight);
    assert.equal(
      hg.rite!.status,
      'open',
      'One of four vigils does not reach the threshold.',
    );
    assert.ok(!hg.log.some((l) => l.text === 'The Rite is complete.'));
  });

  await step('a player does not learn that another vigil is done', async () => {
    const outsider = await call('/api/rite', seats[3].token);
    assert.ok(!JSON.stringify(outsider.rite).includes('completeNight'));
  });

  await step(
    'an undo restores the Night Rite and refuses old answers',
    async () => {
      // Rewind invalidates stale player requests and restores both game and Rite JSON.
      const epoch = own.rite.epoch;
      hg = (
        await call('/api/game', host.token, {
          action: 'undo',
          version: hg.version,
        })
      ).game;
      assert.notEqual(hg.rite!.epoch, epoch);
      await call(
        '/api/rite',
        seats[0].token,
        {
          action: 'riteGridSubmit',
          epoch,
          night: 2,
          solution: (grid!.state as GridState).solution,
        },
        400,
      );
    },
  );

  await step('a Sandbox table can be seen as one of its players', async () => {
    raw.sandbox = true;
    raw.players[0].dummy = true;
    persist();
    const preview = await call(
      '/api/rite?pov=' + raw.players[0].id,
      host.token,
    );
    assert.equal(preview.me, raw.players[0].id);
    assert.equal(preview.rite.host, false);
    const ordinary = await call(
      '/api/rite?pov=' + raw.players[0].id,
      seats[1].token,
    );
    assert.equal(ordinary.me, raw.players[1].id);
  });
});
