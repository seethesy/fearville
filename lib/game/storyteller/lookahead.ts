// One clue choice looked at one step ahead, offline only. The live policy
// ranks each Librarian or Teacher clue on its own and gives the best
// ([score.ts](./score.ts)). This experiment asks whether looking past that
// choice, to the next scored clue the table would owe, gives players better
// evidence. It takes a short list of the best legal clues and, for each,
// ranks the next choice under a few plausible reactions, each with a fixed
// prior weight. The live director never calls it; the committed report
// (docs/storyteller-lookahead.md) says what it found.
//
// It reads what the scorer reads (seats, roles, delivered facts and the
// tension mode), never a name, an account, chat, notes, votes or a player's
// own choice: those are taken off the game before anything is ranked. It
// learns nothing. Every weight and prior here is a fixed, versioned
// constant, the same for every table and player.
import { healthy, tasks } from '../engine.ts';
import { team } from '../hms.ts';
import { TEAM_NAMES, type Game, type Team } from '../types.ts';
import { clueOptions, type ClueAbility, type ClueCandidate } from './clues.ts';
import { tensionFor, type DirectorState } from './director.ts';
import type { Step } from './effects.ts';
import { clueFact, type DeliveredFact, type StoredFact } from './facts.ts';
import { LAB_FIXTURES, LAB_SEED } from './lab.ts';
import { STORY_LINKS } from './opportunities.ts';
import type { Mode } from './pacing.ts';
import {
  CLOSE_CALL,
  contextOf,
  POLICIES,
  POLICY_VERSION,
  rankClues,
  WEIGHTS,
  type Feature,
  type PolicySpec,
  type Ranking,
} from './score.ts';

/** Names this search: its budget, reactions, priors and worth. */
export const LOOKAHEAD_VERSION = 'lookahead-1';

/** How far one choice may search. */
export type SearchBudget = {
  /** The best legal clues, by their own score, that are looked past. */
  shortlist: number;
  /** Rankings one choice may run, its own first ranking included. */
  rankings: number;
};
export const SEARCH_BUDGET: SearchBudget = { shortlist: 3, rankings: 24 };
/** What the next choice's expected score counts for beside this one's. */
export const FOLLOW_WEIGHT = 0.5;

/**
 * What can happen between this clue and the next choice. None is a
 * forecast: each is one possibility with a fixed prior weight.
 * - `carried-on`: nothing the clue touches changes.
 * - `acted-on`: the table executes a seat the clue names.
 * - `recipient-lost`: the next clue's recipient dies first.
 * - `abandoned`: a seat the clue names leaves the game, so a thread about
 *   it is abandoned.
 * - `rite-failed`: the Night Rite is not completed, so nobody learns again.
 */
export type Reaction =
  | 'carried-on'
  | 'acted-on'
  | 'recipient-lost'
  | 'abandoned'
  | 'rite-failed';
/** Within one night nobody is executed and nobody dies between clues. */
export const SAME_NIGHT: Readonly<Partial<Record<Reaction, number>>> = {
  'carried-on': 0.9,
  abandoned: 0.1,
};
/** With a day between them, once the Rite is completed. */
export const LATER_NIGHT: Readonly<Partial<Record<Reaction, number>>> = {
  'carried-on': 0.4,
  'acted-on': 0.25,
  'recipient-lost': 0.15,
  abandoned: 0.2,
};
/** The vigils are as likely to complete the Rite as not. */
export const RITE_COMPLETES = 0.5;

/**
 * Another way to weigh the same features, under a version of its own. Each
 * runs on exactly the live policy's legal clues, story budget and thread
 * limits; only the weights differ.
 */
export type Personality = {
  id: string;
  describes: string;
  weights: Record<Feature, number>;
};
export const PERSONALITIES: readonly Personality[] = [
  {
    id: 'measured-1',
    describes: 'the live policy’s weights',
    weights: { ...WEIGHTS },
  },
  {
    id: 'mystery-1',
    describes: 'more for clues that connect, less for what is newly learned',
    weights: {
      connection: 0.45,
      deduction: 0.2,
      pacing: 0.15,
      opportunity: 0.1,
      variety: 0.1,
    },
  },
  {
    id: 'plain-1',
    describes: 'more for what the recipient newly learns',
    weights: {
      connection: 0.15,
      deduction: 0.45,
      pacing: 0.15,
      opportunity: 0.15,
      variety: 0.1,
    },
  },
];

