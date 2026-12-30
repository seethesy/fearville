import test from 'node:test';
import { steps } from './cases.ts';
import type { ActionAnswer, Body, Command, GameView, Reply } from './api.ts';
import { randomBytes } from 'node:crypto';
import { hostFixtureFetch } from './host-fixture.ts';
import { claimSeats } from './claim-seats.ts';
import { approvals } from '../lib/staging/oracle-questions.ts';
import { dealRoles, nightPicks, startPicks } from './start-picks.ts';
import { closeNightChoices } from './wait-for.ts';
// Divine Celestials over HTTP: script selection, private night choices,
// Storyteller resolution, the death queue, dawn and private night deaths,
// then full games to a game end: Standard 5 and 10, Plus 8, 14 and 20.
// Requires the development server (see README).
import assert from 'node:assert/strict';
import { settledIn } from './night-answer.ts';
import { someGuesses, someSends } from './guesses.ts';
const base = process.env.CT_TEST_URL || 'http://localhost:3000';
// `ip` gives a table's create and joins their own entry rate-limit bucket.
type Table = {
  host: string;
  tokens: string[];
  /** The Storyteller's view, as the last command or read left it. */
  state: GameView;
  action(payload: Command, token?: string): Promise<ActionAnswer>;
  try(payload: Command): Promise<Reply<'/api/game', Command>>;
};
async function call<P extends string, B extends Body | undefined = undefined>(
  path: P,
  token = '',
  body?: B,
  ip?: string,
) {
  const r = await hostFixtureFetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(ip ? { 'cf-connecting-ip': ip } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: r.status, data: (await r.json()) as Reply<P, B>['data'] };
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function table(
  size: number,
  label: string,
  script: string,
): Promise<Table> {
  const ip = `dc-${size}-${randomBytes(6).toString('hex')}`;
  const create = await call(
    '/api/session',
    '',
    { action: 'create', name: `${label} Host` },
    ip,
  );
  assert.equal(create.status, 200, JSON.stringify(create.data));
  // Choose the script first: a new table is Horrors of Fearville, which
  // seats only 10.
  const fresh = (await call('/api/game', create.data.token)).data;
  const scripted = await call('/api/game', create.data.token, {
    action: 'setScript',
    script,
    version: fresh.version,
  });
  assert.equal(scripted.status, 200, JSON.stringify(scripted.data));
  const joined = [];
  for (let i = 0; i < size; i++)
    joined.push(
      await call(
        '/api/session',
        '',
        { action: 'join', code: create.data.code, name: `${label} ${i + 1}` },
        ip,
      ),
    );
  assert.ok(
    joined.every((r) => r.status === 200),
    JSON.stringify(joined.map((r) => r.data.error)),
  );
  const tokens = joined.map((r) => r.data.token);
  await claimSeats(base, tokens);
  const host = create.data.token;
  const t = { host, tokens } as Table;
  // Seat order: tokens[i] holds seat i + 1.
  t.action = async (payload, token = host) => {
    t.state = (await call('/api/game', host)).data;
    const r = await call('/api/game', token, {
      ...payload,
      version: t.state.version,
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    if (token === host) t.state = r.data.game;
    return r.data;
  };
  t.try = async (payload) => {
    t.state = (await call('/api/game', host)).data;
    const r = await call('/api/game', host, {
      ...payload,
      version: t.state.version,
    });
    if (r.status === 200) t.state = r.data.game;
    return r;
  };
  return t;
}
// The form's values. With `all`, empty lists take their first option.
function defaults(fields: GameView['controls'][number]['fields'], all = false) {
  return Object.fromEntries(
    fields.map((f) => [
      f.key,
      f.value || !(f.required || all)
        ? (f.value ?? '')
        : (f.options?.find((o) => o.value)?.value ?? ''),
    ]),
  );
}
// Approves every Oracle's questions, which the coming night waits for.
async function approve(t: Table) {
  t.state = (await call('/api/game', t.host)).data;
  for (const c of approvals(t.state.oracleSheets)) await t.action(c);
}
// A Vayu chooses once everybody else's time is over: each visitor goes on to the
// first player on offer.
async function sendVisitors(t: Table) {
  const vayu = t.state.players.find((p) => p.role === 'vayu');
  if (!vayu) return;
  const token = t.tokens[vayu.seat - 1];
  const choice = (await call('/api/game', token)).data.nightChoice;
  const sends = someSends(choice);
  if (!choice || !sends) return;
  const { task, round } = choice;
  const body = { action: 'nightChoice', task, round, sends };
  const r = await call('/api/game', token, body);
  assert.equal(r.status, 200, JSON.stringify(r.data));
}
// The Storyteller confirms the next night task or death with the form's
// values, filling empty lists only if the server asks for a pick. It waits
// while a player's choice timer is still running.
async function confirmNext(t: Table, extra = {}) {
  for (let attempt = 0; attempt < 20; attempt++) {
    t.state = (await call('/api/game', t.host)).data;
    const c =
      t.state.controls.find((x) => x.action === 'resolveDeath') ??
      t.state.controls.find((x) => x.action === 'night');
    if (!c) return false;
    const command: Command = { action: c.action, ...extra };
    if (c.action === 'night') {
      command.choiceId = t.state.nightConfirmation?.choice?.id ?? '';
      command.poisonAcknowledged = true;
    }
    // The Constellation's three players are the Storyteller's
    // pick. The form's note names who counts as Evil: take one of them and
    // two others.
    const stars = c.fields.find((f) => f.key === 'star1');
    if (stars) {
      const evil = (c.description.match(/count as Evil: ([^.]*)\./)?.[1] ?? '')
        .split(', ')
        .filter(Boolean);
      // Option labels read "seat. Name (Role)".
      const name = (o: { label: string }) =>
        o.label.replace(/^\d+\. /, '').replace(/ \([^)]*\)$/, '');
      const opts = stars.options!.filter((o) => o.value);
      const trio = [
        ...opts.filter((o) => evil.includes(name(o))).slice(0, 1),
        ...opts.filter((o) => !evil.includes(name(o))).slice(0, 2),
        ...opts,
      ];
      const ids = [...new Set(trio.map((o) => o.value))];
      [command.star1, command.star2, command.star3] = ids;
    }
    // A player whose ability fails has to be told something.
    const answered = (values: Command) =>
      c.action === 'night' ? settledIn(t.state, values) : values;
    let r = await t.try(answered({ ...defaults(c.fields), ...command }));
    if (r.status === 200) return true;
    if (/timer|Wait/i.test(r.data.error ?? '')) {
      await sendVisitors(t);
      await wait(1000);
      continue;
    }
    const empty = c.fields.find((f) => !f.value && f.options?.length);
    for (const o of (empty?.options ?? []).filter((x) => x.value)) {
      r = await t.try(
        answered({
          ...defaults(c.fields, true),
          ...command,
          [empty!.key]: o.value,
        }),
      );
      if (r.status === 200) return true;
    }
    assert.fail(`${c.action}: ${JSON.stringify(r.data)}`);
  }
  assert.fail('The night choice timer never ended.');
}

// Part 1: an 8-player table with a fixed deal.

void test('An eight-player Divine Celestials table', async (context) => {
  const step = steps(context);
  {
    const { t, ids, T } = await step(
      'the Storyteller sets up a fixed deal and starts',
      async () => {
        // The Dreameater is Plus-only.
        const t = await table(8, 'Star', 'celestialsPlus');
        t.state = (await call('/api/game', t.host)).data;
        assert.equal(t.state.scriptName, 'Divine Celestials Plus');
        const roles = [
          'stargazer',
          'astrologist',
          'halo',
          'comet',
          'oracle',
          'insomniac',
          'phobos',
          'dreameater',
        ];
        const seats = t.state.players.slice().sort((a, b) => a.seat - b.seat);
        for (let i = 0; i < 8; i++)
          await t.action({
            action: 'edit',
            player: seats[i].id,
            name: seats[i].name,
            seat: seats[i].seat,
            role: roles[i],
            alive: true,
            ghost: true,
          });
        const ids = seats.map((p) => p.id);
        const T = t.tokens;
        await t.action({
          action: 'configure',
          nightChoice: 5,
          discovery: 5,
          discussion: 5,
          nomination: 30,
          defense: 5,
          voting: 5,
          bluff1: 'astronaut',
          bluff2: 'prophet',
          bluff3: 'priest',
        });
        await approve(t);
        // A fixed deal need not match the count table, so the start overrides it.
        await t.action({
          action: 'start',
          override: true,
          reason: 'integration',
        });
        return { t, ids, T };
      },
    );
    const read = async () => (await call('/api/game', t.host)).data;

    await step('players see only their own character', async () => {
      // Players see only their own character; the Stargazer picks one player.
      const gazer = (await call('/api/game', T[0])).data;
      assert.equal(gazer.character!.name, 'Stargazer');
      assert.equal(gazer.nightChoice!.count, 1);
      assert.ok(gazer.players.every((p) => !Object.hasOwn(p, 'role')));
    });
    const choose = async (seat: number, body: Record<string, unknown>) => {
      const v = (await call('/api/game', T[seat - 1])).data;
      assert.ok(v.nightChoice, `seat ${seat} has a night choice`);
      const r = await call('/api/game', T[seat - 1], {
        action: 'nightChoice',
        task: v.nightChoice.task,
        round: v.nightChoice.round,
        ...body,
      });
      assert.equal(r.status, 200, JSON.stringify(r.data));
    };

    await step("night 1 resolves the players' choices", async () => {
      await choose(1, { target: ids[5] });
      await choose(3, { target: ids[1] });
      await choose(7, { target: ids[3] });
      await closeNightChoices(read);
      while (await confirmNext(t));
      const halo = (await call('/api/game', T[2])).data.messages.map(
        (m) => m.text,
      );
      assert.ok(
        halo.some((m) =>
          m.startsWith('0 of Star 2’s living neighbors are Evil.'),
        ),
        JSON.stringify(halo),
      );
      await t.action({ action: 'dawn' });
      assert.equal(t.state.phase, 'discovery');
    });

    await step('the Astrologist is executed', async () => {
      // Day: execute the Astrologist through the death queue.
      await t.action({
        action: 'overridePhase',
        phase: 'dayReview',
        reason: 'integration',
      });
      await t.action({
        action: 'execute',
        target: ids[1],
        override: true,
        reason: 'integration',
      });
      t.state = (await call('/api/game', t.host)).data;
      assert.ok(t.state.controls.some((c) => c.action === 'resolveDeath'));
      await confirmNext(t);
      assert.equal(t.state.players.find((p) => p.id === ids[1])!.alive, false);
      await approve(t);
      await t.action({
        action: 'finishDay',
        ruling: 'continue',
        override: true,
        reason: 'integration',
      });
      assert.equal(t.state.phase, 'night');
    });

    await step('night 2 stops at the player whom Phobos feared', async () => {
      // Phobos waits at the Comet, whom the Halo visits. The Dreameater names
      // the Oracle's role.
      await choose(7, { target: ids[3] });
      await choose(3, { target: ids[3] });
      await choose(4, { pass: true });
      await choose(8, { guesses: [{ player: ids[4], role: 'oracle' }] });
      t.state = await closeNightChoices(read);
      // The app works through everything up to the Halo, whose answer is the
      // Storyteller's now.
      const waiting = t.state.tasks.findIndex((x) => !x.done);
      assert.equal(t.state.tasks[waiting].key.split(':')[0], 'halo');
      assert.ok(t.state.tasks.slice(0, waiting).every((x) => x.auto));
      assert.equal(t.state.tasks[0].key.split(':')[0], 'phobos');
      assert.deepEqual(t.state.nightConfirmation!.answer!.fearedAt, [4]);
    });

    await step(
      "the Dreameater's victim dies at the end of the night",
      async () => {
        // The rest of the night, then the death queue: the victim dies.
        while (await confirmNext(t));
        assert.equal(
          (await call('/api/game', t.host)).data.players.find(
            (p) => p.id === ids[4],
          )!.alive,
          false,
        );
        const other = (await call('/api/game', T[1])).data;
        assert.ok(
          other.players.find((p) => p.id === ids[4])!.alive,
          'night deaths stay private',
        );
      },
    );
  }

  // Part 2: a placed role set plays to a game end in Standard
  // at 5 and 10 players and in Plus at 8, 14 and 20. Players answer their night prompts, the Storyteller confirms every
  // task, and each day executes someone (the Horror from day 3).
  function random(seed: string) {
    let h = 2166136261;
    for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return () => {
      h = Math.imul(h ^ (h >>> 15), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      return ((h ^= h >>> 16) >>> 0) / 2 ** 32;
    };
  }
  for (const [script, size] of [
    ['holyMoonStars', 5],
    ['holyMoonStars', 10],
    ['celestialsPlus', 8],
    ['celestialsPlus', 14],
    ['celestialsPlus', 20],
  ] as const) {
    const pick = random(`${script}-${size}`);
    const t = await table(size, `Sky${size}`, script);
    await t.action({
      action: 'configure',
      nightChoice: 5,
      discovery: 5,
      discussion: 5,
      nomination: 30,
      defense: 5,
      voting: 5,
    });
    // The Storyteller saves a role set and places each role on a seat.
    t.state = (await call('/api/game', t.host)).data;
    await dealRoles(t.state, (command) => t.action(command));
    t.state = (await call('/api/game', t.host)).data;
    assert.deepEqual(
      t.state.players.filter((p) => !p.role).map((p) => p.name),
      [],
      `${size}: every seat has a role`,
    );
    // The page saves the picks as they are made, before the start.
    const picks = startPicks(t.state);
    await t.action({ action: 'saveSetup', ...picks });
    await approve(t);
    await t.action({ action: 'start', ...picks });
    assert.equal(t.state.phase, 'night', `${size}: the game starts`);
    for (let round = 0; round < 12 && t.state.phase !== 'ended'; round++) {
      // Night: open prompts first, then the Storyteller works through tasks.
      for (const token of t.tokens) {
        const v = (await call('/api/game', token)).data;
        const c = v.nightChoice;
        if (!c) continue;
        const ids = c.options
          .filter((o) => o.eligible !== false)
          .map((o) => o.id)
          .sort(() => pick() - 0.5)
          .slice(0, c.count ?? 0);
        const short = ids.length < (c.min ?? c.count ?? 0);
        if (short && !c.optional) continue;
        const body: Command = {
          action: 'nightChoice',
          task: c.task,
          round: c.round,
          target: ids[0] ?? '',
          target2: ids[1] ?? '',
          target3: ids[2] ?? '',
        };
        if (c.pick) body.pick = c.pick.options[0]?.value;
        if (c.text) body.text = 'Who can I trust?';
        const guesses = someGuesses(c, pick);
        if (guesses) body.guesses = guesses;
        if ((c.guesses && !guesses) || short || (c.optional && pick() < 0.3))
          body.pass = true;
        const r = await call('/api/game', token, body);
        assert.equal(r.status, 200, `${size}: ${JSON.stringify(r.data)}`);
      }
      while (t.state.phase === 'night' && (await confirmNext(t)));
      t.state = (await call('/api/game', t.host)).data;
      if (t.state.phase === 'night') {
        for (let i = 0; i < 20; i++) {
          const r = await t.try({ action: 'dawn' });
          if (r.status === 200) break;
          assert.match(r.data.error ?? '', /timer|Wait|Rite/i, r.data.error);
          await wait(1000);
        }
      }
      if (t.state.phase === 'ended') break;
      // Day: execute a random living player, or the Horror from day 3.
      await t.action({
        action: 'overridePhase',
        phase: 'dayReview',
        reason: 'integration',
      });
      const living = t.state.players.filter((p) => p.alive);
      const horror = living.find((p) =>
        ['grimreaper', 'solareclipse', 'dreameater'].includes(p.role!),
      );
      const target =
        round >= 2 && horror
          ? horror
          : living[Math.floor(pick() * living.length)];
      await t.action({
        action: 'execute',
        target: target.id,
        override: true,
        reason: 'integration',
      });
      while (await confirmNext(t));
      t.state = (await call('/api/game', t.host)).data;
      // The Storyteller announces a side the rules name; the game never ends
      // by itself.
      if (t.state.phase === 'dayReview') {
        if (!t.state.rulesWinner) await approve(t);
        await t.action(
          t.state.rulesWinner
            ? { action: 'end', winner: t.state.rulesWinner.toLowerCase() }
            : {
                action: 'finishDay',
                ...nightPicks(t.state),
                override: true,
                reason: 'integration',
              },
        );
      }
    }
    assert.equal(t.state.phase, 'ended', `${size}: reaches a game end`);
    assert.match(t.state.winner, /^(Good|Evil)/, `${size}: has a winner`);
  }
});
