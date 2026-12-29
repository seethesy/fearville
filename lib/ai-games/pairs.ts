// Comparing the enjoyment score with people. An admin is shown two games and
// says which looked more fun. From those answers comes how often the score
// agrees, and which weights would agree best. It proposes and changes nothing:
// adopting weights is a change to enjoyment.ts.
import { drawsFor } from '../game/cpu/draw.ts';
import {
  AVERAGE,
  PART_IDS,
  tableParts,
  WEIGHTS,
  type Parts,
  type Weights,
} from './enjoyment.ts';

/** How many different pairs it takes before anything is said of them. */
export const NEEDED = 30;
export const ANSWERS = ['first', 'second', 'same', 'skip'] as const;
export type Answer = (typeof ANSWERS)[number];
/** An answer as it is kept, with each player's parts in both games. */
export type Answered = {
  first: number;
  second: number;
  answer: Answer;
  parts: [first: Parts[], second: Parts[]];
};

const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
const dot = (a: readonly number[], b: readonly number[]) =>
  sum(a.map((x, i) => x * b[i]));

// ----------------------------------------------------- the pair to ask next

/** A finished game that can be shown: it has a winner, a score and a log. */
export type Suitable = { id: number; players: number } & Parts;
/** How often a pair comes back the other way around: every so many answers. */
const AGAIN = 6;
/** How many games are looked at for one pair, of all there are. */
const POOL = 60;
/** What a pair adds: seven parts and the size of the table, on one scale. */
const difference = (a: Omit<Suitable, 'id'>, b: Omit<Suitable, 'id'>) => [
  ...PART_IDS.map((p) => (a[p] - b[p]) / 3),
  (a.players - b.players) / 6,
];
const tableOf = (players: readonly Parts[]) => ({
  ...tableParts(players),
  players: players.length,
});

/**
 * How much is still open about each direction games can differ in, as the
 * inverse of what the pairs so far have told. A pair is worth asking when it
 * differs where little has been asked: Sherman and Morrison's update adds one.
 */
function openness(asked: readonly (readonly number[])[]): number[][] {
  const size = PART_IDS.length + 1;
  const open = Array.from({ length: size }, (_, i) =>
    Array.from({ length: size }, (__, j) => Number(i === j)),
  );
  for (const d of asked) {
    const u = open.map((row) => dot(row, d));
    const by = 1 + dot(u, d);
    for (let i = 0; i < size; i++)
      for (let j = 0; j < size; j++) open[i][j] -= (u[i] * u[j]) / by;
  }
  return open;
}

const keyOf = (a: number, b: number) => `${Math.min(a, b)} ${Math.max(a, b)}`;
/**
 * The next pair for one admin, or null when every pair was asked. It follows
 * from `who` they are and what they answered, so another device of theirs
 * shows the same one.
 */
export function nextPair(
  who: string,
  answered: readonly Answered[],
  games: readonly Suitable[],
): [first: number, second: number] | null {
  const draw = drawsFor(who, `pair ${answered.length}`);
  const known = new Set(games.map((g) => g.id));
  const times = new Map<string, number>();
  for (const { first, second } of answered) {
    const key = keyOf(first, second);
    times.set(key, (times.get(key) ?? 0) + 1);
  }
  // Now and then one from a while ago, the other way around.
  if (answered.length % AGAIN === AGAIN - 1) {
    const old = answered
      .slice(0, -2)
      .find(
        (a) =>
          a.answer !== 'skip' &&
          times.get(keyOf(a.first, a.second)) === 1 &&
          known.has(a.first) &&
          known.has(a.second),
      );
    if (old) return [old.second, old.first];
  }
  const seen = new Map<number, number>();
  for (const a of answered)
    for (const id of [a.first, a.second]) seen.set(id, (seen.get(id) ?? 0) + 1);
  const pool = games
    .map((g) => ({ g, at: draw(`game ${g.id}`) + (seen.get(g.id) ?? 0) }))
    .toSorted((a, b) => a.at - b.at)
    .slice(0, POOL)
    .map(({ g }) => g);
  const open = openness(
    answered
      .filter((a) => a.answer !== 'skip')
      .map((a) => difference(tableOf(a.parts[0]), tableOf(a.parts[1]))),
  );
  let best: [Suitable, Suitable] | null = null;
  let most = -1;
  for (const [i, a] of pool.entries())
    for (const b of pool.slice(i + 1)) {
      if (times.has(keyOf(a.id, b.id))) continue;
      const d = difference(a, b);
      const worth =
        dot(
          d,
          open.map((row) => dot(row, d)),
        ) /
        (1 + (seen.get(a.id) ?? 0) + (seen.get(b.id) ?? 0));
      if (worth > most) [best, most] = [[a, b], worth];
    }
  if (!best) return null;
  const [a, b] = best;
  // Which one stands first is a toss, so that the better one is not always it.
  return draw('order') < 0.5 ? [a.id, b.id] : [b.id, a.id];
}

