import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execute, tasks } from '../lib/game/engine.ts';
import type { Game } from '../lib/game/types.ts';
import {
  clueOptions,
  previewClue,
  propositionText,
  teacherRefusal,
} from '../lib/game/storyteller/clues.ts';
import {
  canonicalFacts,
  deriveThreads,
  type DeliveredFact,
} from '../lib/game/storyteller/facts.ts';
import { seatId } from '../lib/game/storyteller/fixture.ts';
import {
  LAB_FIXTURES,
  LAB_SEED,
  LIBRARIAN,
  TEACHER,
  labRanking,
  labReport,
  type LabCase,
} from '../lib/game/storyteller/lab.ts';
import {
  POLICY_VERSION,
  WEIGHTS,
  closeCalls,
  neutralPick,
  rankClues,
  rankFor,
} from '../lib/game/storyteller/score.ts';

const host = { id: 'host', host: true };
const build = (name: string): LabCase => {
  const f = LAB_FIXTURES.find((x) => x.name === name);
  assert.ok(f, 'missing replay ' + name);
  return f.build();
};
const ranked = (name: string) => labRanking(build(name));
const WATCHMAN = `${TEACHER}/s2+s4/watchman`;
const DRIFTER = `${TEACHER}/s2+s4/drifter`;
const scoreOf = (name: string, id: string) =>
  ranked(name).ranked.find((c) => c.id === id)!.score;
const reasonOf = (name: string, id: string, feature: keyof typeof WEIGHTS) =>
  ranked(name).ranked.find((c) => c.id === id)!.features[feature].reason;

void test('the named replays cover every situation the comparison needs', () => {
  const names = LAB_FIXTURES.map((f) => f.name);
  assert.equal(new Set(names).size, names.length);
  assert.ok(names.length >= 12);
  for (const name of [
    'overlap',
    'disjoint',
    'detective-pair-mistaken',
    'detective-pair-clear',
    'horror-in-pair',
    'impaired-recipient',
    'impaired-source',
    'unavailable-recipient',
    'repeated-targets',
    'no-thread',
    'sleeping-roles',
    'duplicate-inputs',
    'stable-replay',
    'changed-private-notes',
    'unshared-clue',
    'shared-clue',
  ])
    assert.ok(names.includes(name), name);
  for (const f of LAB_FIXTURES) {
    const c = f.build();
    assert.ok(f.shows.length > 20);
    // Only made-up seats: no replay carries a real player or table.
    assert.ok(c.g.players.every((p) => /^s[1-8]$/.test(p.id)));
    const r = labRanking(c);
    assert.equal(r.policy, POLICY_VERSION);
    assert.equal(r.ranked.length, clueOptions(c.g, c.task).candidates.length);
  }
});

void test('the weights and the worked example give the published scores', () => {
  const sum = Object.values(WEIGHTS).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9);
  assert.equal(scoreOf('overlap', WATCHMAN), 0.685);
  assert.equal(scoreOf('overlap', DRIFTER), 0.495);
  assert.equal(scoreOf('disjoint', WATCHMAN), 0.475);
  assert.equal(scoreOf('disjoint', DRIFTER), 0.495);
  for (const r of LAB_FIXTURES.map((f) => labRanking(f.build())))
    for (const c of r.ranked) {
      assert.ok(c.score >= 0 && c.score <= 1);
      for (const f of Object.values(c.features)) {
        assert.ok(f.value >= 0 && f.value <= 1);
        assert.ok(f.reason);
      }
    }
});

void test('the Teacher ranking reverses when the earlier Librarian clue changes, and only then', () => {
  const a = ranked('overlap');
  const b = ranked('disjoint');
  assert.equal(a.selected, WATCHMAN);
  assert.equal(b.selected, DRIFTER);
  assert.equal(reasonOf('overlap', WATCHMAN, 'connection'), 'opens-comparison');
  assert.equal(reasonOf('disjoint', WATCHMAN, 'connection'), 'unrelated');
  // The neutral pick sees the same legal options and ignores the story.
  assert.equal(a.options, b.options);
  assert.deepEqual(
    a.ranked.map((c) => c.id).sort(),
    b.ranked.map((c) => c.id).sort(),
  );
  assert.equal(a.neutral, b.neutral);
  assert.equal(a.neutral, neutralPick([DRIFTER, WATCHMAN], LAB_SEED, TEACHER));
  // Another seed can pick the other option: the seed alone decides.
  const picks = Array.from({ length: 20 }, (_, i) =>
    neutralPick([DRIFTER, WATCHMAN], 'seed-' + i, TEACHER),
  );
  assert.deepEqual(new Set(picks), new Set([DRIFTER, WATCHMAN]));
  // Private notebooks and Storyteller notes are not inputs.
  const notes = ranked('changed-private-notes');
  assert.deepEqual(notes, a);
});

