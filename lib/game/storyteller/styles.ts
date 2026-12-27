// The AI Storyteller's styles: how much each of the five parts of a clue's
// score counts, in percent. Real tables are always run Balanced, by the
// policy's own weights (score.ts). Only an AI game may name another.
import type { Feature } from './score.ts';

export const STYLE_PARTS = [
  'connection',
  'deduction',
  'pacing',
  'opportunity',
  'variety',
] as const satisfies readonly Feature[];
/** Percent for each part. They add up to 100. */
export type StyleWeights = Record<Feature, number>;

const style = (
  connection: number,
  deduction: number,
  pacing: number,
  opportunity: number,
  variety: number,
): StyleWeights => ({ connection, deduction, pacing, opportunity, variety });
export const STYLES = {
  balanced: { name: 'Balanced', weights: style(30, 30, 15, 15, 10) },
  generous: { name: 'Generous', weights: style(20, 50, 10, 10, 10) },
  stingy: { name: 'Stingy', weights: style(30, 0, 30, 20, 20) },
  dramatic: { name: 'Dramatic', weights: style(35, 10, 35, 15, 5) },
  /** Scores nothing: every open pick is drawn evenly by the seed. */
  neutral: { name: 'Neutral', weights: null },
} as const;
export type StyleId = keyof typeof STYLES;
/** What an AI game keeps from its start to its end. */
export type StorytellerStyle = {
  style: StyleId | 'custom';
  /** Null for the style that scores nothing. */
  weights: StyleWeights | null;
};
export const isStyle = (id: unknown): id is StyleId =>
  typeof id === 'string' && Object.hasOwn(STYLES, id);
export const styleOf = (id: StyleId): StorytellerStyle => ({
  style: id,
  weights: STYLES[id].weights && { ...STYLES[id].weights },
});

/**
 * Whole percents in the same proportions that add up to exactly 100. Null
 * when every weight is 0 or one is no number from 0 up.
 */
export function scaled(weights: StyleWeights): StyleWeights | null {
  const given = STYLE_PARTS.map((p) => weights[p]);
  if (given.some((n) => !Number.isFinite(n) || n < 0)) return null;
  const total = given.reduce((a, b) => a + b, 0);
  if (!total) return null;
  const exact = given.map((n) => (n / total) * 100);
  const whole = exact.map(Math.floor);
  // What rounding down left over goes to the parts that lost the most.
  const left = 100 - whole.reduce((a, b) => a + b, 0);
  const order = exact
    .map((n, i) => ({ i, lost: n - whole[i] }))
    .sort((a, b) => b.lost - a.lost || a.i - b.i);
  for (const { i } of order.slice(0, left)) whole[i]++;
  return Object.fromEntries(
    STYLE_PARTS.map((p, i) => [p, whole[i]]),
  ) as StyleWeights;
}
/** The same weights as the shares of 1 a score is made with. */
export const shares = (weights: StyleWeights): Record<Feature, number> =>
  Object.fromEntries(STYLE_PARTS.map((p) => [p, weights[p] / 100])) as Record<
    Feature,
    number
  >;
