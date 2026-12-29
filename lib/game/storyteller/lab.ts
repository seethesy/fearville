// The clue comparison: named replays of the Lanterns example that show what
// the scoring policy picks, what a neutral pick would have been and why.
// Offline and test data only. Every replay is built in memory with made-up
// seat ids and thrown away; ranking one writes nothing anywhere.
import { execute, nightChoiceTask, tasks } from '../engine.ts';
import { detectiveAnswer } from '../hof.ts';
import { removeMember } from '../membership.ts';
import { DEFAULT_CONFIG } from '../../rite/types.ts';
import type { Game } from '../types.ts';
import {
  clueOptions,
  librarianRefusal,
  teacherRefusal,
  type ClueCandidate,
} from './clues.ts';
import { clueFact, detectiveFact, type DeliveredFact } from './facts.ts';
import { lanternsFixture, seatId } from './fixture.ts';
import { closeCalls, POLICY_VERSION, rankFor, type Ranking } from './score.ts';

const HOST = { id: 'host', host: true };
/** Every replay ranks with this seed, so runs can be compared. */
export const LAB_SEED = 'clue-lab';
export const LIBRARIAN = 'hoflibrarian:' + seatId(1);
export const TEACHER = 'teacher:' + seatId(3);
const DETECTIVE = 'detective:' + seatId(5);

export type LabCase = { g: Game; task: string; facts: DeliveredFact[] };
export type LabFixture = {
  name: string;
  /** What the replay is there to show. */
  shows: string;
  build: () => LabCase;
};

// One replay in progress: the game, the facts delivered so far and its clock.
type Replay = { g: Game; facts: DeliveredFact[]; now: number };
const start = (): Replay => ({ g: lanternsFixture(), facts: [], now: 2 });
const seat = (r: Replay, n: number) =>
  r.g.players.find((p) => p.id === seatId(n))!;

/** The Detective picks a pair while tonight's choices are still open. */
function ask(r: Replay, a: number, b: number) {
  const task = nightChoiceTask(r.g, seatId(5));
  execute(
    r.g,
    { id: seatId(5), host: false },
    {
      action: 'nightChoice',
      task: DETECTIVE,
      round: task?.round,
      target: seatId(a),
      target2: seatId(b),
    },
    r.now++,
  );
}
/** Resolves night tasks in order, stopping before `key` (or at the end). */
function resolveTo(r: Replay, key?: string) {
  r.now = Math.max(r.now, (r.g.nightChoiceDeadline ?? 0) + 1);
  for (;;) {
    const task = tasks(r.g).find((t) => !t.done);
    if (!task || task.key === key) return;
    // A clue nobody asked for in this replay: the first option in id order.
    const clue = clueOptions(r.g, task.key).candidates[0];
    if (clue) {
      deliver(r, clue);
      continue;
    }
    const choice = r.g.nightChoices?.[task.key];
    const fields = choice
      ? { target: choice.target, target2: choice.target2, choiceId: choice.id }
      : task.role === 'detective'
        ? { target: seatId(4), target2: seatId(6) }
        : // The Succubus always visits the Drifter; no clue reads it.
          task.role === 'succubus'
          ? { target: seatId(4) }
          : {};
    if (task.role === 'detective') {
      const [a, b] = [fields.target, fields.target2].map((id) =>
        r.g.players.find((p) => p.id === id)!,
      );
      const me = r.g.players.find((p) => p.id === task.player)!;
      r.facts.push(detectiveFact(r.g, me, a, b, detectiveAnswer(r.g, a, b)));
    }
    execute(
      r.g,
      HOST,
      { action: 'night', task: task.key, night: r.g.night, ...fields },
      r.now++,
    );
  }
}
/** Delivers one truthful clue through the ordinary night command. */
function give(r: Replay, key: string, seats: [number, number], role: string) {
  resolveTo(r, key);
  const pair = seats.map(seatId).sort().join('+');
  const id = `${key}/${pair}/${role}`;
  const c = clueOptions(r.g, key).candidates.find((x) => x.id === id);
  if (!c) throw Error('Not a truthful clue here: ' + id);
  deliver(r, c);
}
function deliver(r: Replay, c: ClueCandidate, override = false) {
  r.facts.push(clueFact(r.g, c));
  execute(
    r.g,
    HOST,
    {
      action: 'night',
      task: c.task,
      night: r.g.night,
      ...c.fields,
      ...(override && { override: true }),
    },
    r.now++,
  );
}
/**
 * Finishes the night and a day with no execution. `refresh` marks the next
 * night as one on which information roles learn again, as they do after a
 * finished Night Rite, so a clue can follow the Detective's answer.
 */
