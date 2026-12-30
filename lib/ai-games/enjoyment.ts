// How much each player of an AI game is likely to have enjoyed it: the seven
// parts, what each counts for, and the one place where they become a score.
// How a part is measured is in parts.ts. Nothing here imports the engine, so
// the pages use it too.

/** The seven parts, each out of 10, in the order they are shown. */
export const PARTS = {
  suspense: {
    name: 'Suspense',
    weight: 20,
    says: 'how much the next night or vote could still change what they believed',
  },
  surprise: {
    name: 'Surprise',
    weight: 15,
    says: 'how far their suspicion moved when something came out',
  },
  agency: {
    name: 'Agency',
    weight: 20,
    says: 'how often a choice of theirs changed the game',
  },
  social: {
    name: 'Social spark',
    weight: 15,
    says: 'claims that were believed, accusations that landed and being spoken up for',
  },
  presence: {
    name: 'Time in the game',
    weight: 10,
    says: 'how much of the game they were alive or still took part in',
  },
  mastery: {
    name: 'Mastery',
    weight: 10,
    says: 'good reads, votes and accusations, and abilities used well',
  },
  fairness: {
    name: 'Fairness',
    weight: 10,
    says: 'whether both sides still had a real chance late in the game',
  },
} as const;
export type Part = keyof typeof PARTS;
export const PART_IDS = Object.keys(PARTS) as Part[];
/** Each part out of 10, to one decimal. */
export type Parts = Record<Part, number>;
export type Weights = Record<Part, number>;

/**
 * The version of the formula below, kept with every score. Raise it with any
 * change to a weight or to how the table's score is made of the players'.
 * Every saved game is then scored again from its saved parts (rescore.ts).
 * A score without a version is of the old way: five parts, all the same.
 */
export const FORMULA = 1;
/** What each part counts for, in percent. They add up to 100. */
export const WEIGHTS = Object.fromEntries(
  PART_IDS.map((p) => [p, PARTS[p].weight]),
) as Weights;
/**
 * The table's score is this much of its players' average, in percent. The
 * rest is the average of its unhappiest quarter, so that a great game for
 * three cannot hide five who were bored.
 */
export const AVERAGE = 70;

/** An estimate: nobody played, so nobody can be asked. */
export type Enjoyment = {
  score: number;
  parts: Parts;
  /** Missing for a score of the old way, whose parts were others. */
  formula?: number;
};
export type Scored = Enjoyment & { formula: number };

// Everything is counted in whole tenths, which add up exactly.
const tenths = (n: number) => Math.round(n * 10);
const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
const mean = (list: readonly number[]) => sum(list) / list.length;

/** A player's score out of 10 from their seven parts. */
export function scoreOf(parts: Parts, weights: Weights = WEIGHTS): number {
  const all = sum(PART_IDS.map((p) => weights[p]));
  return (
    Math.round(sum(PART_IDS.map((p) => tenths(parts[p]) * weights[p])) / all) /
    10
  );
}
/** The table's score from its players': 70% average, 30% unhappiest quarter. */
export function tableScore(scores: readonly number[]): number {
  const sorted = scores.map(tenths).toSorted((a, b) => a - b);
  const unhappy = sorted.slice(0, Math.ceil(sorted.length / 4));
  return (
    Math.round(
      (mean(sorted) * AVERAGE + mean(unhappy) * (100 - AVERAGE)) / 100,
    ) / 10
  );
}
/** Each part of the table: its players', on average. */
export const tableParts = (players: readonly Parts[]): Parts =>
  Object.fromEntries(
    PART_IDS.map((p) => [
      p,
      Math.round(mean(players.map((x) => tenths(x[p])))) / 10,
    ]),
  ) as Parts;

/**
 * The scores of a whole game from its players' parts, and from nothing else:
 * a game scored again from what D1 keeps comes out as one just played.
 */
export function scored(players: readonly Parts[]): {
  table: Scored;
  seats: Scored[];
} {
  const seats = players.map((parts) => ({
    score: scoreOf(parts),
    parts,
    formula: FORMULA,
  }));
  return {
    seats,
    table: {
      score: tableScore(seats.map((s) => s.score)),
      parts: tableParts(players),
      formula: FORMULA,
    },
  };
}
/** Whether a score is of the formula in use, and so may be averaged. */
export const isScored = (e: Enjoyment | null | undefined): e is Scored =>
  !!e && e.formula !== undefined;