type Fact = DeliveredFact & Partial<StoredFact>;
/** One clue choice as it stood when the server made it. */
export type ChoiceCase = {
  name: string;
  /** A clue lab replay, a rehearsed game, or one with the Night Rite. */
  source: 'lab' | 'rehearsal' | 'rite';
  g: Game;
  task: string;
  facts: readonly Fact[];
  seed: string;
  /** The round's settings; the current policy's own when absent. */
  tuning?: PolicySpec;
  mode?: Mode;
  spent?: Readonly<Record<string, number>>;
  /** Story budget left in the round; no limit when absent. */
  left?: number;
};
export const SOURCES: readonly ChoiceCase['source'][] = [
  'lab',
  'rehearsal',
  'rite',
];

/** When the next scored clue comes, if it comes. */
export type Follow = 'same-night' | 'refresh' | 'none';
export type Next = {
  follow: 'same-night' | 'refresh';
  g: Game;
  task: string;
  recipient: string;
};

/** One possibility after a clue and what the next choice is worth in it. */
export type Branch = {
  reaction: Reaction;
  /** The seat executed or gone. */
  seat?: string;
  weight: number;
  /** The next pick's score, or 0 with nothing to pick. */
  value: number;
  /** The next pick ties to the story. */
  linked: boolean;
  /** The next pick names a seat this clue named. */
  repeats: boolean;
  /**
   * `terminal`: the game is over first. `no-follow-up`: nobody gets the
   * next clue.
   */
  end?: 'terminal' | 'no-follow-up';
};
/** One clue and what it is worth looked at one step ahead. */
export type Plan = {
  id: string;
  /** Its own score. */
  immediate: number;
  /** It ties to the story itself. */
  linked: boolean;
  seats: string[];
  branches: Branch[];
  /** The next choice's expected score. */
  next: number;
  /** Expected story-linked clues among the next pick. */
  nextLinked: number;
  /** Expected chance that the next pick names one of its seats again. */
  repeats: number;
};
export type Comparison = {
  case: string;
  source: ChoiceCase['source'];
  personality: string;
  /** Legal clues for the task. */
  options: number;
  /** More than one clue could be given within the story budget. */
  choice: boolean;
  follow: Follow;
  /** The live rule's pick under these weights. */
  greedy: Plan | null;
  /** The lookahead's pick. */
  lookahead: Plan | null;
  /** Rankings the lookahead ran, its first included, and candidates scored. */
  rankings: number;
  scored: number;
  /** The search budget would have run out: the live pick stands. */
  exhausted: boolean;
};

const SCORED: readonly string[] = [
  'hoflibrarian',
  'teacher',
] satisfies ClueAbility[];
const round = (n: number) => Math.round(n * 1e6) / 1e6;
const worth = (p: Plan) => round(p.immediate + FOLLOW_WEIGHT * p.next);
const overlaps = (a: readonly string[], b: readonly string[]) =>
  a.some((id) => b.includes(id));

/**
 * The game without anything a player wrote or chose: night choices, chat,
 * notes, votes. Nothing here may read them, so nothing here gets them.
 */
function blind(g: Game): Game {
  const h = structuredClone(g);
  delete h.nightChoices;
  delete h.notebooks;
  delete h.mvpVotes;
  delete h.messageReads;
  h.messages = [];
  h.ballots = [];
  return h;
}

/** The game on a later night on which a completed Rite refreshes clues. */
function refreshNight(g: Game, night: number): Game {
  const h = structuredClone(g);
  h.phase = 'night';
  h.night = night;
  h.done = [];
  delete h.deferredNightTasks;
  h.rite = { ...h.rite!, status: 'complete', infoNight: night };
  return h;
}

const working = (g: Game, id: string) => {
  const p = g.players.find((x) => x.id === id);
  return !!p && p.alive && !p.departed && healthy(p);
};

/**
 * The next scored clue the table would owe after `task`: later the same
 * night, or else on the earliest night a completed Night Rite could
 * refresh information roles. Null when there is none.
 */
export function nextChoice(g: Game, task: string): Next | null {
  const tonight = tasks(g);
  const at = tonight.findIndex((t) => t.key === task);
  if (at < 0) return null;
  const same = tonight
    .slice(at + 1)
    .find(
      (t) =>
        SCORED.includes(t.role) &&
        !t.done &&
        t.key !== task &&
        working(g, t.player),
    );
  if (same)
    return { follow: 'same-night', g, task: same.key, recipient: same.player };
  const r = g.rite;
  if (!r?.config.enabled || r.status === 'complete') return null;
  const h = refreshNight(g, Math.max(g.night, r.config.opensNight) + 1);
  const later = tasks(h).find(
    (t) => SCORED.includes(t.role) && working(h, t.player),
  );
  return later
    ? { follow: 'refresh', g: h, task: later.key, recipient: later.player }
    : null;
}

