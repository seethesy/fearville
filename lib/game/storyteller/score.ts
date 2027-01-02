// Ranks the truthful clues for one night task by how useful each would be,
// given what players have already been told. It never makes a clue legal or
// true: the candidates arrive already checked, and the ranking only orders
// them. It reads seats, roles, delivered facts and the table's tension
// mode, never names, notebooks, chat or message text, and it draws no
// random value.
import { isPlusScript, type Game } from '../types.ts';
import { team } from '../hms.ts';
import {
  clueOptions,
  digestOf,
  type ClueCandidate,
  type ClueOptions,
  type OptionsRefusal,
} from './clues.ts';
import {
  canonicalFacts,
  deriveThreads,
  type DeliveredFact,
  type StoredFact,
} from './facts.ts';
import { FAVOR_SETTINGS, UNBLENDED, type FavorSettings } from './evil.ts';
import { PACING_SETTINGS, type Mode, type PacingSettings } from './pacing.ts';
import {
  isEvidence,
  relate,
  threadBook,
  THREAD_SETTINGS,
  type BookContext,
  type ThreadBook,
  type ThreadSettings,
} from './threads.ts';

export const WEIGHTS = {
  connection: 0.3,
  deduction: 0.3,
  pacing: 0.15,
  opportunity: 0.15,
  variety: 0.1,
} as const;
export type Feature = keyof typeof WEIGHTS;
/**
 * How many scored choices in one round may differ from the neutral pick,
 * and of them how many may speak to any one story thread.
 */
export type StoryBudget = { round: number; thread: number };
export const STORY_BUDGET: StoryBudget = { round: 6, thread: 2 };

/**
 * Names this exact set of weights, features and tie-breaks: connections
 * read from the story threads ([threads.ts](./threads.ts)) and pacing from
 * the table's tension ([pacing.ts](./pacing.ts)), and a failed ability's
 * answer from what helps Evil ([evil.ts](./evil.ts)) among those that look
 * like a working ability's ([blend.ts](./blend.ts)).
 */
export const POLICY_VERSION = 'clue-utility-4';
/**
 * The same, but a failed ability's answer is whatever helps Evil most, even
 * one that shows it is a lie. A game dealt under it is still played under it.
 */
export const THIRD_POLICY = 'clue-utility-3';
/**
 * Scores clues the same way and draws a failed ability's answer evenly. A
 * game dealt under it is still played under it, like the one before it.
 */
export const SECOND_POLICY = 'clue-utility-2';
/**
 * The first scored policy: one kind of thread (a Detective's wrong Yes),
 * no pacing and no story budget. A game dealt under it is still played
 * under it.
 */
export const FIRST_POLICY = 'clue-utility-1';
/**
 * What a scored policy reads and is limited by. A round copies its
 * policy's settings when it starts and keeps them to the end, so a later
 * release cannot change a game in play.
 */
export type PolicySpec = {
  /** What each feature counts for. They add up to 1. */
  weights: Record<Feature, number>;
  /** Connections come from the thread book, with its settings. */
  threads?: ThreadSettings;
  /** Pacing follows the table's tension mode, with these thresholds. */
  pacing?: PacingSettings;
  /** Scored choices that may differ from the neutral pick. */
  budget?: StoryBudget;
  /**
   * A failed ability's answer, and who comes to harm, follow what helps Evil
   * (evil.ts). Without it they are neutral picks.
   */
  favor?: FavorSettings;
};
const STORIES: PolicySpec = {
  weights: WEIGHTS,
  threads: THREAD_SETTINGS,
  pacing: PACING_SETTINGS,
  budget: STORY_BUDGET,
};
export const POLICIES: Record<string, PolicySpec> = {
  [FIRST_POLICY]: { weights: WEIGHTS },
  [SECOND_POLICY]: STORIES,
  [THIRD_POLICY]: { ...STORIES, favor: UNBLENDED },
  [POLICY_VERSION]: { ...STORIES, favor: FAVOR_SETTINGS },
};
/**
 * Names the policy that scores nothing: every pick the rules leave open is
 * the neutral pick among the legal options.
 */
export const NEUTRAL_POLICY = 'neutral-1';
/** A value from 0 to 1 and the reason for it. */
export type FeatureValue = { value: number; reason: string };
/** A feature with nothing to go on sits in the middle and says why. */
const NEUTRAL = 0.5;
/** Scores this close to the best count as near ties in offline study. */
export const CLOSE_CALL = 0.05;
const RECENT_CHOICES = 3;