// ------------------------------------------------------ what the answers say

/**
 * What a table's score is made of under some weights: seven numbers whose
 * weighted sum it is. The unhappiest quarter is another under other weights.
 */
function blend(players: readonly Parts[], weights: readonly number[]) {
  const rows = players
    .map((p) => PART_IDS.map((id) => p[id]))
    .map((row) => ({ row, score: dot(row, weights) }))
    .toSorted((a, b) => a.score - b.score)
    .map(({ row }) => row);
  const unhappy = rows.slice(0, Math.ceil(rows.length / 4));
  const mean = (list: number[][], i: number) =>
    sum(list.map((row) => row[i])) / list.length;
  return PART_IDS.map(
    (_, i) =>
      (mean(rows, i) * AVERAGE + mean(unhappy, i) * (100 - AVERAGE)) / 100,
  );
}
const between = (a: Answered, weights: readonly number[]) => {
  const [x, y] = a.parts.map((players) => blend(players, weights));
  return x.map((n, i) => n - y[i]);
};
const share = (weights: Weights) => PART_IDS.map((p) => weights[p] / 100);
const CLOSE = 0.05;
/** Whether some weights say what the admin said: 1, 0, or a half for a draw. */
function agrees(a: Answered, weights: readonly number[]): number {
  const gap = dot(between(a, weights), weights);
  if (Math.abs(gap) < CLOSE) return 0.5;
  return Number(gap > 0 === (a.answer === 'first'));
}

const chance = (n: number) => 1 / (1 + Math.exp(-n));
/** How firmly a fit holds on to the weights in use when little speaks for others. */
const HOLD = 2;
const ROUNDS = 8;
const SWEEPS = 25;
/**
 * The numbers, none below 0, under which `rows` make what was `said`
 * likeliest: a logistic fit held to `near`, one number at a time.
 */
function settled(
  rows: readonly (readonly number[])[],
  said: readonly number[],
  near: readonly number[],
  from: readonly number[] = near,
): number[] {
  const v = [...from];
  const lean = rows.map((row) => dot(row, v));
  for (let sweep = 0; sweep < SWEEPS; sweep++)
    for (const i of v.keys()) {
      let slope = HOLD * (v[i] - near[i]);
      let bend = HOLD;
      for (const [j, row] of rows.entries()) {
        const p = chance(lean[j]);
        slope += (p - said[j]) * row[i];
        bend += p * (1 - p) * row[i] ** 2;
      }
      const next = Math.max(0, v[i] - slope / bend);
      for (const [j, row] of rows.entries()) lean[j] += (next - v[i]) * row[i];
      v[i] = next;
    }
  return v;
}
/**
 * The weights under which the answers are likeliest, as shares of 1. "About
 * the same" counts as half for each game.
 */
function fitted(answers: readonly Answered[]): number[] {
  const today = share(WEIGHTS);
  const said = answers.map((a) =>
    a.answer === 'first' ? 1 : a.answer === 'second' ? 0 : 0.5,
  );
  // First how sharply the weights in use would tell the games apart.
  const [sharp] = settled(
    answers.map((a) => [dot(between(a, today), today)]),
    said,
    [1],
  );
  const near = today.map((w) => w * sharp);
  let v = near;
  // The unhappiest quarter of a table depends on the weights, so each round
  // looks for it again.
  for (let round = 0; round < ROUNDS; round++)
    v = settled(
      answers.map((a) => between(a, v)),
      said,
      near,
      v,
    );
  const all = sum(v);
  return all > 0 ? v.map((n) => n / all) : today;
}

/** Whole percents in the same proportions that add up to exactly 100. */
function percents(shares: readonly number[]): Weights {
  const whole = shares.map((n) => Math.floor(n * 100));
  const left = 100 - sum(whole);
  const order = [...shares.keys()].toSorted(
    (a, b) => shares[b] * 100 - whole[b] - (shares[a] * 100 - whole[a]),
  );
  for (const i of order.slice(0, left)) whole[i]++;
  return Object.fromEntries(PART_IDS.map((p, i) => [p, whole[i]])) as Weights;
}