/** A reaction before the next choice is ranked in it. */
export type Pending = Omit<Branch, 'value' | 'linked' | 'repeats'>;
/**
 * Every reaction to one clue before the next choice, with its weight. The
 * weights add up to 1 and none is 1: whatever players do is a
 * possibility, never a forecast.
 */
export function reactions(g: Game, c: ClueCandidate, next: Next): Pending[] {
  const named = c.proposition.seats;
  const each = (reaction: Reaction, weight: number): Pending[] =>
    named.map((seat) => ({
      reaction,
      seat,
      weight: round(weight / named.length),
      ...(seat === next.recipient && { end: 'no-follow-up' as const }),
    }));
  if (next.follow === 'same-night')
    return [
      { reaction: 'carried-on', weight: SAME_NIGHT['carried-on']! },
      ...each('abandoned', SAME_NIGHT.abandoned!),
    ];
  const p = RITE_COMPLETES;
  const role = (id: string) => g.players.find((x) => x.id === id)?.role ?? '';
  return [
    { reaction: 'rite-failed', weight: round(1 - p), end: 'no-follow-up' },
    { reaction: 'carried-on', weight: round(p * LATER_NIGHT['carried-on']!) },
    ...each('acted-on', p * LATER_NIGHT['acted-on']!).map((b) =>
      // Executing the Horror ends the game: there is no next night.
      team(role(b.seat!)) === 'demon' ? { ...b, end: 'terminal' as const } : b,
    ),
    {
      reaction: 'recipient-lost',
      weight: round(p * LATER_NIGHT['recipient-lost']!),
      end: 'no-follow-up',
    },
    ...each('abandoned', p * LATER_NIGHT.abandoned!),
  ];
}

/**
 * The live rule and the one-step lookahead for one recorded choice, under
 * one personality's weights. Deterministic: the same case, weights and
 * budget always give the same result.
 */
