import test from 'node:test';
import assert from 'node:assert/strict';
import { clueOptions } from '../lib/game/storyteller/clues.ts';
import type { ClueCandidate } from '../lib/game/storyteller/clues.ts';
import {
  commitProposal,
  directorAfterReload,
  enableAutomatic,
  propose,
  type DirectorState,
  type Proposal,
} from '../lib/game/storyteller/director.ts';
import type { StoredFact } from '../lib/game/storyteller/facts.ts';
import {
  lanternsFixture,
  organizedLanterns,
} from '../lib/game/storyteller/fixture.ts';
import {
  categoryOf,
  opportunityReport,
  type Opportunity,
} from '../lib/game/storyteller/opportunities.ts';
import {
  modeAfter,
  PACING_SETTINGS,
  readTension,
  signsOf,
  type Mode,
  type TableSigns,
  type Tension,
} from '../lib/game/storyteller/pacing.ts';
import {
  POLICIES,
  POLICY_VERSION,
  rankClues,
  WEIGHTS,
} from '../lib/game/storyteller/score.ts';
import type { Game } from '../lib/game/types.ts';
import { EVIL, GOOD, play } from './director-play.ts';
import { FakeTable } from './director-table.ts';

const S = PACING_SETTINGS;

// A controlled pool for the Teacher on seat 3. The Detective on seat 5 was
// told Yes about seats 2 and 4 because seat 2 is the designated Villager,
// so seat 2 has an open red herring; the Librarian on seat 1 was told
// seats 4 and 6 hold the Carpenter. One option places seat 2's real role
// (a clarification), the other names the Carpenter on seats 6 and 7 (a new
// comparison with the Librarian). Everything else about the two is equal.
const FACTS: StoredFact[] = [
  {
    id: 'lib',
    night: 1,
    ability: 'hoflibrarian',
    recipient: 's1',
    seats: ['s4', 's6'],
    role: 'carpenter',
    sound: true,
    chosen: true,
    truth: { s4: 'drifter', s6: 'carpenter' },
    rev: 1,
  },
  {
    id: 'det',
    night: 1,
    ability: 'detective',
    recipient: 's5',
    seats: ['s2', 's4'],
    answer: 'Yes',
    sound: true,
    chosen: false,
    mistaken: [{ seat: 's2', role: 'watchman', via: 'designated' }],
    truth: { s2: 'watchman', s4: 'drifter' },
    rev: 2,
  },
];
const candidate = (seats: [string, string], role: string): ClueCandidate => ({
  id: `teacher:s3/${seats.join('+')}/${role}`,
  task: 'teacher:s3',
  ability: 'teacher',
  recipient: 's3',
  proposition: { kind: 'oneOf', seats, role },
  fields: { reveal: role },
  impact: 'information',
});
const CLARIFY = candidate(['s2', 's4'], 'watchman');
const COMPARE = candidate(['s6', 's7'], 'carpenter');
const OPTIONS = {
  task: 'teacher:s3',
  candidates: [CLARIFY, COMPARE],
  digest: 'controlled',
};
const rank = (mode?: Mode, spent?: Record<string, number>) =>
  rankClues({
    options: OPTIONS,
    facts: FACTS,
    seed: 'pacing',
    recipientAlive: true,
    at: { cycle: 2 },
    ...(mode && { mode }),
    ...(spent && { spent }),
  });

// Night-by-night public signs of an eight-seat table.
const signs = (
  living: number,
  ballots: TableSigns['ballots'] = [],
  open = 0,
): TableSigns => ({ seated: 8, living, ballots, open, limit: 2 });
const history = (nights: TableSigns[]) => {
  let t: Tension | undefined;
  for (const [i, s] of nights.entries()) t = readTension(s, i + 1, t, S);
  return t!;
};