/** Between what share of all pairs the one in `of` lies, 95 times in 100. */
export function margin(part: number, of: number): [low: number, high: number] {
  if (!of) return [0, 1];
  const z = 1.96;
  const p = part / of;
  const by = 1 + z ** 2 / of;
  const middle = (p + z ** 2 / (2 * of)) / by;
  const wide =
    (z * Math.sqrt((p * (1 - p)) / of + z ** 2 / (4 * of ** 2))) / by;
  return [Math.max(0, middle - wide), Math.min(1, middle + wide)];
}
/** How likely `more` of so many tosses, or better, is by chance alone. */
function luck(more: number, less: number): number {
  const all = more + less;
  let ways = 1;
  let total = 0;
  for (let k = 0; k <= all; k++) {
    if (k >= more) total += ways;
    ways = (ways * (all - k)) / (k + 1);
  }
  return total / 2 ** all;
}

const FOLDS = 5;
/**
 * How unlikely the lead of new weights must be by chance before they count as
 * better. It is strict because the parts they are judged on share most of
 * their fits, and because the page is looked at again after more answers: of
 * admins who answer at random, about 1 in 100 is told so at any one look.
 */
const CHANCE = 0.01;
/** What the answers say of the score, once there are enough. */
export type Verdict = {
  /** The pairs with a favorite, and in how many the score had it too. A tie
   * of the score counts half. */
  decided: number;
  agreed: number;
  /** The share it may come to, given how few they are. */
  low: number;
  high: number;
  /** "About the same". They are in no figure above. */
  same: number;
  /** Pairs asked both ways around, and those answered the same way. */
  twice: number;
  alike: number;
  weights: Weights;
  /** Both on pairs their fit had not seen. */
  unseen: { today: number; proposed: number };
  /** Whether the proposed ones did better there by more than chance. */
  better: boolean;
};

/** The first answer to each pair, and the ones that came the other way. */
function told(answered: readonly (Answered & { admin?: string })[]) {
  const first = new Map<string, Answered>();
  let twice = 0;
  let alike = 0;
  for (const a of answered) {
    if (a.answer === 'skip') continue;
    const key = `${a.admin ?? ''} ${keyOf(a.first, a.second)}`;
    const before = first.get(key);
    if (!before) {
      first.set(key, a);
      continue;
    }
    twice++;
    const game = (x: Answered) =>
      x.answer === 'same' ? 0 : x.answer === 'first' ? x.first : x.second;
    if (game(before) === game(a)) alike++;
  }
  return { pairs: [...first.values()], twice, alike };
}
/** How many different pairs these answers are of. Skipping is no answer. */
export const pairsIn = (
  answered: readonly (Pick<Answered, 'first' | 'second' | 'answer'> & {
    admin?: string;
  })[],
) =>
  new Set(
    answered
      .filter((a) => a.answer !== 'skip')
      .map((a) => `${a.admin ?? ''} ${keyOf(a.first, a.second)}`),
  ).size;

/** The verdict of one admin's answers, or of several kept apart by name. */
export function verdictOf(
  answered: readonly (Answered & { admin?: string })[],
): Verdict | null {
  const { pairs, twice, alike } = told(answered);
  if (pairs.length < NEEDED) return null;
  const today = share(WEIGHTS);
  const decided = pairs.filter((a) => a.answer !== 'same');
  const agreed = sum(decided.map((a) => agrees(a, today)));
  const [low, high] = margin(agreed, decided.length);
  // Each pair is judged by weights fitted without it, whoever answered it.
  const keys = [...new Set(pairs.map((a) => keyOf(a.first, a.second)))];
  const fold = new Map(keys.map((k, i) => [k, i % FOLDS]));
  const foldOf = (a: Answered) => fold.get(keyOf(a.first, a.second));
  const unseen = { today: 0, proposed: 0 };
  let more = 0;
  let less = 0;
  for (let f = 0; f < FOLDS; f++) {
    const weights = fitted(pairs.filter((a) => foldOf(a) !== f));
    for (const a of decided.filter((x) => foldOf(x) === f)) {
      const [now, then] = [agrees(a, today), agrees(a, weights)];
      unseen.today += now;
      unseen.proposed += then;
      if (then > now) more++;
      if (then < now) less++;
    }
  }
  return {
    decided: decided.length,
    agreed,
    low,
    high,
    same: pairs.length - decided.length,
    twice,
    alike,
    weights: percents(fitted(pairs)),
    unseen,
    better: more > less && luck(more, less) < CHANCE,
  };
}
