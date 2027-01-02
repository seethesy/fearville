// The AI Storyteller's styles: how an AI game weighs the parts of a clue's
// score. Real tables never see them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startMatch, playOut, step } from '../lib/ai-games/match.ts';
import { readRun } from '../lib/ai-games/settings.ts';
import { ENGINE, type Engine } from '../lib/ai-games/state.ts';
import { healthy } from '../lib/game/engine.ts';
import { propose } from '../lib/game/storyteller/director.ts';
import {
  NEUTRAL_POLICY,
  POLICIES,
  POLICY_VERSION,
  SECOND_POLICY,
  THIRD_POLICY,
} from '../lib/game/storyteller/score.ts';
import {
  scaled,
  shares,
  STYLES,
  styleOf,
  type StyleId,
} from '../lib/game/storyteller/styles.ts';
import { aiSettings, only, play } from './ai-table.ts';

const game = (style: StyleId, seed: string) => {
  const { match, events } = play(
    aiSettings('horrors', 6, seed, {
      storyteller: styleOf(style),
      seats: { 1: { role: 'teacher' } },
    }),
  );
  // Every answer told passed the check that it was true, or allowed not to be.
  assert.deepEqual(match.checks.failed, []);
  return events;
};
void test('Generous and Stingy give different answers for the same seed, all of them legal', () => {
  let differ = 0;
  for (let i = 0; i < 50; i++) {
    const [generous, stingy] = (['generous', 'stingy'] as const).map((style) =>
      game(style, `style-${i}`),
    );
    const at = generous.findIndex((e, n) => {
      const other = stingy[n];
      return (
        e.type === 'tell' &&
        other?.type === 'tell' &&
        e.sent[0]?.text !== other.sent[0]?.text
      );
    });
    // Up to its first difference the game is the same one, so only the style
    // can have chosen another answer.
    if (at < 0) continue;
    const plain = (events: typeof generous) =>
      events
        .slice(0, at)
        .map((e) => (e.type === 'tell' ? { ...e, choice: null } : e));
    assert.deepEqual(plain(generous), plain(stingy));
    const [a, b] = [generous[at], stingy[at]];
    assert.ok(a.type === 'tell' && b.type === 'tell');
    assert.equal(a.choice?.how, 'scored');
    assert.deepEqual(
      a.choice.options.map((o) => o.label).toSorted(),
      b.choice!.options.map((o) => o.label).toSorted(),
    );
    differ++;
  }
  assert.ok(differ >= 1, 'no answer differed in 50 games');
});

void test('every style is a set of parts that add up to 100', () => {
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(STYLES).map(([id, s]) => [
        id,
        s.weights && Object.values(s.weights).join('/'),
      ]),
    ),
    {
      balanced: '30/30/15/15/10',
      generous: '20/50/10/10/10',
      stingy: '30/0/30/20/20',
      dramatic: '35/10/35/15/5',
      neutral: null,
    },
  );
  for (const { weights } of Object.values(STYLES))
    if (weights)
      assert.equal(
        Object.values(weights).reduce((a, b) => a + b),
        100,
      );
});

void test('weights of an admin’s own are scaled to 100, and the game keeps the scaled ones', () => {
  const parts = (
    connection: number,
    deduction: number,
    pacing: number,
    opportunity: number,
    variety: number,
  ) => ({
    connection,
    deduction,
    pacing,
    opportunity,
    variety,
  });
  assert.deepEqual(scaled(parts(1, 1, 1, 0, 0)), parts(34, 33, 33, 0, 0));
  assert.deepEqual(scaled(parts(80, 80, 40, 0, 0)), parts(40, 40, 20, 0, 0));
  assert.equal(scaled(parts(0, 0, 0, 0, 0)), null);
  assert.equal(scaled(parts(-1, 2, 0, 0, 0)), null);

  const base = aiSettings('horrors', 6, 'own', {
    seats: { 1: { role: 'hoflibrarian' } },
  });
  const run = readRun({
    ...base,
    speed: 1,
    games: 1,
    storyteller: { style: 'custom', weights: parts(80, 80, 40, 0, 0) },
  });
  assert.deepEqual(run.storyteller.weights, parts(40, 40, 20, 0, 0));
  const m = startMatch({ ...base, storyteller: run.storyteller });
  const kept = shares(run.storyteller.weights!);
  assert.deepEqual(m.director!.tuning!.weights, kept);
  while (!m.ending) {
    if (m.director) assert.deepEqual(m.director.tuning!.weights, kept);
    step(m);
  }
  assert.throws(
    () =>
      readRun({
        ...base,
        speed: 1,
        games: 1,
        storyteller: { style: 'custom', weights: parts(0, 0, 0, 0, 0) },
      }),
    /at least one part/,
  );
});