void test('the same pool favors a new comparison in buildup and a clarification in relief', () => {
  // Both options are legal, and they differ only in how they connect.
  const steady = rank();
  const [a, b] = [CLARIFY.id, COMPARE.id].map((id) =>
    steady.ranked.find((c) => c.id === id)!,
  );
  assert.equal(a.features.connection.reason, 'develops-thread');
  assert.equal(b.features.connection.reason, 'opens-comparison');
  for (const f of ['deduction', 'opportunity', 'variety'] as const)
    assert.deepEqual(a.features[f], b.features[f]);
  assert.deepEqual(a.penalty, b.penalty);
  // A quiet table: nobody lost, no ballot, one thread open.
  const quiet = history([signs(8), signs(8, [], 1)]);
  assert.equal(quiet.mode, 'buildup');
  // A volatile one: three lost with a tied ballot, then two more.
  const volatile = history([
    signs(8),
    signs(5, [{ count: 4, threshold: 4 }], 2),
    signs(3, [{ count: 2, threshold: 2 }], 2),
  ]);
  assert.equal(volatile.mode, 'relief');
  assert.equal(steady.selected, CLARIFY.id);
  const buildup = rank(quiet.mode);
  const relief = rank(volatile.mode);
  assert.equal(buildup.selected, COMPARE.id);
  assert.equal(relief.selected, CLARIFY.id);
  assert.deepEqual(buildup.ranked.map((c) => c.features.pacing.reason).sort(), [
    'buildup-holds-answer',
    'buildup-new-question',
  ]);
  // The pool, and so the neutral pick, is the same whatever the mood.
  assert.equal(buildup.options, relief.options);
  assert.equal(buildup.neutral, relief.neutral);
  assert.notEqual(buildup.inputs, relief.inputs);
});

void test('a level hovering at a threshold cannot switch modes back and forth', () => {
  const changes = (levels: number[]) => {
    let m = { mode: 'steady' as Mode, since: 0 };
    const seen: Mode[] = [];
    levels.forEach((level, i) => {
      m = modeAfter(m, level, i + 2, S);
      seen.push(m.mode);
    });
    return {
      seen,
      changes: seen.filter((x, i) => i > 0 && x !== seen[i - 1]).length,
    };
  };
  // Around the buildup threshold: entered once, kept inside the buffer.
  const low = changes([0.39, 0.41, 0.38, 0.44, 0.39, 0.42, 0.37, 0.45]);
  assert.equal(low.seen[0], 'buildup');
  assert.equal(low.changes, 0);
  // Around the relief threshold.
  const high = changes([0.76, 0.74, 0.77, 0.7, 0.76, 0.73]);
  assert.equal(high.seen[0], 'relief');
  assert.equal(high.changes, 0);
  // Leaving needs the whole buffer, and a new mode is kept for a cycle.
  assert.deepEqual(changes([0.38, 0.5, 0.5, 0.9, 0.9, 0.3]).seen, [
    'buildup',
    'buildup',
    'steady',
    'steady',
    'relief',
    'relief',
  ]);
  // From raw readings: noise around the threshold moves the smoothed
  // level by less, and the mode changes at most once.
  let t: Tension | undefined;
  const modes: Mode[] = [];
  for (let night = 1; night <= 12; night++) {
    t = readTension(signs(8, [], night % 2 ? 0 : 2), night, t, S);
    modes.push(t.mode);
  }
  assert.ok(
    modes.filter((m, i) => i > 0 && m !== modes[i - 1]).length <= 1,
    modes.join(' '),
  );
});

void test('tension is read from public signs only, once a night', () => {
  const g = lanternsFixture();
  const before = signsOf(g, { open: 0, limit: 2 });
  // A hidden death and anyone's role change nothing until the table sees it.
  const quietly = structuredClone(g);
  quietly.players[0].alive = false;
  quietly.players[1].role = 'monster';
  assert.deepEqual(signsOf(quietly, { open: 0, limit: 2 }), before);
  quietly.players[0].publicAlive = false;
  assert.equal(signsOf(quietly, { open: 0, limit: 2 }).living, 7);
  // The first night is steady in the middle, whatever has been seen.
  const first = readTension(
    signs(3, [{ count: 2, threshold: 2 }], 2),
    1,
    undefined,
    S,
  );
  assert.deepEqual([first.level, first.mode, first.since], [0.5, 'steady', 0]);
});