export function compare(
  c: ChoiceCase,
  personality: Personality,
  budget: SearchBudget = SEARCH_BUDGET,
): Comparison {
  const g = blind(c.g);
  const spec: PolicySpec = {
    ...(c.tuning ?? POLICIES[POLICY_VERSION]),
    weights: personality.weights,
  };
  const base = {
    case: c.name,
    source: c.source,
    personality: personality.id,
  };
  const options = clueOptions(g, c.task);
  if (!options.candidates.length)
    return {
      ...base,
      options: 0,
      choice: false,
      follow: 'none',
      greedy: null,
      lookahead: null,
      rankings: 0,
      scored: 0,
      exhausted: false,
    };
  let rankings = 0;
  let scored = 0;
  const rank = (
    h: Game,
    o: typeof options,
    facts: readonly Fact[],
    spent: Readonly<Record<string, number>>,
    count: boolean,
  ): Ranking => {
    if (count) {
      rankings++;
      scored += o.candidates.length;
    }
    return rankClues({
      options: o,
      facts,
      seed: c.seed,
      recipientAlive: working(h, o.candidates[0].recipient),
      policy: POLICY_VERSION,
      at: contextOf(h),
      tuning: spec,
      ...(c.mode && { mode: c.mode }),
      spent,
    });
  };
  // A pick that differs from the neutral one needs story budget, here as
  // live: with none left, the neutral pick is the only one.
  const pickOf = (r: Ranking, left: number | undefined) =>
    left !== undefined && left <= 0 && r.selected !== r.neutral
      ? r.neutral
      : r.selected;
  const spent = c.spent ?? {};
  const first = rank(g, options, c.facts, spent, true);
  const greedyId = pickOf(first, c.left)!;
  const allowed =
    c.left !== undefined && c.left <= 0
      ? first.ranked.filter((r) => r.id === first.neutral)
      : first.ranked;
  const next = nextChoice(g, c.task);
  const byId = new Map(options.candidates.map((x) => [x.id, x]));

  const branchesFor = (
    id: string,
    pending: Pending[],
    count: boolean,
  ): Branch[] => {
    const clue = byId.get(id)!;
    const own = first.ranked.find((r) => r.id === id)!;
    const changed = id !== first.neutral;
    const facts = [...c.facts, clueFact(g, clue)];
    const spentAfter =
      changed && own.thread
        ? { ...spent, [own.thread]: (spent[own.thread] ?? 0) + 1 }
        : spent;
    const left = c.left === undefined ? undefined : c.left - (changed ? 1 : 0);
    return pending.map((b): Branch => {
      const none = { ...b, value: 0, linked: false, repeats: false };
      if (b.end || !next) return none;
      let h = next.g;
      if (b.reaction === 'acted-on' || b.reaction === 'abandoned') {
        h = structuredClone(next.g);
        const p = h.players.find((x) => x.id === b.seat)!;
        if (b.reaction === 'acted-on') {
          p.alive = false;
          p.publicAlive = false;
        } else p.departed = true;
      }
      const o = clueOptions(h, next.task);
      if (!o.candidates.length) return { ...none, end: 'no-follow-up' };
      const r = rank(h, o, facts, spentAfter, count);
      const pick = r.ranked.find((x) => x.id === pickOf(r, left))!;
      const seats = o.candidates.find((x) => x.id === pick.id)!.proposition
        .seats;
      return {
        ...b,
        value: pick.score,
        linked: STORY_LINKS.includes(pick.features.connection.reason),
        repeats: overlaps(seats, clue.proposition.seats),
      };
    });
  };
  const pendingFor = (id: string) =>
    next ? reactions(g, byId.get(id)!, next) : [];
  const planOf = (id: string, branches: Branch[]): Plan => {
    const own = first.ranked.find((r) => r.id === id)!;
    const expect = (f: (b: Branch) => number) =>
      round(branches.reduce((sum, b) => sum + b.weight * f(b), 0));
    return {
      id,
      immediate: own.score,
      linked: STORY_LINKS.includes(own.features.connection.reason),
      seats: byId.get(id)!.proposition.seats,
      branches,
      next: expect((b) => b.value),
      nextLinked: expect((b) => Number(b.linked)),
      repeats: expect((b) => Number(b.repeats)),
    };
  };

  // The search: the short list in the live order, each clue's reactions
  // ranked, while the budget lasts. If it would run out, the live pick
  // stands and the partial search is thrown away.
  const plans: Plan[] = [];
  let exhausted = false;
  for (const own of next ? allowed.slice(0, budget.shortlist) : []) {
    const pending = pendingFor(own.id);
    const needed = pending.filter((b) => !b.end).length;
    if (rankings + needed > budget.rankings) {
      exhausted = true;
      break;
    }
    plans.push(planOf(own.id, branchesFor(own.id, pending, true)));
  }
  // The live pick, measured the same way for the report whatever the
  // search did; measuring it is not part of the search's cost.
  const greedy =
    plans.find((p) => p.id === greedyId) ??
    planOf(greedyId, branchesFor(greedyId, pendingFor(greedyId), false));
  const best =
    exhausted || !plans.length
      ? greedy
      : plans.reduce((a, b) => (worth(b) > worth(a) ? b : a));
  return {
    ...base,
    options: options.candidates.length,
    choice: allowed.length > 1,
    follow: next?.follow ?? 'none',
    greedy,
    lookahead: best,
    rankings,
    scored,
    exhausted,
  };
}

// ---------------------------------------------------------------- cases

/** The clue lab's replays, each one choice. */
export function labCases(): ChoiceCase[] {
  return LAB_FIXTURES.map((f) => {
    const c = f.build();
    return {
      name: f.name,
      source: 'lab',
      g: c.g,
      task: c.task,
      facts: c.facts,
      seed: LAB_SEED,
    };
  });
}

/** One played game's server steps, each with the state it was worked from. */
export type PlayedGame = {
  name: string;
  source: 'rehearsal' | 'rite';
  steps: readonly { step: Step; before: Game; director?: DirectorState }[];
};
/**
 * Every scored clue choice of a played game, as the server stood when it
 * made it. An impaired recipient's clue follows a neutral rule, so it is
 * no choice here.
 */
export function casesFrom(played: PlayedGame): ChoiceCase[] {
  return played.steps.flatMap(({ step, before, director: d }) => {
    if (step.kind !== 'night-task' || !d?.tuning) return [];
    const role = step.task.slice(0, step.task.indexOf(':'));
    const task = tasks(before).find((t) => t.key === step.task);
    if (!SCORED.includes(role) || !task || !working(before, task.player))
      return [];
    const mode = tensionFor(before, d)?.mode;
    return [
      {
        name: `${played.name} night ${before.night} ${step.task}`,
        source: played.source,
        g: before,
        task: step.task,
        facts: d.facts,
        seed: d.seed,
        tuning: d.tuning,
        ...(mode && { mode }),
        ...(d.story && { spent: d.story.threads, left: d.story.left }),
      },
    ];
  });
}