void test('with nothing told yet the policy pick is the neutral pick', () => {
  const r = ranked('no-thread');
  assert.equal(r.ranked.length, 24);
  assert.equal(new Set(r.ranked.map((c) => c.score)).size, 1);
  assert.equal(r.selected, r.neutral);
  assert.equal(closeCalls(r).length, 24);
  assert.ok(
    r.ranked.every((c) => c.features.connection.reason === 'no-prior-evidence'),
  );
});

void test('every scored clue is true by the ordinary rules, whatever thread it would fit', () => {
  for (const f of LAB_FIXTURES) {
    const c = f.build();
    const { candidates } = clueOptions(c.g, c.task);
    for (const x of candidates) {
      const copy = structuredClone(c.g);
      const preview = previewClue(c.g, x, 1e9);
      execute(
        copy,
        host,
        { action: 'night', task: x.task, night: copy.night, ...x.fields },
        1e9,
      );
      assert.equal(copy.messages.at(-1)!.text, preview.text);
      assert.equal(preview.text, propositionText(c.g, x));
    }
  }
  // The options do not depend on what has been told: the same task has the
  // same options under a mistaken Yes, a right Yes and a No.
  const digests = [
    'detective-pair-mistaken',
    'horror-in-pair',
    'repeated-targets',
  ].map((name) => ranked(name).options);
  assert.equal(new Set(digests).size, 1);
  // A role nobody beside the Teacher was dealt is refused, thread or not.
  const { g } = build('overlap');
  const teacher = g.players.find((p) => p.id === seatId(3))!;
  assert.equal(teacherRefusal(g, teacher, 'carpenter'), 'no-holder');
  assert.equal(teacherRefusal(g, teacher, 'nothing'), 'wrong-role-type');
  assert.throws(() =>
    execute(
      structuredClone(g),
      host,
      { action: 'night', task: TEACHER, night: 1, reveal: 'carpenter' },
      1e9,
    ),
  );
});

void test('the Sinful Villager matters only after a working Detective was wrongly told Yes', () => {
  const lifted = (name: string) =>
    ranked(name).ranked.filter(
      (c) => c.features.connection.reason === 'develops-thread',
    );
  // No Detective answer yet: the Sinful seat is not tracked at all.
  for (const name of ['overlap', 'disjoint', 'no-thread', 'unshared-clue'])
    assert.equal(lifted(name).length, 0, name);
  // Yes about seats 2 and 4, neither a Horror: clues placing seat 2's
  // real role speak to it.
  const mistaken = lifted('detective-pair-mistaken');
  assert.ok(mistaken.length > 0);
  for (const c of mistaken)
    assert.match(c.id, /s2\+.*\/watchman$|\+s2\/watchman$/);
  assert.match(ranked('detective-pair-mistaken').selected!, /watchman$/);
  // A No, and a Yes with the Monster in the pair, open nothing.
  assert.equal(lifted('detective-pair-clear').length, 0);
  assert.equal(lifted('horror-in-pair').length, 0);
  const yes = build('horror-in-pair').facts.find(
    (f) => f.ability === 'detective',
  )!;
  assert.equal(yes.answer, 'Yes');
  assert.deepEqual(yes.mistaken, []);
  // An impaired Detective's answer is not evidence.
  const fact = build('detective-pair-mistaken').facts.find(
    (f) => f.ability === 'detective',
  )!;
  assert.deepEqual(fact.mistaken, [
    { seat: 's2', role: 'watchman', via: 'designated' },
  ]);
  assert.equal(deriveThreads([fact]).length, 1);
  assert.equal(deriveThreads([{ ...fact, sound: false }]).length, 0);
  assert.equal(deriveThreads([{ ...fact, answer: 'No' }]).length, 0);
});