type Fact = DeliveredFact & Partial<StoredFact>;
export type ScoreInput = {
  options: ClueOptions;
  facts: readonly Fact[];
  /** The match's secret seed: breaks exact ties the same way every time. */
  seed: string;
  /** The recipient is alive and can act on what they learn. */
  recipientAlive: boolean;
  /** The scored policy to rank under; the current one unless named. */
  policy?: string;
  /**
   * The cycle (night count) the task is in, who has left and whether the
   * table plays Plus: what the thread book is read at. The cycle defaults
   * to the latest night a fact names.
   */
  at?: Partial<BookContext>;
  /** The round's own copy of the policy's settings; the policy's own if absent. */
  tuning?: PolicySpec;
  /** The table's tension mode tonight; steady if absent. */
  mode?: Mode;
  /** Scored choices already credited to each thread this round, by thread id. */
  spent?: Readonly<Record<string, number>>;
};
export type ScoredClue = {
  id: string;
  score: number;
  features: Record<Feature, FeatureValue>;
  /** Taken off the weighted sum for naming the same seats again. */
  penalty: FeatureValue;
  /** The story thread it develops or would open, if any. */
  thread?: string;
};
export type Ranking = {
  task: string;
  policy: string;
  /** The option set's digest. */
  options: string;
  /** Identifies every input the ranking depends on. */
  inputs: string;
  refused?: OptionsRefusal;
  /** The policy's pick: the best score, exact ties broken by the seed. */
  selected: string | null;
  /** The neutral pick: the seed alone, whatever has been told. */
  neutral: string | null;
  /** Best first. */
  ranked: ScoredClue[];
};

const sameSeats = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));
const overlaps = (a: readonly string[], b: readonly string[]) =>
  a.some((id) => b.includes(id));
const isClue = (f: DeliveredFact) => f.ability !== 'detective';

function connection(c: ClueCandidate, facts: Fact[]): FeatureValue {
  const sound = facts.filter((f) => f.sound);
  if (!sound.length) return { value: NEUTRAL, reason: 'no-prior-evidence' };
  const { seats, role } = c.proposition;
  if (
    deriveThreads(sound).some((t) => t.role === role && seats.includes(t.seat))
  )
    return { value: 1, reason: 'develops-thread' };
  const related = sound.filter(
    (f) =>
      isClue(f) &&
      f.recipient !== c.recipient &&
      f.role === role &&
      overlaps(f.seats, seats),
  );
  if (related.some((f) => !sameSeats(f.seats, seats)))
    return { value: 0.7, reason: 'opens-comparison' };
  if (related.length) return { value: 0.4, reason: 'repeats-pair' };
  return { value: 0, reason: 'unrelated' };
}

// The same, read from the story threads: developing an open thread is
// worth more while it is fresh, telling two earlier facts apart is next,
// then the comparisons the first policy already rewarded. A thread already
// offered a clue this cycle earns nothing more until the next.
// A thread whose story budget is spent is treated like one already offered
// a clue this cycle.
function threadConnection(
  c: ClueCandidate,
  facts: Fact[],
  book: ThreadBook,
  ctx: Context,
  settings: ThreadSettings,
): FeatureValue & { thread?: string } {
  if (!facts.some(isEvidence))
    return { value: NEUTRAL, reason: 'no-prior-evidence' };
  const { seats, role } = c.proposition;
  const rel = relate(
    { seats, role, recipient: c.recipient },
    facts,
    book,
    ctx.at,
    settings,
  );
  const exhausted =
    'thread' in rel &&
    !!ctx.spec.budget &&
    (ctx.spent[rel.thread] ?? 0) >= ctx.spec.budget.thread;
  if (rel.how === 'develops' && !exhausted)
    return {
      value: round(0.5 + 0.5 * rel.salience),
      reason: 'develops-thread',
      thread: rel.thread,
    };
  if (rel.how === 'reveals' && !exhausted)
    return { value: 0.9, reason: 'reveals-thread', thread: rel.thread };
  const related = facts.filter(
    (f) =>
      isEvidence(f) &&
      isClue(f) &&
      f.recipient !== c.recipient &&
      f.role === role &&
      overlaps(f.seats, seats),
  );
  if (related.some((f) => !sameSeats(f.seats, seats)))
    return { value: 0.7, reason: 'opens-comparison' };
  if (related.length) return { value: 0.4, reason: 'repeats-pair' };
  if (exhausted) return { value: 0, reason: 'thread-budget' };
  if (rel.how === 'spent') return { value: 0, reason: 'thread-spent' };
  if (rel.how === 'capped') return { value: 0, reason: 'thread-limit' };
  return { value: 0, reason: 'unrelated' };
}

