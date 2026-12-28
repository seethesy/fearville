import assert from 'node:assert/strict';
import test from 'node:test';
import type { Projection } from '../lib/game/signals/graph.ts';
import { lean, SOCIAL_CAP } from '../lib/game/signals/lean.ts';
import type { Ranking, ScoredClue } from '../lib/game/storyteller/score.ts';

/** A ranking of clues named `<seat>+<seat>`, best first. */
const ranking = (...clues: [string, number, string?][]): Ranking => ({
  task: 't',
  policy: 'p',
  options: 'o',
  inputs: 'i',
  selected: clues[0]?.[0] ?? null,
  neutral: clues[0]?.[0] ?? null,
  ranked: clues.map(([id, score, reason = 'unrelated']): ScoredClue => ({
    id,
    score,
    features: {
      connection: { value: 0, reason },
      deduction: { value: 0, reason: '' },
      pacing: { value: 0, reason: '' },
      opportunity: { value: 0, reason: '' },
      variety: { value: 0, reason: '' },
    },
    penalty: { value: 0, reason: 'none' },
  })),
});
const seatsOf = (id: string) => id.split('+');
const evidence = (heat: Record<string, number>): Projection => ({
  version: 'v',
  night: 2,
  watermark: 'w',
  audience: [],
  edges: [],
  controversies: Object.entries(heat).map(([subject, h]) => ({
    id: 'controversy:' + subject,
    subject,
    support: h,
    oppose: h,
    heat: h,
  })),
  comparisons: [],
  acts: [],
});

void test('evidence breaks a near tie, by a tenth at most, and says how', () => {
  const r = ranking(['a+b', 0.6], ['c+d', 0.58], ['e+f', 0.56], ['g+h', 0.4]);
  assert.deepEqual(lean(r, 'a+b', true, seatsOf, evidence({ d: 1, f: 0.4 })), {
    baseline: 'a+b',
    selected: 'c+d',
    why: 'changed',
    pool: [
      { id: 'a+b', base: 0.6, difference: 0, reason: 'uncontested' },
      { id: 'c+d', base: 0.58, difference: 0.1, reason: 'controversy:d' },
      { id: 'e+f', base: 0.56, difference: 0.04, reason: 'controversy:f' },
    ],
  });
  // Too little of it leaves the mechanical pick, and so does an equal sum.
  for (const heat of [0.1, 0.2])
    assert.equal(
      lean(r, 'a+b', true, seatsOf, evidence({ d: heat })).selected,
      'a+b',
    );
  assert.equal(SOCIAL_CAP, 0.1);
  for (const heat of [0.3, 1, 5])
    for (const l of lean(r, 'a+b', true, seatsOf, evidence({ d: heat })).pool)
      assert.ok(l.difference >= 0 && l.difference <= SOCIAL_CAP);
});

void test('the hottest seat rescues no clue that was not close', () => {
  const r = ranking(['a+b', 0.6], ['c+d', 0.56], ['e+f', 0.549]);
  const l = lean(r, 'a+b', true, seatsOf, evidence({ e: 1 }));
  assert.equal(l.selected, 'a+b');
  assert.equal(l.why, 'kept');
  assert.deepEqual(
    l.pool.map((x) => x.id),
    ['a+b', 'c+d'],
  );
});

void test('a story thread that had its share draws nothing more', () => {
  for (const reason of ['thread-spent', 'thread-budget', 'thread-limit']) {
    const l = lean(
      ranking(['a+b', 0.6], ['c+d', 0.6, reason]),
      'a+b',
      true,
      seatsOf,
      evidence({ c: 1 }),
    );
    assert.equal(l.selected, 'a+b');
    assert.deepEqual(l.pool[1], {
      id: 'c+d',
      base: 0.6,
      difference: 0,
      reason: 'thread-spent',
    });
  }
});

void test('without evidence, options or budget the mechanics decide alone', () => {
  const r = ranking(['a+b', 0.6], ['c+d', 0.6]);
  const hot = evidence({ c: 1 });
  const kept = (why: string, l: ReturnType<typeof lean>, pick: string | null) =>
    assert.deepEqual(l, { baseline: pick, selected: pick, why, pool: [] });
  kept('no-evidence', lean(r, 'a+b', true, seatsOf, null), 'a+b');
  kept('no-evidence', lean(r, 'a+b', true, seatsOf, evidence({})), 'a+b');
  kept('no-options', lean(ranking(), null, true, seatsOf, hot), null);
  // The budget is spent: the neutral pick stands, whichever it was.
  kept('no-budget', lean(r, 'c+d', false, seatsOf, hot), 'c+d');
  kept(
    'no-close-call',
    lean(ranking(['a+b', 0.6], ['c+d', 0.5]), 'a+b', true, seatsOf, hot),
    'a+b',
  );
});
