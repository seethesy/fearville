// The offline one-step lookahead: it replays recorded clue choices under
// the live rule and a bounded search, models what may happen before the
// next choice without taking any player's submission as fact, keeps the
// live pick when its budget runs out, and never reaches a live table.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { team } from '../lib/game/hms.ts';
import { clueOptions } from '../lib/game/storyteller/clues.ts';
import {
  casesFrom,
  compare,
  EVIDENCE_BAR,
  labCases,
  nextChoice,
  PERSONALITIES,
  reactions,
  SEARCH_BUDGET,
  verdict,
  type ChoiceCase,
  type Summary,
} from '../lib/game/storyteller/lookahead.ts';
import { neutralPick, WEIGHTS } from '../lib/game/storyteller/score.ts';
import type { Step } from '../lib/game/storyteller/effects.ts';
import type { Game } from '../lib/game/types.ts';
import { pilot, playOut, seat, start } from './pilot-table.ts';
import { secretsFor } from './rehearsal.ts';

const live = PERSONALITIES[0];
const lab = (name: string) => labCases().find((c) => c.name === name)!;
const names = (c: ChoiceCase, seatId: string) =>
  clueOptions(c.g, c.task).candidates.filter((x) =>
    x.proposition.seats.includes(seatId),
  );

type Played = {
  cases: ChoiceCase[];
  steps: { step: Step; before: Game }[];
};
let played: Promise<Played> | undefined;
/**
 * One seven-seat Lanterns game with the Night Rite, every vigil solving: the
 * Librarian's clue comes before the Teacher's the same night, and the
 * Teacher's before the Librarian learns again.
 */
function riteGame() {
  played ??= (async () => {
    const [secret] = secretsFor('horrors-7-lanterns', 1, 'lookahead-b');
    const p = pilot({ seats: 7, secret: () => secret });
    await p.table.act(seat(1), { action: 'automaticRite', enabled: true }, 900);
    await playOut(p, await start(p, 1_000), { execute: 'others', rite: true });
    const steps = p.table.events.flatMap((e) =>
      e.kind === 'step'
        ? [{ step: e.step, before: e.before, director: e.director }]
        : [],
    );
    assert.equal(p.table.game.rite?.status, 'complete');
    return {
      cases: casesFrom({ name: 'lanterns', source: 'rite', steps }),
      steps,
    };
  })();
  return played;
}

void test('the live rule in the replay picks every clue the server gave, and the cases look both ways ahead', async () => {
  const { cases, steps } = await riteGame();
  assert.ok(cases.length >= 2);
  for (const c of cases) {
    const step = steps.find((s) => s.before === c.g)!.step;
    assert.equal(step.kind, 'night-task');
    const r = compare(c, live);
    const given = clueOptions(c.g, c.task).candidates.find(
      (x) => x.id === r.greedy!.id,
    )!;
    for (const [key, value] of Object.entries(given.fields))
      assert.equal(
        step.kind === 'night-task' && step.fields[key],
        value,
        c.name,
      );
  }
  const follows = cases.map((c) => compare(c, live).follow);
  assert.ok(follows.includes('same-night') && follows.includes('refresh'));
});

void test('the comparison is the same every time and reads no player’s choice, words, notes, vote or name', async () => {
  const { cases } = await riteGame();
  for (const c of [
    ...cases,
    lab('no-thread'),
    lab('detective-pair-mistaken'),
  ]) {
    const base = compare(c, live);
    assert.deepEqual(compare(c, live), base);
    const g = structuredClone(c.g);
    for (const p of g.players) p.name = `Renamed ${p.seat}`;
    Object.assign(g, {
      nightChoices: {
        [c.task]: { id: 'invented', target: g.players[1].id },
      },
      notebooks: { [g.players[0].id]: 'seat 2 is the Horror' },
      mvpVotes: { [g.players[0].id]: g.players[1].id },
      messages: [
        {
          id: 'invented',
          from: g.players[0].id,
          text: 'seat 2 is the Horror',
        },
      ],
      ballots: [{ id: 'invented', voter: g.players[0].id, vote: true }],
    });
    assert.deepEqual(compare({ ...c, g }, live), base, c.name);
  }
});