// What the recipient would newly learn. Their own earlier facts count, and
// a fact another player was told counts only once it has been made public.
function deduction(c: ClueCandidate, facts: Fact[]): FeatureValue {
  const { seats, role } = c.proposition;
  const same = facts.filter(
    (f) => isClue(f) && f.role === role && sameSeats(f.seats, seats),
  );
  if (same.some((f) => f.recipient === c.recipient))
    return { value: 0.1, reason: 'already-known' };
  if (same.some((f) => f.shared))
    return { value: 0.1, reason: 'already-public' };
  if (
    facts.some(
      (f) =>
        isClue(f) &&
        f.recipient === c.recipient &&
        f.role === role &&
        overlaps(f.seats, seats),
    )
  )
    return { value: 0.9, reason: 'narrows-own-clue' };
  return team(role) === 'townsfolk'
    ? { value: 0.8, reason: 'clears-a-villager' }
    : { value: 0.7, reason: 'other-role-type' };
}

function variety(c: ClueCandidate, facts: Fact[]): FeatureValue {
  const recent = facts.filter((f) => f.chosen && f.role).slice(-RECENT_CHOICES);
  if (!recent.length) return { value: NEUTRAL, reason: 'no-recent-choices' };
  const kind = team(c.proposition.role);
  const share =
    recent.filter((f) => team(f.role!) === kind).length / recent.length;
  return {
    value: 0.9 - 0.5 * share,
    reason: share ? 'repeats-role-type' : 'new-role-type',
  };
}

// What the table's mood asks for. When it is quiet, a clue that opens a
// new comparison builds the mystery; when it is volatile, a clue that
// develops or reveals a thread helps players make sense of it. Every other
// clue, and every clue on a steady night, sits in the middle.
const CLARIFIES = ['develops-thread', 'reveals-thread'];
const ASKS = ['opens-comparison'];
function pacing(link: FeatureValue, ctx: Context): FeatureValue {
  if (!ctx.spec.pacing)
    return { value: NEUTRAL, reason: 'tension-not-tracked' };
  const clarifies = CLARIFIES.includes(link.reason);
  const asks = ASKS.includes(link.reason);
  if (ctx.mode === 'buildup')
    return clarifies
      ? { value: 0.2, reason: 'buildup-holds-answer' }
      : asks
        ? { value: 1, reason: 'buildup-new-question' }
        : { value: NEUTRAL, reason: 'buildup' };
  if (ctx.mode === 'relief')
    return clarifies
      ? { value: 1, reason: 'relief-clarifies' }
      : asks
        ? { value: 0.2, reason: 'relief-new-question' }
        : { value: NEUTRAL, reason: 'relief' };
  return { value: NEUTRAL, reason: 'steady' };
}