// ---------------------------------------------------------------- report

/**
 * The evidence that would put live search to a release decision, read on
 * the live weights. A gain bought by pointing both clues at the same seat
 * does not count: that concentrates suspicion the server chose.
 */
export const EVIDENCE_BAR = {
  /** Share of choices with a next choice that the lookahead changes. */
  changed: 0.1,
  /** Story-linked clues gained per choice with a next choice. */
  links: 0.05,
  /** Most rise in the chance that both clues name the same seat. */
  repeats: 0.05,
};

const mean = (xs: readonly number[]) =>
  xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
const fixed = (n: number, places = 3) => n.toFixed(places);
const pct = (part: number, whole: number) =>
  whole ? `${Math.round((100 * part) / whole)}%` : '-';
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const short = (id: string) => id.slice(id.indexOf('/') + 1);

const pairLinks = (p: Plan) => Number(p.linked) + p.nextLinked;
const reasonOf = (p: Plan, r: Comparison, ranked: Map<string, string>) =>
  ranked.get(`${r.case}\n${r.personality}\n${p.id}`) ?? '';

/** What the comparisons of one personality add up to. */
export type Summary = {
  personality: string;
  choices: number;
  /** Choices with more than one clue allowed and a next choice. */
  looked: number;
  changed: number;
  worth: { greedy: number; lookahead: number };
  links: { greedy: number; lookahead: number };
  repeats: { greedy: number; lookahead: number };
  /** Own score given up, over changed picks. */
  givenUp: number;
  rankings: { mean: number; most: number };
  scored: { mean: number; most: number };
  exhausted: number;
};
export function summarize(rows: readonly Comparison[]): Summary {
  const looked = rows.filter(
    (r) => r.choice && r.follow !== 'none' && r.greedy && r.lookahead,
  );
  const changed = looked.filter((r) => r.greedy!.id !== r.lookahead!.id);
  const searched = rows.filter((r) => r.rankings > 0);
  return {
    personality: rows[0]?.personality ?? '',
    choices: rows.filter((r) => r.greedy).length,
    looked: looked.length,
    changed: changed.length,
    worth: {
      greedy: mean(looked.map((r) => worth(r.greedy!))),
      lookahead: mean(looked.map((r) => worth(r.lookahead!))),
    },
    links: {
      greedy: mean(looked.map((r) => pairLinks(r.greedy!))),
      lookahead: mean(looked.map((r) => pairLinks(r.lookahead!))),
    },
    repeats: {
      greedy: mean(looked.map((r) => r.greedy!.repeats)),
      lookahead: mean(looked.map((r) => r.lookahead!.repeats)),
    },
    givenUp: mean(
      changed.map((r) => r.greedy!.immediate - r.lookahead!.immediate),
    ),
    rankings: {
      mean: mean(searched.map((r) => r.rankings)),
      most: Math.max(0, ...searched.map((r) => r.rankings)),
    },
    scored: {
      mean: mean(searched.map((r) => r.scored)),
      most: Math.max(0, ...searched.map((r) => r.scored)),
    },
    exhausted: rows.filter((r) => r.exhausted).length,
  };
}

/** Whether the evidence clears the bar; the live policy stays either way. */
export function verdict(s: Summary): { strong: boolean; why: string } {
  const share = s.looked ? s.changed / s.looked : 0;
  const gain = s.links.lookahead - s.links.greedy;
  const short: string[] = [];
  if (share < EVIDENCE_BAR.changed)
    short.push(
      `it changed ${pct(s.changed, s.looked)} of the choices it could look past (the bar is ${pct(EVIDENCE_BAR.changed, 1)})`,
    );
  if (gain < EVIDENCE_BAR.links)
    short.push(
      `it gained ${fixed(gain)} story-linked clues per choice (the bar is ${fixed(EVIDENCE_BAR.links, 2)})`,
    );
  const rise = s.repeats.lookahead - s.repeats.greedy;
  if (rise > EVIDENCE_BAR.repeats)
    short.push(
      `the chance that both clues name the same seat rose by ${fixed(rise)}, from ${fixed(s.repeats.greedy)} to ${fixed(s.repeats.lookahead)} (at most ${fixed(EVIDENCE_BAR.repeats, 2)} is allowed): the gain in story links comes from aiming both clues at one player`,
    );
  if (s.exhausted) short.push(`its search budget ran out ${s.exhausted} times`);
  return short.length
    ? { strong: false, why: short.join('; ') }
    : {
        strong: true,
        why: `it changed ${pct(s.changed, s.looked)} of the choices it could look past and gained ${fixed(gain)} story-linked clues per choice`,
      };
}