void test('Balanced is the AI Storyteller of real tables, choice for choice', () => {
  const own = POLICIES[POLICY_VERSION];
  assert.deepEqual(shares(STYLES.balanced.weights), own.weights);
  for (const seed of ['same-1', 'same-2']) {
    const settings = aiSettings('horrors', 8, seed);
    const m = startMatch(settings);
    // What a real table pins for itself, in place of what the style asked for.
    const real = startMatch(settings);
    assert.deepEqual(m.director!.tuning, own);
    real.director!.tuning = structuredClone(own);
    assert.deepEqual(playOut(m), playOut(real));
  }
});

void test('Neutral scores nothing and draws every answer', () => {
  const m = startMatch(
    aiSettings('horrors', 6, 'style-1', {
      storyteller: styleOf('neutral'),
      seats: { 1: { role: 'hoflibrarian' } },
    }),
  );
  assert.equal(m.director!.policy, NEUTRAL_POLICY);
  const told = only(playOut(m), 'tell').filter((e) => e.choice?.options.length);
  assert.ok(told.length);
  for (const e of told) {
    assert.notEqual(e.choice!.how, 'scored');
    for (const o of e.choice!.options) assert.equal(o.score, undefined);
  }
});

/** Games of ten with an engine that sees each turn before it is taken. */
function watched(seed: string, see: Engine['turn']) {
  const settings = aiSettings('horrors', 10, seed);
  return playOut(startMatch(settings), {
    ...ENGINE,
    turn: (...asked) => {
      see(...asked);
      return ENGINE.turn(...asked);
    },
  });
}

void test('a failed ability’s answer is weighed for Evil, and the log gives the others', () => {
  let hidden = 0;
  const told = (seed: string) =>
    only(
      watched(seed, () => null),
      'tell',
    ).filter((e) => e.impaired && e.true !== undefined);
  for (let i = 1; i <= 20 && !hidden; i++)
    for (const { choice } of told(`failed-${i}`)) {
      assert.equal(choice!.how, 'scored');
      assert.match(choice!.why, /^Their ability is not working, .+\.$/);
      assert.match(
        choice!.why,
        /Helps Evil most of|Evil is far ahead|hurts it/,
      );
      if (/that it may be false/.test(choice!.why)) hidden++;
      assert.ok(choice!.options.length > 1);
      assert.equal(choice!.options.filter((o) => o.chosen).length, 1);
      assert.ok(choice!.options.every((o) => typeof o.score === 'number'));
    }
  assert.ok(hidden);
});

void test('a working ability is told what it was before failed ones were weighed', () => {
  let same = 0;
  watched('failed-2', (g, d, revision, now) => {
    const before = d && {
      ...d,
      policy: SECOND_POLICY,
      tuning: { ...d.tuning!, favor: undefined },
    };
    const [then, today] = [before, d].map(
      (x) =>
        x &&
        propose(
          { ...g, director: { ...g.director!, policy: x.policy } },
          x,
          revision,
          now,
        ),
    );
    const step = today && 'step' in today && today.step;
    if (!step || step.kind !== 'night-task') return null;
    const p = g.players.find((q) => step.task.endsWith(':' + q.id));
    if (p && !healthy(p)) return null;
    assert.ok(then && 'step' in then);
    assert.deepEqual(then.step, step);
    same++;
    return null;
  });
  assert.ok(same > 10);
});

void test('a game begun under an earlier policy plays to its end under it', () => {
  for (const policy of [SECOND_POLICY, THIRD_POLICY]) {
    const m = startMatch(aiSettings('horrors', 10, 'failed-1'));
    m.director!.tuning = structuredClone(POLICIES[policy]);
    m.director!.policy = m.game.director!.policy = policy;
    const told = only(playOut(m), 'tell').filter(
      (e) => e.impaired && e.true !== undefined,
    );
    assert.equal(m.ending?.kind, 'won');
    assert.equal(m.director!.policy, policy);
    assert.ok(told.length);
    for (const { choice } of told) {
      assert.equal(choice?.how === 'scored', policy === THIRD_POLICY);
      assert.doesNotMatch(choice!.why, /that it may be false/);
    }
  }
});