function nextNight(r: Replay, refresh: boolean) {
  resolveTo(r);
  const host = (action: string) => execute(r.g, HOST, { action }, r.now++);
  host('dawn');
  for (let i = 0; i < 3; i++) host('advance');
  if (refresh)
    r.g.rite = {
      config: { ...DEFAULT_CONFIG },
      seed: LAB_SEED,
      epoch: LAB_SEED,
      status: 'complete',
      plans: [],
      squads: [],
      resolvedNight: r.g.night,
      completedNight: r.g.night,
      infoNight: r.g.night + 1,
      rewardApplied: true,
    };
  host('finishDay');
  r.now = Math.max(r.now, (r.g.nightChoiceDeadline ?? 0) + 1);
}
const at = (r: Replay, task: string): LabCase => {
  resolveTo(r, task);
  return { g: r.g, task, facts: r.facts };
};

// The matched pair the comparison turns on: the same deal and the same
// Teacher, after two different Librarian clues.
function afterWatchmanClue() {
  const r = start();
  give(r, LIBRARIAN, [2, 6], 'watchman');
  return r;
}
function afterDetectiveClue() {
  const r = start();
  give(r, LIBRARIAN, [5, 6], 'detective');
  return r;
}
// A second night on which clues are given again, after a first night with
// both clues and one Detective question.
function secondNight(a: number, b: number, teacher = 'watchman') {
  const r = start();
  ask(r, a, b);
  give(r, LIBRARIAN, [2, 6], 'watchman');
  give(r, TEACHER, [2, 4], teacher);
  nextNight(r, true);
  return r;
}