void test('a round pins its policy settings and scores with its own copy', () => {
  const g = organizedLanterns();
  const d = enableAutomatic(g, 'pinned');
  assert.deepEqual(d.tuning, POLICIES[POLICY_VERSION]);
  assert.notEqual(d.tuning, POLICIES[POLICY_VERSION]);
  assert.deepEqual(d.story, { left: d.tuning!.budget!.round, threads: {} });
  // The round's copy, not the release's, is what scores.
  const tuning = structuredClone(d.tuning!);
  tuning.weights = { ...WEIGHTS, connection: 0, deduction: 0.6 };
  const own = rankClues({
    options: OPTIONS,
    facts: FACTS,
    seed: 'pacing',
    recipientAlive: true,
    at: { cycle: 2 },
    tuning,
  });
  assert.notDeepEqual(
    own.ranked.map((c) => c.score),
    rank().ranked.map((c) => c.score),
  );
  // A scoring-off round pins nothing and records nothing.
  const neutral = enableAutomatic(organizedLanterns(), 'pinned', false);
  assert.equal(neutral.tuning, undefined);
  assert.equal(neutral.story, undefined);
  assert.equal(neutral.opportunities, undefined);
  // A spent thread is worth no more than one offered a clue this cycle.
  const thread = rank().ranked.find((c) => c.id === CLARIFY.id)!.thread!;
  const spent = rank(undefined, { [thread]: d.tuning!.budget!.thread });
  assert.equal(
    spent.ranked.find((c) => c.id === CLARIFY.id)!.features.connection.reason,
    'thread-budget',
  );
  assert.equal(spent.selected, COMPARE.id);
});

// Every server step of a played game, with what it was worked out from.
async function steps(seed: string, script = GOOD) {
  const table = FakeTable.automatic(seed);
  await play(table, script);
  return {
    table,
    steps: table.events.flatMap((e) => (e.kind === 'step' ? [e] : [])),
  };
}
const isClue = (task: string) => /^(hoflibrarian|teacher):/.test(task);
const stepOf = (p: ReturnType<typeof propose>) => {
  assert.ok(p && 'step' in p, JSON.stringify(p));
  return p as Proposal;
};

void test('a reload gives back the story budget of the turns it threw away and drops a later night’s tension', () => {
  const g = organizedLanterns();
  const d = enableAutomatic(g, 'pinned');
  const receipt = (key: string, revision: number) => ({
    id: key,
    key,
    policy: d.policy,
    revision,
    budget: d.budget,
    effect: 'night-task' as const,
  });
  const choice = (key: string, thread?: string) => ({
    key,
    category: 'first-night' as const,
    role: 'hoflibrarian',
    available: true,
    eligible: true,
    changed: true,
    delivered: true,
    link: 'develops-thread',
    ...(thread && { thread }),
    fact: key,
  });
  const read = (cycle: number) => ({
    cycle,
    inputs: { progress: 0, ballots: 0, losses: 0, threads: 0 },
    raw: 0,
    level: 0,
    mode: 'steady' as const,
    since: 0,
    living: 8,
  });
  const before: DirectorState = {
    ...d,
    receipts: [receipt('n1/a', 5), receipt('n2/b', 9), receipt('n2/c', 10)],
    opportunities: [choice('n1/a', 't1'), choice('n2/b', 't1'), choice('n2/c')],
    story: { left: d.story!.left - 3, threads: { t1: 2 } },
    tension: read(2),
  };
  const loaded = structuredClone(g);
  loaded.night = 1;
  const after = directorAfterReload(loaded, before, 6)!;
  assert.deepEqual(
    after.receipts.map((r) => r.key),
    ['n1/a'],
  );
  assert.deepEqual(
    after.opportunities!.map((o) => o.key),
    ['n1/a'],
  );
  assert.deepEqual(after.story, {
    left: d.tuning!.budget!.round - 1,
    threads: { t1: 1 },
  });
  assert.equal(after.tension, undefined);
  // Back to the same night, its reading stands; with nothing thrown away
  // nothing is counted again.
  loaded.night = 2;
  assert.deepEqual(directorAfterReload(loaded, before, 6)!.tension, read(2));
  const all = directorAfterReload(loaded, before, undefined)!;
  assert.deepEqual(all.story, before.story);
  assert.deepEqual(all.opportunities, before.opportunities);
});

