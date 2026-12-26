import test from 'node:test';
import { steps } from './cases.ts';
import type { Body, Command, GameView, Reply } from './api.ts';
import { hostFixtureFetch } from './host-fixture.ts';
// Horrors of Fearville over HTTP: an 18-player table, script selection,
// private night choices (the Wraith's hidden visit), the Sphinx's glimpse,
// Storyteller resolution, dawn, and a public Vigilante declaration.
// Requires the development server (see README).
import assert from 'node:assert/strict';
import { claimSeats } from './claim-seats.ts';
import { closeNightChoices } from './wait-for.ts';
import { settledIn } from './night-answer.ts';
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

// Standard Horrors of Fearville seats 10; the eleventh is refused until the
// Storyteller switches to Plus.

void test('Horrors of Fearville seats ten players and Plus seats more', async () => {
  const big = await call('/api/session', '', {
    action: 'create',
    name: 'Big Host',
  });
  for (let i = 0; i < 10; i++) {
    const r = await call('/api/session', '', {
      action: 'join',
      code: big.data.code,
      name: 'Guest ' + i,
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
  }
  const full = await call('/api/session', '', {
    action: 'join',
    code: big.data.code,
    name: 'Guest 11',
  });
  assert.notEqual(full.status, 200);
  assert.match(full.data.error, /full: Horrors of Fearville seats up to 10/);
  const lobby = (await call('/api/game', big.data.token)).data;
  const plus = await call('/api/game', big.data.token, {
    action: 'setScript',
    script: 'horrorsPlus',
    version: lobby.version,
  });
  assert.equal(plus.status, 200, JSON.stringify(plus.data));
  const eleventh = await call('/api/session', '', {
    action: 'join',
    code: big.data.code,
    name: 'Guest 11',
  });
  assert.equal(eleventh.status, 200, JSON.stringify(eleventh.data));
  const now = (await call('/api/game', big.data.token)).data;
  const back = await call('/api/game', big.data.token, {
    action: 'setScript',
    script: 'horrors',
    version: now.version,
  });
  assert.notEqual(back.status, 200);
  assert.match(
    back.data.error,
    /seats at most 10 players, and 11 are at the table/,
  );
});

void test('A nine-player Horrors of Fearville Plus table', async (context) => {
  const step = steps(context);
  let state: GameView;

  const { host, tokens } = await step('nine players join', async () => {
    const create = await call('/api/session', '', {
      action: 'create',
      name: 'Fear Host',
    });
    assert.equal(create.status, 200, JSON.stringify(create.data));
    const host = create.data.token;
    const code = create.data.code;
    const joined = [];
    for (let i = 0; i < 9; i++)
      joined.push(
        await call('/api/session', '', {
          action: 'join',
          code,
          name: 'Townie ' + (i + 1),
        }),
      );
    assert.ok(joined.every((r) => r.status === 200));
    const tokens = joined.map((r) => r.data.token);
    await claimSeats(base, tokens);

    return { host, tokens };
  });
  const read = async () => (await call('/api/game', host)).data;
  async function action(payload: Command, token = host) {
    state = (await call('/api/game', host)).data;
    const r = await call('/api/game', token, {
      ...payload,
      version: state.version,
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    if (token === host) state = r.data.game;
    return r.data;
  }

  const { T, ids } = await step(
    'the Storyteller deals the roles and sets the timers',
    async () => {
      // The Vigilante and Guardian are Plus roles.
      await action({ action: 'setScript', script: 'horrorsPlus' });
      assert.equal(state.scriptName, 'Horrors of Fearville Plus');
      assert.deepEqual(state.standardCounts, {
        townsfolk: 6,
        outsider: 0,
        traveler: 1,
        minion: 1,
        demon: 1,
      });
      assert.equal(state.cursedCount, 1);
      // 9 players: 6 Villagers (1 Cursed), 1 Traveler, 1 Haunt, 1 Horror.
      const roles = [
        'watchman',
        'doctor',
        'detective',
        'judge',
        'vigilante',
        'mortician',
        'guardian',
        'sphinx',
        'wraith',
      ];
      const seats = state.players.slice().sort((a, b) => a.seat - b.seat);
      for (let i = 0; i < 9; i++)
        await action({
          action: 'edit',
          player: seats[i].id,
          name: seats[i].name,
          seat: seats[i].seat,
          role: roles[i],
          alive: true,
          ghost: true,
        });
      const T = [];
      for (let i = 0; i < 9; i++)
        for (const t of tokens)
          if ((await call('/api/game', t)).data.me === seats[i].id) T.push(t);
      const ids = seats.map((p) => p.id);
      await action({
        action: 'configure',
        nightChoice: 5,
        discovery: 5,
        discussion: 5,
        nomination: 30,
        defense: 5,
        voting: 5,
        bluff1: 'carpenter',
        bluff2: 'apothecary',
        bluff3: 'hunter',
        redHerring: ids[1],
      });
      return { T, ids };
    },
  );

  const values = await step(
    'picks a player cannot have are refused with the reason shown',
    async () => {
      const start = state.controls.find((c) => c.action === 'start');
      const values = Object.fromEntries(
        start!.fields.map((f) => [f.key, f.value]),
      );
      // Ineligible picks come greyed out with the reason. The Horror as
      // the Guardian's ward is a soft rule; a curse on the Horror is a hard one.
      const pick = (key: string, id: string) =>
        start!.fields
          .find((f) => f.key === key)!
          .options!.find((o) => o.value === id);
      assert.equal(pick('charge_' + ids[6], ids[8])!.disabled, true);
      assert.equal(pick('charge_' + ids[6], ids[8])!.soft, true);
      assert.match(
        pick('charge_' + ids[6], ids[8])!.reason!,
        /Townie 9 is the Horror\. The Guardian’s ward is never the Horror\./,
      );
      assert.equal(pick('curse_vengeful', ids[8])!.disabled, true);
      assert.equal(pick('curse_vengeful', ids[8])!.soft, undefined);
      assert.equal(pick('curse_vengeful', ids[5])!.disabled, undefined);
      const refused = async (payload: Record<string, unknown>, reason = '') => {
        const r = await call('/api/game', host, {
          ...values,
          action: 'start',
          ['charge_' + ids[6]]: ids[3],
          curse_vengeful: ids[5],
          ...payload,
          version: state.version,
        });
        assert.equal(r.status, 400, JSON.stringify(r.data));
        assert.ok(r.data.error.includes(reason), r.data.error);
      };
      // The server refuses with the reason the option shows: the hard pick even
      // with the override, the soft pick without it, and an empty required pick.
      await refused(
        { curse_vengeful: ids[8], override: true },
        pick('curse_vengeful', ids[8])!.reason,
      );
      await refused(
        { ['charge_' + ids[6]]: ids[8] },
        pick('charge_' + ids[6], ids[8])!.reason,
      );
      await refused(
        { ['charge_' + ids[6]]: '', override: true },
        'Choose every required pick before dealing roles: Townie 7’s Guardian ward.',
      );
      assert.equal((await call('/api/game', host)).data.phase, 'lobby');
      return values;
    },
  );

  await step('the game starts with a soft pick overridden', async () => {
    // The Storyteller places the curse and picks the Sinful Villager;
    // with the override, the Horror can be the Guardian's ward.
    await action({
      ...values,
      action: 'start',
      override: true,
      ['charge_' + ids[6]]: ids[8],
      curse_vengeful: ids[5],
    });
    assert.deepEqual(state.issues ?? [], []);
    assert.equal(state.phase, 'night');
  });

  await step('the Guardian learns their ward', async () => {
    // The Guardian learns their ward; the Traveler is neutral.
    const guardian = (await call('/api/game', T[6])).data;
    assert.equal(guardian.character!.alignment, 'neutral');
    assert.ok(
      guardian.messages.some((m) => /Your ward is Townie 9/.test(m.text)),
    );
  });

  await step('only the Sphinx sees every role', async () => {
    // The Sphinx sees every role in a popup; nobody else does.
    const sphinx = (await call('/api/game', T[7])).data;
    assert.equal(sphinx.glimpse!.entries.length, 9);
    assert.equal(sphinx.glimpse!.entries[8].role, 'Wraith');
    assert.equal((await call('/api/game', T[0])).data.glimpse, null);
    assert.ok(
      sphinx.messages.every((m) => !/Wraith/.test(m.text)),
      'the glimpse is not stored in Messages',
    );
  });

  async function resolveAll() {
    for (let i = 0; i < 30; i++) {
      state = (await call('/api/game', host)).data;
      const death = state.controls.find((c) => c.action === 'resolveDeath');
      if (death) {
        await action({
          action: 'resolveDeath',
          ...Object.fromEntries(death.fields.map((f) => [f.key, f.value])),
        });
        continue;
      }
      const night = state.controls.find((c) => c.action === 'night');
      if (!night) return;
      const fields = Object.fromEntries(
        night.fields.map((f) => [f.key, f.value]),
      );
      for (const k of ['target', 'target2'])
        if (k in fields && !fields[k])
          fields[k] = k === 'target' ? ids[0] : ids[2];
      await action(
        settledIn(state, {
          ...fields,
          action: 'night',
          choiceId: state.nightConfirmation?.choice?.id ?? '',
        }),
      );
    }
  }
  let r: Reply<'/api/game', Command>;

  await step('the Detective is told about two players', async () => {
    // The Detective chooses two players during the choice window.
    const det = (await call('/api/game', T[2])).data;
    assert.equal(det.nightChoice!.count, 2);
    r = await call('/api/game', T[2], {
      action: 'nightChoice',
      task: det.nightChoice!.task,
      round: det.nightChoice!.round,
      target: ids[1],
      target2: ids[3],
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    await closeNightChoices(read);
    assert.equal(
      (await call('/api/game', T[7])).data.glimpse,
      null,
      'the glimpse closes with the timer',
    );
    await resolveAll();
    const detective = (await call('/api/game', T[2])).data;
    assert.ok(
      detective.messages.some((m) =>
        /Townie 2 and Townie 4: Yes\./.test(m.text),
      ),
      'Sinful Villager',
    );
  });

  await step('dawn starts Discovery', async () => {
    await action({ action: 'dawn' });
    assert.equal(state.phase, 'discovery');
  });

  await step('the Wraith stays hidden from the Watchman', async () => {
    // Night 2: the Wraith stays hidden from the Watchman.
    await action({ action: 'overridePhase', phase: 'dayReview' });
    await action({ action: 'finishDay' });
    const wraith = (await call('/api/game', T[8])).data;
    assert.ok(wraith.nightChoice!.flag);
    r = await call('/api/game', T[8], {
      action: 'nightChoice',
      task: wraith.nightChoice!.task,
      round: wraith.nightChoice!.round,
      target: ids[4],
      flag: true,
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const watch = (await call('/api/game', T[0])).data;
    r = await call('/api/game', T[0], {
      action: 'nightChoice',
      task: watch.nightChoice!.task,
      round: watch.nightChoice!.round,
      target: ids[4],
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    await closeNightChoices(read);
    await resolveAll();
    const watchman = (await call('/api/game', T[0])).data;
    assert.ok(
      watchman.messages.some((m) =>
        /Nobody visited Townie 5 tonight\./.test(m.text),
      ),
      'hidden Wraith',
    );
    await action({ action: 'dawn' });
    assert.ok(state.dawnAnnouncement!.names.includes('Townie 5'));
  });
});