export const LAB_FIXTURES: LabFixture[] = [
  {
    name: 'overlap',
    shows:
      'The Librarian was told seats 2 and 6 hold the Watchman. The Teacher’s Watchman clue shares seat 2, so two players can compare.',
    build: () => at(afterWatchmanClue(), TEACHER),
  },
  {
    name: 'disjoint',
    shows:
      'The Librarian was told seats 5 and 6 hold the Detective. Nothing connects it to the Teacher’s neighbors, so the connection is gone.',
    build: () => at(afterDetectiveClue(), TEACHER),
  },
  {
    name: 'no-thread',
    shows:
      'The first clue of the game: nothing has been told yet, so every option scores the same and the pick is the neutral one.',
    build: () => at(start(), LIBRARIAN),
  },
  {
    name: 'detective-pair-mistaken',
    shows:
      'The Detective asked about seats 2 and 4 and was told Yes because of the Sinful Villager. A later clue that places seat 2’s real role speaks to it.',
    build: () => at(secondNight(2, 4), LIBRARIAN),
  },
  {
    name: 'detective-pair-clear',
    shows:
      'The Detective asked about seats 6 and 7 and was told No. No seat is wrongly suspected, so no clue is lifted.',
    build: () => at(secondNight(6, 7, 'drifter'), LIBRARIAN),
  },
  {
    name: 'horror-in-pair',
    shows:
      'The Detective asked about seats 2 and 8 and was told Yes with the Monster in the pair. The answer is right, so there is nothing to clear.',
    build: () => at(secondNight(2, 8), LIBRARIAN),
  },
  {
    name: 'impaired-recipient',
    shows:
      'The Teacher is feared. Their answer is not bound to the truth, so no clue is listed or scored.',
    build: () => {
      const r = afterWatchmanClue();
      resolveTo(r, TEACHER);
      // Lanterns cannot fear a seat on the first night, so the replay sets it.
      seat(r, 3).feared = true;
      return at(r, TEACHER);
    },
  },
  {
    name: 'impaired-source',
    shows:
      'The Librarian was feared when told about seats 2 and 6. A clue given to an impaired role is not evidence, so the Teacher’s options see no connection.',
    build: () => {
      const r = start();
      resolveTo(r, LIBRARIAN);
      const c = clueOptions(r.g, LIBRARIAN).candidates.find(
        (x) => x.id === `${LIBRARIAN}/s2+s6/watchman`,
      )!;
      seat(r, 1).feared = true;
      deliver(r, c);
      return at(r, TEACHER);
    },
  },
  {
    name: 'unavailable-recipient',
    shows:
      'The Teacher has left the table. They have no night task, and the Librarian’s options no longer include their seat.',
    build: () => {
      const r = start();
      removeMember(r.g, HOST, seatId(3), r.now++);
      return at(r, LIBRARIAN);
    },
  },
  {
    name: 'repeated-targets',
    shows:
      'Both first-night clues named seat 2. Naming it a third time costs a penalty.',
    build: () => at(secondNight(4, 6), LIBRARIAN),
  },
  {
    name: 'sleeping-roles',
    shows:
      'An ordinary second night: the Librarian and Teacher sleep, so there is no clue task and nothing to rank.',
    build: () => {
      const r = start();
      give(r, LIBRARIAN, [2, 6], 'watchman');
      give(r, TEACHER, [2, 4], 'watchman');
      nextNight(r, false);
      return { g: r.g, task: LIBRARIAN, facts: r.facts };
    },
  },
  {
    name: 'duplicate-inputs',
    shows:
      'The overlap replay with every fact supplied twice and in reverse order. The result is the same.',
    build: () => {
      const c = at(afterWatchmanClue(), TEACHER);
      return { ...c, facts: [...c.facts, ...c.facts].reverse() };
    },
  },
  {
    name: 'stable-replay',
    shows:
      'The overlap replay with other names and the seats and messages stored in another order. The result is the same.',
    build: () => {
      const c = at(afterWatchmanClue(), TEACHER);
      c.g.players.forEach((p, i) => (p.name = 'Guest ' + (8 - i)));
      c.g.players.reverse();
      c.g.messages.reverse();
      return c;
    },
  },
  {
    name: 'changed-private-notes',
    shows:
      'The overlap replay after players rewrote their private notebooks and the Storyteller’s notes. The result is the same.',
    build: () => {
      const c = at(afterWatchmanClue(), TEACHER);
      for (const p of c.g.players) p.notes = 'Probably lying.';
      c.g.notebooks = {
        [seatId(3)]: {
          roles: {},
          players: {
            [seatId(4)]: { role: 'monster', confidence: 'confirmed' },
          },
          text: 'I think seat 4 is the Monster.',
        },
      };
      return c;
    },
  },
  {
    name: 'unshared-clue',
    shows:
      'The Librarian was told seats 2 and 4 hold the Watchman and has kept it private. The same clue is still new to the Teacher.',
    build: () => {
      const r = start();
      give(r, LIBRARIAN, [2, 4], 'watchman');
      return at(r, TEACHER);
    },
  },
  {
    name: 'shared-clue',
    shows:
      'The same, after the Librarian made the clue public. Repeating it to the Teacher teaches nobody anything.',
    build: () => {
      const r = start();
      give(r, LIBRARIAN, [2, 4], 'watchman');
      r.facts[0].shared = true;
      return at(r, TEACHER);
    },
  },
];

export const labRanking = (c: LabCase) =>
  rankFor(c.g, c.task, c.facts, LAB_SEED);

// ---------------------------------------------------------------- report

const short = (task: string, id: string | null) =>
  id ? id.slice(task.length + 1) : 'none';
const fixed = (n: number) => n.toFixed(3);

function fixtureSection(f: LabFixture): string[] {
  const c = f.build();
  const r = labRanking(c);
  const out = [`### ${f.name}`, '', f.shows, ''];
  out.push(`- Task: \`${c.task}\` on night ${c.g.night}`);
  out.push(
    `- Facts already delivered: ${new Set(c.facts.map((x) => x.id)).size}`,
  );
  if (r.refused) {
    out.push(`- Legal options: none (\`${r.refused}\`)`);
    out.push('- Neutral pick: none');
    out.push('- Policy pick: none');
    return [...out, ''];
  }
  out.push(`- Legal options: ${r.ranked.length} (digest \`${r.options}\`)`);
  const scoreOf = (id: string | null) =>
    r.ranked.find((x) => x.id === id)?.score ?? 0;
  out.push(
    `- Neutral pick: \`${short(c.task, r.neutral)}\` (${fixed(scoreOf(r.neutral))})`,
  );
  out.push(
    `- Policy pick: \`${short(c.task, r.selected)}\` (${fixed(scoreOf(r.selected))})`,
  );
  out.push(
    r.selected === r.neutral
      ? '- Changed by the policy: no'
      : `- Changed by the policy: yes. The neutral pick scores ${fixed(scoreOf(r.selected) - scoreOf(r.neutral))} less.`,
  );
  out.push(`- Within ${fixed(0.05)} of the best: ${closeCalls(r).length}`);
  out.push('- Best three:');
  for (const s of r.ranked.slice(0, 3)) {
    const why = Object.entries(s.features)
      .map(([k, v]) => `${k} ${v.value.toFixed(2)} ${v.reason}`)
      .join('; ');
    const penalty = s.penalty.value
      ? `; penalty ${s.penalty.value.toFixed(2)} ${s.penalty.reason}`
      : '';
    out.push(
      `  - \`${short(c.task, s.id)}\` ${fixed(s.score)}: ${why}${penalty}`,
    );
  }
  return [...out, ''];
}