/** The kinds of failure a comparison can show. */
const FAILURES = [
  'search budget ran out; the live pick stood',
  `gave up more than ${CLOSE_CALL} of its own score`,
  'fewer story-linked clues than the live pick',
  'both clues name the same seat more often than the live pick',
] as const;
/** Why a comparison is a failure case, if it is one, with the numbers. */
function failures(r: Comparison): { kind: string; detail: string }[] {
  const out: { kind: string; detail: string }[] = [];
  if (r.exhausted) out.push({ kind: FAILURES[0], detail: FAILURES[0] });
  const g = r.greedy;
  const l = r.lookahead;
  if (!g || !l || g.id === l.id) return out;
  if (g.immediate - l.immediate > CLOSE_CALL)
    out.push({
      kind: FAILURES[1],
      detail: `gave up ${fixed(g.immediate - l.immediate)} of its own score`,
    });
  if (pairLinks(l) < pairLinks(g))
    out.push({
      kind: FAILURES[2],
      detail: `story links ${fixed(pairLinks(l))} against ${fixed(pairLinks(g))}`,
    });
  if (l.repeats > g.repeats)
    out.push({
      kind: FAILURES[3],
      detail: `same seat twice ${fixed(l.repeats)} against ${fixed(g.repeats)}`,
    });
  return out;
}
/** Failure examples listed in the report; the rest are only counted. */
const EXAMPLES = 10;