void test('with the story budget spent a clue is still given, by the neutral pick', async () => {
  // The first seed whose Teacher clue the policy changes.
  let found: { before: Game; director: DirectorState; now: number } | null =
    null;
  for (let i = 0; !found && i < 40; i++) {
    const { steps: all } = await steps('budget-' + i);
    const e = all.find(
      (x) => x.step.kind === 'night-task' && x.step.task.startsWith('teacher:'),
    )!;
    if (stepOf(propose(e.before, e.director, 1, e.now)).opportunity?.changed)
      found = e;
  }
  assert.ok(found);
  const { before, director, now } = found;
  const scored = stepOf(propose(before, director, 1, now));
  const spent: DirectorState = {
    ...director,
    story: { ...director.story!, left: 0 },
  };
  const neutral = stepOf(propose(before, spent, 1, now));
  const options = clueOptions(before, 'teacher:s3');
  const ids = options.candidates.map((c) => c.id);
  // Both give one legal clue for the same task; the spent one is the
  // neutral pick and spends nothing.
  for (const p of [scored, neutral]) {
    assert.equal(p.step.kind, 'night-task');
    assert.ok(p.step.kind === 'night-task' && p.step.fields.reveal);
    assert.ok(p.fact);
  }
  assert.notDeepEqual(scored.step, neutral.step);
  assert.ok(ids.length > 1);
  assert.equal(neutral.opportunity!.changed, false);
  assert.equal(neutral.opportunity!.eligible, false);
  const charged = commitProposal(before, director, scored, 1, now);
  assert.ok('director' in charged);
  assert.equal(charged.director.story!.left, director.story!.left - 1);
  const free = commitProposal(before, spent, neutral, 1, now);
  assert.ok('director' in free);
  assert.equal(free.director.story!.left, 0);
  assert.equal(free.director.opportunities!.at(-1)!.fact, neutral.fact!.id);
});

void test('wins, deaths and impairment do not change with the tension mode or the budget', async () => {
  const variants = (d: DirectorState, g: Game): DirectorState[] => [
    ...(['buildup', 'steady', 'relief'] as const).map((mode) => ({
      ...d,
      tension: {
        ...(d.tension ?? readTension(signs(8), 1, undefined, S)),
        cycle: Math.max(1, g.night),
        mode,
      },
    })),
    { ...d, story: { left: 0, threads: {} } },
    {
      ...d,
      tuning: {
        ...d.tuning!,
        pacing: { ...S, buildup: 0.9, relief: 0.95, dwell: 0 },
      },
      tension: undefined,
    },
  ];
  for (const script of [GOOD, EVIL])
    for (const seed of ['invariant-1', 'invariant-2']) {
      const { table, steps: all } = await steps(seed, script);
      assert.equal(table.game.phase, 'ended');
      assert.ok(all.length > 10);
      for (const e of all)
        for (const v of variants(e.director, e.before)) {
          const p = stepOf(propose(e.before, v, 1, e.now));
          if (e.step.kind === 'night-task' && isClue(e.step.task)) {
            // Only which truthful clue is given may differ.
            assert.equal(p.step.kind, 'night-task');
            assert.ok(p.step.kind === 'night-task' && p.step.fields.reveal);
            continue;
          }
          assert.deepEqual(p.step, e.step);
        }
      // The same game played with every pick neutral ends the same way.
      const neutral = FakeTable.automatic(seed);
      neutral.meta.director = {
        ...neutral.meta.director!,
        story: { left: 0, threads: {} },
      };
      await play(neutral, script);
      assert.equal(neutral.game.winner, table.game.winner);
      const fates = (g: Game) =>
        g.players.map((p) => [
          p.id,
          p.alive,
          p.nightDeath,
          p.feared,
          p.poisoned,
        ]);
      assert.deepEqual(fates(neutral.game), fates(table.game));
    }
});

