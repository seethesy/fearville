// Ranks the truthful clues for one night task by how useful each would be,
// given what players have already been told. It never makes a clue legal or
// true: the candidates arrive already checked, and the ranking only orders
// them. It reads seats, roles and delivered facts, never names, notebooks,
// chat or message text, and it draws no random value.
import type { Game } from '../types.ts';
import { team } from '../hms.ts';
import {
  clueOptions,
  digestOf,
  type ClueCandidate,
  type ClueOptions,
  type OptionsRefusal,
} from './clues.ts';
import { canonicalFacts, deriveThreads, type DeliveredFact } from './facts.ts';

/** Names this exact set of weights, features and tie-breaks. */
export const POLICY_VERSION = 'clue-utility-1';
/**
 * Names the policy that scores nothing: every pick the rules leave open is
 * the neutral pick among the legal options.
 */
export const NEUTRAL_POLICY = 'neutral-1';
export const WEIGHTS = {
  connection: 0.3,
  deduction: 0.3,
  pacing: 0.15,
  opportunity: 0.15,
  variety: 0.1,
} as const;
export type Feature = keyof typeof WEIGHTS;
/** A value from 0 to 1 and the reason for it. */
export type FeatureValue = { value: number; reason: string };
/** A feature with nothing to go on sits in the middle and says why. */
const NEUTRAL = 0.5;
/** Scores this close to the best count as near ties in offline study. */
export const CLOSE_CALL = 0.05;
const RECENT_CHOICES = 3;

export type ScoreInput = {
  options: ClueOptions;
  facts: readonly DeliveredFact[];
  /** The match's secret seed: breaks exact ties the same way every time. */
  seed: string;
  /** The recipient is alive and can act on what they learn. */
  recipientAlive: boolean;
};
export type ScoredClue = {
  id: string;
  score: number;
  features: Record<Feature, FeatureValue>;
  /** Taken off the weighted sum for naming the same seats again. */
  penalty: FeatureValue;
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

function connection(c: ClueCandidate, facts: DeliveredFact[]): FeatureValue {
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

// What the recipient would newly learn. Their own earlier facts count, and
// a fact another player was told counts only once it has been made public.
function deduction(c: ClueCandidate, facts: DeliveredFact[]): FeatureValue {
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

function variety(c: ClueCandidate, facts: DeliveredFact[]): FeatureValue {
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

function repetition(c: ClueCandidate, facts: DeliveredFact[]): FeatureValue {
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

function scoreOne(
  c: ClueCandidate,
  facts: DeliveredFact[],
  recipientAlive: boolean,
): ScoredClue {
  const features: Record<Feature, FeatureValue> = {
    connection: connection(c, facts),
    deduction: deduction(c, facts),
    // How tense the table is isn't recorded, so pacing has nothing to read.
    pacing: { value: NEUTRAL, reason: 'tension-not-tracked' },
    opportunity: recipientAlive
      ? { value: 0.8, reason: 'recipient-can-act' }
      : { value: 0.3, reason: 'recipient-dead' },
    variety: variety(c, facts),
  };
  const penalty = repetition(c, facts);
  let sum = 0;
  for (const key of Object.keys(WEIGHTS) as Feature[])
    sum += WEIGHTS[key] * features[key].value;
  return {
    id: c.id,
    score: round(clamp(sum - penalty.value)),
    features,
    penalty,
  };
}

/** The seeded order that breaks ties and makes the neutral pick. */
const drawOf = (seed: string, task: string, id: string) =>
  digestOf(`${seed}\n${task}\n${id}`);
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
  return (
    [...ids].sort(
      (a, b) =>
        byText(drawOf(seed, task, a), drawOf(seed, task, b)) || byText(a, b),
    )[0] ?? null
  );
}

export function rankClues(input: ScoreInput): Ranking {
  const { options, seed, recipientAlive } = input;
  const facts = canonicalFacts(input.facts);
  const ids = options.candidates.map((c) => c.id);
  const ranked = options.candidates
    .map((c) => scoreOne(c, facts, recipientAlive))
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
    policy: POLICY_VERSION,
    options: options.digest,
    inputs: digestOf(
      JSON.stringify([
        POLICY_VERSION,
        options.task,
        options.digest,
        seed,
        recipientAlive,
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
          (f.mistaken ?? []).map((m) => [m.seat, m.role]),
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
  facts: readonly DeliveredFact[],
  seed: string,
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
  });
}