void test('every reaction is one weighted possibility, and a clue naming the Horror can end the game before the next choice', async () => {
  const { cases } = await riteGame();
  const sum = (ws: number[]) => ws.reduce((a, b) => a + b, 0);
  // A later night: the Rite may fail, the table may act, the recipient
  // may be lost, a named seat may leave.
  const later = cases.find(
    (c) =>
      nextChoice(c.g, c.task)?.follow === 'refresh' &&
      names(c, c.g.players.find((p) => team(p.role) === 'demon')!.id).length,
  )!;
  assert.ok(later, 'a choice before a refresh that can name the Horror');
  const horror = later.g.players.find((p) => team(p.role) === 'demon')!;
  const next = nextChoice(later.g, later.task)!;
  for (const clue of clueOptions(later.g, later.task).candidates) {
    const branches = reactions(later.g, clue, next);
    assert.ok(Math.abs(sum(branches.map((b) => b.weight)) - 1) < 1e-6);
    assert.ok(branches.every((b) => b.weight > 0 && b.weight < 1));
    assert.deepEqual([...new Set(branches.map((b) => b.reaction))].sort(), [
      'abandoned',
      'acted-on',
      'carried-on',
      'recipient-lost',
      'rite-failed',
    ]);
    for (const b of branches) {
      if (b.reaction === 'rite-failed' || b.reaction === 'recipient-lost')
        assert.equal(b.end, 'no-follow-up');
      if (b.reaction === 'acted-on')
        assert.equal(b.end === 'terminal', b.seat === horror.id);
    }
    assert.equal(
      branches.some((b) => b.end === 'terminal'),
      clue.proposition.seats.includes(horror.id),
    );
  }
  // Later the same night nobody is executed or dies between the two clues.
  const same = lab('no-thread');
  const tonight = nextChoice(same.g, same.task)!;
  assert.equal(tonight.follow, 'same-night');
  for (const clue of clueOptions(same.g, same.task).candidates) {
    const branches = reactions(same.g, clue, tonight);
    assert.ok(Math.abs(sum(branches.map((b) => b.weight)) - 1) < 1e-6);
    assert.ok(branches.every((b) => b.weight < 1));
    assert.ok(
      branches.every((b) => ['carried-on', 'abandoned'].includes(b.reaction)),
    );
    for (const b of branches)
      assert.equal(b.end === 'no-follow-up', b.seat === tonight.recipient);
  }
  // With no next choice the live pick stands after one ranking.
  const last = compare(lab('overlap'), live);
  assert.equal(last.follow, 'none');
  assert.equal(last.rankings, 1);
  assert.deepEqual(last.lookahead, last.greedy);
  assert.deepEqual(last.greedy!.branches, []);
});

void test('the search keeps to its budget, and the live pick stands when the budget would run out', () => {
  const c = lab('detective-pair-mistaken');
  const full = compare(c, live);
  assert.equal(full.follow, 'same-night');
  assert.notEqual(full.lookahead!.id, full.greedy!.id);
  assert.ok(full.rankings <= SEARCH_BUDGET.rankings);
  assert.equal(full.exhausted, false);
  const tight = compare(c, live, { ...SEARCH_BUDGET, rankings: 2 });
  assert.equal(tight.exhausted, true);
  assert.ok(tight.rankings <= 2);
  assert.equal(tight.lookahead!.id, tight.greedy!.id);
  // A shorter list looks past fewer clues.
  const one = compare(c, live, { ...SEARCH_BUDGET, shortlist: 1 });
  assert.equal(one.lookahead!.id, one.greedy!.id);
  assert.ok(one.rankings < full.rankings);
});

void test('personalities are versioned weights over the same features, held to the same legal clues and story budget', () => {
  assert.deepEqual(live.weights, WEIGHTS);
  assert.equal(new Set(PERSONALITIES.map((p) => p.id)).size, 3);
  for (const p of PERSONALITIES) {
    assert.match(p.id, /^[a-z]+-\d+$/);
    assert.deepEqual(
      Object.keys(p.weights).sort(),
      Object.keys(WEIGHTS).sort(),
    );
    const total = Object.values(p.weights).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(total - 1) < 1e-9, p.id);
    for (const c of labCases()) {
      const ids = clueOptions(c.g, c.task).candidates.map((x) => x.id);
      const r = compare(c, p);
      if (!ids.length) {
        assert.equal(r.greedy, null);
        continue;
      }
      assert.ok(ids.includes(r.greedy!.id) && ids.includes(r.lookahead!.id));
      // With the story budget spent, only the neutral pick may be given.
      const spent = compare({ ...c, left: 0 }, p);
      const neutral = neutralPick(ids, c.seed, c.task);
      assert.equal(spent.greedy!.id, neutral, `${p.id} ${c.name}`);
      assert.equal(spent.lookahead!.id, neutral, `${p.id} ${c.name}`);
      assert.equal(spent.choice, false);
    }
  }
});

void test('the verdict keeps the live policy unless every bar is cleared', () => {
  const s: Summary = {
    personality: live.id,
    choices: 100,
    looked: 50,
    changed: 10,
    worth: { greedy: 0.8, lookahead: 0.85 },
    links: { greedy: 0.2, lookahead: 0.3 },
    repeats: { greedy: 0.4, lookahead: 0.42 },
    givenUp: 0,
    rankings: { mean: 4, most: 10 },
    scored: { mean: 20, most: 100 },
    exhausted: 0,
  };
  assert.equal(verdict(s).strong, true);
  assert.equal(verdict({ ...s, exhausted: 1 }).strong, false);
  assert.equal(
    verdict({ ...s, changed: Math.floor(s.looked * EVIDENCE_BAR.changed) - 1 })
      .strong,
    false,
  );
  assert.equal(
    verdict({ ...s, links: { greedy: 0.2, lookahead: 0.22 } }).strong,
    false,
  );
  const aimed = verdict({ ...s, repeats: { greedy: 0.4, lookahead: 0.6 } });
  assert.equal(aimed.strong, false);
  assert.match(aimed.why, /same seat/);
});

void test('nothing that runs a table reaches the lookahead', () => {
  const files = ['lib', 'app', 'components', 'hooks'].flatMap((dir) =>
    readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter((f) => /\.tsx?$/.test(f))
      .map((f) => `${dir}/${f}`),
  );
  const users = files.filter(
    (f) =>
      !f.endsWith('storyteller/lookahead.ts') &&
      /from '[^']*\/lookahead(\.ts)?'/.test(readFileSync(f, 'utf8')),
  );
  assert.deepEqual(users, []);
  assert.doesNotMatch(readFileSync('worker.ts', 'utf8'), /lookahead/);
});