void test('each scored clue choice is recorded by when it was made and what it could do', async () => {
  const { table } = await steps('record-0');
  const record = table.record;
  const o = record.opportunities!;
  // The Librarian and the Teacher each made one first-night choice.
  assert.deepEqual(
    o.map((x) => [x.category, x.role]),
    [
      ['first-night', 'hoflibrarian'],
      ['first-night', 'teacher'],
    ],
  );
  for (const x of o) {
    assert.ok(record.facts.some((f) => f.id === x.fact));
    if (x.eligible) assert.ok(x.available);
    if (x.delivered) assert.ok(x.available);
    assert.equal(x.mode, 'steady');
  }
  // When a choice is made: the first night, a later one, or a refresh.
  const g = lanternsFixture();
  assert.equal(categoryOf(g, 'teacher'), 'first-night');
  g.night = 3;
  assert.equal(categoryOf(g, 'teacher'), 'post-discussion');
  g.rite = { ...g.rite, infoNight: 3 } as Game['rite'];
  assert.equal(categoryOf(g, 'teacher'), 'refresh');
});

void test('the report splits choices by when, role and script and reports a quiet game as quiet', () => {
  const choice = (
    category: Opportunity['category'],
    role: string,
    available: boolean,
  ): Opportunity => ({
    key: `${category}/${role}`,
    category,
    role,
    available,
    eligible: available,
    changed: available,
    delivered: available,
    link: available ? 'opens-comparison' : 'unrelated',
    fact: `${category}-${role}`,
    mode: 'steady',
  });
  const game = (setup: string, script: string, o: Opportunity[]) => ({
    setup,
    script,
    game: { ...lanternsFixture(), script } as Game,
    opportunities: o,
    facts: [],
    budget: 6,
  });
  const page = opportunityReport([
    game('busy', 'horrors', [
      choice('first-night', 'teacher', true),
      choice('post-discussion', 'teacher', true),
      choice('refresh', 'hoflibrarian', false),
    ]),
    // No Librarian or Teacher was dealt: no choice and nothing made up.
    game('quiet', 'horrors', []),
    game('plus', 'horrorsPlus', [choice('first-night', 'teacher', false)]),
  ]);
  assert.match(
    page,
    /## Horrors of Fearville\n\n2 games; 1 with no available choice\./,
  );
  assert.match(
    page,
    /## Horrors of Fearville Plus\n\n1 games; 1 with no available choice\./,
  );
  assert.match(
    page,
    /\| first-night \| Teacher \| 1 \| 1 \| 1 \| 1 \| 1 \| 0 \|/,
  );
  assert.match(
    page,
    /\| post-discussion \| Teacher \| 1 \| 1 \| 1 \| 1 \| 1 \| 0 \|/,
  );
  assert.match(
    page,
    /\| refresh \| Librarian \| 1 \| 0 \| 0 \| 0 \| 0 \| 0 \|/,
  );
  assert.match(page, /\| `quiet` \| 1 \| 1 \|/);
  assert.doesNotMatch(page, /`busy`/);
});