function rejections(): string[] {
  const { g } = at(afterWatchmanClue(), TEACHER);
  const librarian = g.players.find((p) => p.id === seatId(1))!;
  const teacher = g.players.find((p) => p.id === seatId(3))!;
  const pairs: [string, string, string][] = [
    [seatId(2), seatId(2), 'watchman'],
    [seatId(1), seatId(2), 'watchman'],
    [seatId(2), seatId(6), 'monster'],
    [seatId(2), seatId(6), 'drifter'],
    [seatId(4), seatId(5), 'watchman'],
    [seatId(2), 's9', 'watchman'],
  ];
  return [
    ...pairs.map(
      ([a, b, shown]) =>
        `- Librarian, \`${a}+${b}/${shown}\`: \`${librarianRefusal(g, librarian, a, b, shown)}\``,
    ),
    ...['carpenter', 'not-a-role'].map(
      (shown) =>
        `- Teacher, \`${shown}\`: \`${teacherRefusal(g, teacher, shown)}\``,
    ),
  ];
}

/** The comparison report, as the committed page holds it. */
export function labReport(): string {
  const picks = Object.fromEntries(
    LAB_FIXTURES.map((f) => [f.name, labRanking(f.build())] as const),
  );
  const pick = (name: string) => short(picks[name].task, picks[name].selected);
  const same = (a: Ranking, b: Ranking) =>
    a.selected === b.selected &&
    JSON.stringify(a.ranked) === JSON.stringify(b.ranked);
  const yes = (v: boolean) => (v ? 'yes' : 'no');
  const changed = LAB_FIXTURES.filter(
    (f) => picks[f.name].selected !== picks[f.name].neutral,
  ).map((f) => f.name);
  return [
    '<!-- GENERATED by scripts/generate-clue-lab.mjs. Do not edit by hand. -->',
    '',
    '# Clue comparison report',
    '',
    `Policy \`${POLICY_VERSION}\`, seed \`${LAB_SEED}\`. Every replay is the eight-seat`,
    'Lanterns example with made-up seat ids (`s1` to `s8`): Librarian, Watchman',
    '(the Detective’s Sinful Villager), Teacher, Drifter, Detective, Carpenter',
    '(Amnesiac), Succubus and Monster. An option is written as its seats and',
    'the role it names. The neutral pick uses the seed alone; the policy pick',
    'is the best score. Both choose among the same legal options.',
    '',
    '## Matched pairs',
    '',
    `- Earlier clue changed: \`overlap\` picks \`${pick('overlap')}\`, \`disjoint\` picks \`${pick('disjoint')}\`.`,
    `- Private notes changed: same ranking as \`overlap\`: ${yes(same(picks['overlap'], picks['changed-private-notes']))}.`,
    `- Facts supplied twice: same ranking as \`overlap\`: ${yes(same(picks['overlap'], picks['duplicate-inputs']))}.`,
    `- Names and storage order changed: same ranking as \`overlap\`: ${yes(same(picks['overlap'], picks['stable-replay']))}.`,
    `- Clue kept private or made public: \`unshared-clue\` picks \`${pick('unshared-clue')}\`, \`shared-clue\` picks \`${pick('shared-clue')}\`.`,
    `- Replays where the policy pick differs from the neutral pick: ${changed.join(', ') || 'none'}.`,
    '',
    '## Replays',
    '',
    ...LAB_FIXTURES.flatMap(fixtureSection),
    '## Combinations that are not legal clues',
    '',
    'Checked on the `overlap` replay. None of these is ever listed or scored.',
    '',
    ...rejections(),
    '',
  ].join('\n');
}