function repetition(c: ClueCandidate, facts: Fact[]): FeatureValue {
  const chosen = facts.filter((f) => f.chosen);
  const most = Math.max(
    0,
    ...c.proposition.seats.map(
      (id) => chosen.filter((f) => f.seats.includes(id)).length,
    ),
  );
  return most > 1
    ? { value: 0.1 * (most - 1), reason: 'repeated-targets' }
    : { value: 0, reason: 'none' };
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;
const clamp = (n: number) => Math.min(1, Math.max(0, n));

type Context = {
  spec: PolicySpec;
  book: ThreadBook | null;
  at: BookContext;
  mode: Mode;
  spent: Readonly<Record<string, number>>;
};
function scoreOne(
  c: ClueCandidate,
  facts: Fact[],
  recipientAlive: boolean,
  ctx: Context,
): ScoredClue {
  const { thread, ...connected }: FeatureValue & { thread?: string } =
    ctx.spec.threads && ctx.book
      ? threadConnection(c, facts, ctx.book, ctx, ctx.spec.threads)
      : connection(c, facts);
  const features: Record<Feature, FeatureValue> = {
    connection: connected,
    deduction: deduction(c, facts),
    pacing: pacing(connected, ctx),
    opportunity: recipientAlive
      ? { value: 0.8, reason: 'recipient-can-act' }
      : { value: 0.3, reason: 'recipient-dead' },
    variety: variety(c, facts),
  };
  const penalty = repetition(c, facts);
  let sum = 0;
  for (const key of Object.keys(WEIGHTS) as Feature[])
    sum += ctx.spec.weights[key] * features[key].value;
  return {
    id: c.id,
    score: round(clamp(sum - penalty.value)),
    features,
    penalty,
    ...(thread && { thread }),
  };
}

/** The seeded order that breaks ties and makes the neutral pick. */
const drawOf = (seed: string, task: string, id: string) =>
  digestOf(`${seed}\n${task}\n${id}`);
/** A number from 0 up to 1 that the seed gives a task. */
export const seededShare = (seed: string, task: string) =>
  parseInt(drawOf(seed, task, 'share').slice(0, 12), 16) / 2 ** 48;
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The neutral pick among the same legal options: decided by the seed alone,
 * so it is the same whatever has been told and whatever story is unfolding.
 */
export function neutralPick(
  ids: readonly string[],
  seed: string,
  task: string,
): string | null {
  // Only the minimum is needed, even for thousands of legal pairs.
  let best: string | null = null;
  let lowest = '';
  for (const id of ids) {
    const draw = drawOf(seed, task, id);
    if (best === null || draw < lowest || (draw === lowest && id < best)) {
      best = id;
      lowest = draw;
    }
  }
  return best;
}

export function rankClues(input: ScoreInput): Ranking {
  const { options, seed, recipientAlive } = input;
  const policy = input.policy ?? POLICY_VERSION;
  if (!POLICIES[policy]) throw new Error('Unknown scoring policy: ' + policy);
  const spec = input.tuning ?? POLICIES[policy];
  // The first policy never kept a withdrawn fact, so it reads none.
  const facts = canonicalFacts(
    spec.threads
      ? input.facts
      : input.facts.filter((f) => f.corrected === undefined),
  );
  const at: BookContext = {
    cycle: input.at?.cycle ?? Math.max(1, ...facts.map((f) => f.night)),
    plus: !!input.at?.plus,
    departed: [...(input.at?.departed ?? [])].sort(),
  };
  const mode: Mode = spec.pacing ? (input.mode ?? 'steady') : 'steady';
  const spent = spec.budget ? (input.spent ?? {}) : {};
  const ctx: Context = {
    spec,
    at,
    book: spec.threads ? threadBook(input.facts, at, spec.threads) : null,
    mode,
    spent,
  };
  const ids = options.candidates.map((c) => c.id);
  const ranked = options.candidates
    .map((c) => scoreOne(c, facts, recipientAlive, ctx))
    .sort(
      (a, b) =>
        b.score - a.score ||
        byText(
          drawOf(seed, options.task, a.id),
          drawOf(seed, options.task, b.id),
        ) ||
        byText(a.id, b.id),
    );
  return {
    task: options.task,
    policy,
    options: options.digest,
    inputs: digestOf(
      JSON.stringify([
        policy,
        options.task,
        options.digest,
        seed,
        recipientAlive,
        [at.cycle, at.plus, at.departed],
        spec,
        spec.pacing ? mode : '',
        Object.entries(spent).sort(([a], [b]) => byText(a, b)),
        facts.map((f) => [
          f.id,
          f.night,
          f.ability,
          f.recipient,
          f.seats,
          f.role ?? '',
          f.answer ?? '',
          f.sound,
          f.chosen,
          !!f.shared,
          (f.mistaken ?? []).map((m) => [m.seat, m.role, m.via ?? '']),
          Object.entries(f.truth ?? {}).sort(([a], [b]) => byText(a, b)),
          f.asked ?? [],
          f.rev ?? null,
          f.corrected ?? null,
        ]),
      ]),
    ),
    ...(options.refused && { refused: options.refused }),
    selected: ranked[0]?.id ?? null,
    neutral: neutralPick(ids, seed, options.task),
    ranked,
  };
}

/** The options an offline study may treat as near ties with the best. */
export const closeCalls = (r: Ranking) =>
  r.ranked.filter((c) => r.ranked[0].score - c.score <= CLOSE_CALL);

/**
 * Ranks the clues for one open night task of a game. Reading only: the
 * game is left exactly as it was, so it can be run beside a live table.
 */
export function rankFor(
  g: Game,
  task: string,
  facts: readonly Fact[],
  seed: string,
  policy: string = POLICY_VERSION,
): Ranking {
  const options = clueOptions(g, task);
  const recipient = g.players.find(
    (p) => p.id === options.candidates[0]?.recipient,
  );
  return rankClues({
    options,
    facts,
    seed,
    recipientAlive: !!recipient?.alive,
    policy,
    at: contextOf(g),
  });
}

/** Where a game's thread book is read: its night, who left, its edition. */
export const contextOf = (g: Game): BookContext => ({
  cycle: Math.max(1, g.night),
  plus: isPlusScript(g.script),
  departed: g.players.filter((p) => p.departed).map((p) => p.id),
});