/** The committed report: every case under every personality. */
export function lookaheadReport(cases: readonly ChoiceCase[]): string {
  const rows = PERSONALITIES.flatMap((p) => cases.map((c) => compare(c, p)));
  // Why each pick connects, read from the first ranking of its case.
  const ranked = new Map<string, string>();
  for (const p of PERSONALITIES)
    for (const c of cases) {
      const g = blind(c.g);
      const options = clueOptions(g, c.task);
      if (!options.candidates.length) continue;
      const r = rankClues({
        options,
        facts: c.facts,
        seed: c.seed,
        recipientAlive: working(g, options.candidates[0].recipient),
        policy: POLICY_VERSION,
        at: contextOf(g),
        tuning: {
          ...(c.tuning ?? POLICIES[POLICY_VERSION]),
          weights: p.weights,
        },
        ...(c.mode && { mode: c.mode }),
        spent: c.spent ?? {},
      });
      for (const x of r.ranked)
        ranked.set(`${c.name}\n${p.id}\n${x.id}`, x.features.connection.reason);
    }
  const mine = (p: Personality) => rows.filter((r) => r.personality === p.id);
  const summaries = PERSONALITIES.map((p) => summarize(mine(p)));
  const live = summaries[0];
  const { strong, why } = verdict(live);
  const weightText = (w: Record<Feature, number>) =>
    (Object.keys(WEIGHTS) as Feature[]).map((k) => `${k} ${w[k]}`).join(', ');
  const lines: string[] = [
    '<!-- GENERATED by scripts/generate-lookahead-report.mjs. Do not edit by hand. -->',
    '',
    '# One-step lookahead against the live clue policy',
    '',
    `Offline only. The live policy (\`${POLICY_VERSION}\`) ranks each`,
    'Librarian or Teacher clue on its own and gives the best. This report',
    `replays the same recorded choices under a one-step lookahead (\`${LOOKAHEAD_VERSION}\`)`,
    'to see whether looking past a choice to the next one gives players',
    'better evidence. Nothing here runs at a table.',
    '',
    '## How it looks ahead',
    '',
    `- **Short list.** The ${SEARCH_BUDGET.shortlist} best legal clues by their own score, within the`,
    '  same story budget and thread limits as the live policy.',
    '- **Next choice.** The next Librarian or Teacher clue the table would',
    '  owe: later the same night, or on the earliest night a completed Night',
    '  Rite could refresh them. With neither, the live pick stands.',
    '- **Reactions.** What may happen in between, each with a fixed prior',
    '  weight that no table or player history changes. No branch takes a',
    '  player’s submission as fact: a vote, a puzzle or a departure is only',
    `  ever one weighted possibility. The Rite is completed with prior ${RITE_COMPLETES}.`,
    `- **Worth.** A clue’s own score plus ${FOLLOW_WEIGHT} × the next choice’s expected`,
    '  score. Ties keep the live pick.',
    `- **Search budget.** At most ${SEARCH_BUDGET.rankings} rankings per choice, the first included.`,
    '  If the short list would need more, the live pick stands.',
    '',
    'The reactions and their prior weights:',
    '',
    '| Reaction | Same night | Later night, Rite completed |',
    '| -------- | ---------- | --------------------------- |',
    ...(['carried-on', 'acted-on', 'recipient-lost', 'abandoned'] as const).map(
      (r) =>
        `| \`${r}\` | ${SAME_NIGHT[r] ?? '-'} | ${LATER_NIGHT[r] ?? '-'} |`,
    ),
    '',
    'A seat-specific reaction splits its weight among the seats the clue',
    'names. Executing the Horror ends the game (terminal); losing the next',
    'clue’s recipient or a failed Rite leaves no next choice.',
    '',
    'Personalities are versioned weights over the same features, run on',
    'the same legal clues and limits:',
    '',
    '| Personality | Weights | Describes |',
    '| ----------- | ------- | --------- |',
    ...PERSONALITIES.map(
      (p) => `| \`${p.id}\` | ${weightText(p.weights)} | ${p.describes} |`,
    ),
    '',
    '## Cases',
    '',
    'The clue lab’s replays, every scored clue choice of the Standard',
    'rehearsals, and one game per table size played with the Night Rite,',
    'every vigil solving its puzzle, on the first listed setup of that size',
    'with a Librarian or Teacher.',
    '',
    '| Source | Choices | More than one clue | Next the same night | Next after a Rite | No next choice |',
    '| ------ | ------- | ------------------ | ------------------- | ----------------- | -------------- |',
    ...SOURCES.map((source) => {
      const here = mine(PERSONALITIES[0]).filter(
        (r) => r.source === source && r.greedy,
      );
      const n = (f: (r: Comparison) => boolean) => here.filter(f).length;
      return `| ${source} | ${here.length} | ${n((r) => r.choice)} | ${n((r) => r.follow === 'same-night')} | ${n((r) => r.follow === 'refresh')} | ${n((r) => r.follow === 'none')} |`;
    }),
    '',
    '## Results',
    '',
    'Over the choices with more than one clue and a next choice. Worth and',
    'story links are expected values over the reactions; a story-linked clue',
    'develops or reveals a thread or opens a comparison. Same seat twice is',
    'the chance that the next clue names a seat this one named.',
    '',
    '| Personality | Looked past | Changed | Worth, live → lookahead | Story links per pair, live → lookahead | Same seat twice, live → lookahead | Own score given up | Rankings per choice (mean, most) | Candidates scored (mean, most) | Budget ran out |',
    '| ----------- | ----------- | ------- | ----------------------- | -------------------------------------- | --------------------------------- | ------------------ | -------------------------------- | ------------------------------ | -------------- |',
    ...summaries.map(
      (s) =>
        `| \`${s.personality}\` | ${s.looked} | ${s.changed} (${pct(s.changed, s.looked)}) | ${fixed(s.worth.greedy)} → ${fixed(s.worth.lookahead)} | ${fixed(s.links.greedy)} → ${fixed(s.links.lookahead)} | ${fixed(s.repeats.greedy)} → ${fixed(s.repeats.lookahead)} | ${fixed(s.givenUp)} | ${fixed(s.rankings.mean, 1)}, ${s.rankings.most} | ${fixed(s.scored.mean, 1)}, ${s.scored.most} | ${s.exhausted} |`,
    ),
    '',
    'The live policy runs one ranking per choice. Worth and story links are',
    'read from the same features the lookahead weighs, under fixed priors:',
    'they show what the model expects, not what players made of the clues.',
    'Blinded ratings by people are the evidence a release would need.',
    '',
    '## What each picks',
    '',
    'Why each pick connects, for every choice with a clue.',
    '',
    `| Connection | ${PERSONALITIES.map((p) => `\`${p.id}\` live | \`${p.id}\` lookahead`).join(' | ')} |`,
    `| ---------- | ${PERSONALITIES.map(() => '--- | ---').join(' | ')} |`,
  ];
  const counts = (p: Personality, side: 'greedy' | 'lookahead') => {
    const m = new Map<string, number>();
    for (const r of mine(p)) {
      const plan = r[side];
      if (!plan) continue;
      const why = reasonOf(plan, r, ranked);
      m.set(why, (m.get(why) ?? 0) + 1);
    }
    return m;
  };
  const tallies = PERSONALITIES.map((p) => [
    counts(p, 'greedy'),
    counts(p, 'lookahead'),
  ]);
  const reasons = [...new Set(tallies.flat().flatMap((m) => [...m.keys()]))];
  const total = (why: string) =>
    tallies.flat().reduce((sum, m) => sum + (m.get(why) ?? 0), 0);
  reasons.sort((a, b) => total(b) - total(a) || byText(a, b));
  for (const why of reasons)
    lines.push(
      `| \`${why}\` | ${tallies.flatMap((pair) => pair.map((m) => m.get(why) ?? 0)).join(' | ')} |`,
    );
  // The kind of role each pick names.
  const kinds = (p: Personality, side: 'greedy' | 'lookahead') => {
    const m = new Map<string, number>();
    for (const r of mine(p)) {
      const plan = r[side];
      if (!plan) continue;
      const kind = team(plan.id.slice(plan.id.lastIndexOf('/') + 1));
      m.set(kind, (m.get(kind) ?? 0) + 1);
    }
    return m;
  };
  const byKind = PERSONALITIES.flatMap((p) => [
    kinds(p, 'greedy'),
    kinds(p, 'lookahead'),
  ]);
  lines.push(
    '',
    'The kind of role each pick names.',
    '',
    `| Role named | ${PERSONALITIES.map((p) => `\`${p.id}\` live | \`${p.id}\` lookahead`).join(' | ')} |`,
    `| ---------- | ${PERSONALITIES.map(() => '--- | ---').join(' | ')} |`,
    ...(['townsfolk', 'outsider', 'minion', 'demon'] as Team[]).map(
      (kind) =>
        `| ${TEAM_NAMES[kind]} | ${byKind.map((m) => m.get(kind) ?? 0).join(' | ')} |`,
    ),
  );
  // Where the branches of the lookahead's picks end.
  const ends = new Map<string, { n: number; weight: number }>();
  let weight = 0;
  for (const r of mine(PERSONALITIES[0]))
    for (const b of r.lookahead?.branches ?? []) {
      const key = b.end ?? 'next choice ranked';
      const e = ends.get(key) ?? { n: 0, weight: 0 };
      e.n++;
      e.weight += b.weight;
      ends.set(key, e);
      weight += b.weight;
    }
  lines.push(
    '',
    '## Where the branches end',
    '',
    `For \`${PERSONALITIES[0].id}\`’s lookahead picks: how many branches end each way and their share of all branch weight.`,
    '',
    '| End | Branches | Weight |',
    '| --- | -------- | ------ |',
    ...['next choice ranked', 'no-follow-up', 'terminal'].map(
      (k) =>
        `| ${k} | ${ends.get(k)?.n ?? 0} | ${weight ? `${((100 * (ends.get(k)?.weight ?? 0)) / weight).toFixed(1)}%` : '-'} |`,
    ),
  );
  const failed = rows.flatMap((r) => failures(r).map((f) => ({ r, ...f })));
  const examples = failed
    .filter((f) => f.r.personality === PERSONALITIES[0].id)
    .slice(0, EXAMPLES);
  lines.push(
    '',
    '## Failure cases',
    '',
    `| What went wrong | ${PERSONALITIES.map((p) => `\`${p.id}\``).join(' | ')} |`,
    `| --------------- | ${PERSONALITIES.map(() => '---').join(' | ')} |`,
    ...FAILURES.map(
      (kind) =>
        `| ${kind} | ${PERSONALITIES.map((p) => failed.filter((f) => f.kind === kind && f.r.personality === p.id).length).join(' | ')} |`,
    ),
    '',
    ...(examples.length
      ? [
          `The first ${examples.length} for \`${PERSONALITIES[0].id}\`, in case order:`,
          '',
          '| Case | Live pick | Lookahead pick | What went wrong |',
          '| ---- | --------- | -------------- | --------------- |',
          ...examples.map(
            ({ r, detail }) =>
              `| ${r.case} | \`${short(r.greedy?.id ?? '')}\` | \`${short(r.lookahead?.id ?? '')}\` | ${detail} |`,
          ),
        ]
      : ['None.']),
    '',
    '## Verdict',
    '',
    strong
      ? `The evidence clears the bar for \`${live.personality}\`: ${why}. Live search would still need its own release decision; the live policy is unchanged.`
      : `Keep the live policy (\`${POLICY_VERSION}\`). For \`${live.personality}\`, ${why}.`,
    '',
    'Personality variants and live search each need an independent release',
    'decision. No weight or prior here is learned from players.',
    '',
  );
  return lines.join('\n');
}