void test('a clue another player kept private is still new to its recipient', () => {
  assert.equal(
    reasonOf('unshared-clue', WATCHMAN, 'deduction'),
    'clears-a-villager',
  );
  assert.equal(ranked('unshared-clue').selected, WATCHMAN);
  assert.equal(
    reasonOf('shared-clue', WATCHMAN, 'deduction'),
    'already-public',
  );
  assert.equal(ranked('shared-clue').selected, DRIFTER);
  // A clue given to an impaired role is not evidence for a connection.
  assert.equal(
    reasonOf('impaired-source', WATCHMAN, 'connection'),
    'no-prior-evidence',
  );
  // A seat named in two earlier clues costs a penalty the third time.
  const repeated = ranked('repeated-targets').ranked;
  for (const c of repeated)
    assert.equal(
      c.penalty.reason,
      c.id.includes('s2') ? 'repeated-targets' : 'none',
      c.id,
    );
});

void test('sleeping, impaired and absent roles add no clue task and nothing to rank', () => {
  const asleep = build('sleeping-roles');
  assert.equal(asleep.g.night, 2);
  assert.ok(
    !tasks(asleep.g).some((t) => ['hoflibrarian', 'teacher'].includes(t.role)),
  );
  for (const task of [LIBRARIAN, TEACHER]) {
    const r = rankFor(asleep.g, task, asleep.facts, LAB_SEED);
    assert.equal(r.refused, 'no-task');
    assert.deepEqual([r.selected, r.neutral, r.ranked], [null, null, []]);
  }
  const feared = ranked('impaired-recipient');
  assert.equal(feared.refused, 'impaired');
  assert.equal(feared.selected, null);
  const gone = build('unavailable-recipient');
  assert.ok(!tasks(gone.g).some((t) => t.role === 'teacher'));
  assert.equal(
    rankFor(gone.g, TEACHER, gone.facts, LAB_SEED).refused,
    'no-task',
  );
  const left = labRanking(gone);
  assert.equal(left.ranked.length, 15);
  assert.ok(left.ranked.every((c) => !c.id.includes('s3')));
});

void test('the same inputs give the same pick, features, digest and reasons', () => {
  const first = ranked('overlap');
  assert.deepEqual(ranked('overlap'), first);
  assert.deepEqual(ranked('duplicate-inputs'), first);
  assert.deepEqual(ranked('stable-replay'), first);
  assert.match(first.inputs, /^[0-9a-f]{16}$/);
  // Any change to what was told, the seed or the options changes the digest.
  const c = build('overlap');
  const again = (facts: DeliveredFact[], seed = LAB_SEED) =>
    rankFor(c.g, c.task, facts, seed).inputs;
  assert.equal(again(c.facts), first.inputs);
  assert.notEqual(again([]), first.inputs);
  assert.notEqual(again([{ ...c.facts[0], shared: true }]), first.inputs);
  assert.notEqual(again(c.facts, 'another-seed'), first.inputs);
  assert.notEqual(
    ranked('unavailable-recipient').inputs,
    ranked('no-thread').inputs,
  );
  assert.deepEqual(
    canonicalFacts([...c.facts, ...c.facts].reverse()),
    canonicalFacts(c.facts),
  );
});

void test('ranking beside a game writes nothing and draws nothing', (t) => {
  const uuid = t.mock.method(crypto, 'randomUUID');
  const random = t.mock.method(Math, 'random');
  for (const f of LAB_FIXTURES) {
    const c = f.build();
    const drawn = uuid.mock.callCount() + random.mock.callCount();
    const before: Game = structuredClone(c.g);
    const facts = structuredClone(c.facts);
    const r = rankFor(c.g, c.task, c.facts, LAB_SEED);
    rankClues({
      options: clueOptions(c.g, c.task),
      facts: c.facts,
      seed: LAB_SEED,
      recipientAlive: true,
    });
    // No message, state, history or progress: the game is untouched.
    assert.deepEqual(c.g, before, f.name);
    assert.deepEqual(c.facts, facts, f.name);
    assert.equal(uuid.mock.callCount() + random.mock.callCount(), drawn);
    assert.equal(r.task, c.task);
  }
});

void test('the committed comparison report is what the replays produce', () => {
  const page = readFileSync(
    new URL('../docs/storyteller-clue-lab.md', import.meta.url),
    'utf8',
  );
  assert.equal(page, labReport());
  assert.match(
    page,
    /`overlap` picks `s2\+s4\/watchman`, `disjoint` picks `s2\+s4\/drifter`/,
  );
  // Made-up seat ids only: no names of the replay's seats appear.
  assert.doesNotMatch(page, /Seat \d|Guest \d/);
});
