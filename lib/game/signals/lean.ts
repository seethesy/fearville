// What public evidence would change about one clue choice: the bounded
// difference it makes among the clues the scoring policy already holds for
// near ties, and the pick with it. It adds no clue, looks at no clue outside
// that close pool and works from seats alone, never from who holds which
// role, who is winning or who said what.
import { closeCalls, type Ranking } from '../storyteller/score.ts';
import { heatOf, type Projection } from './graph.ts';

/** The most public evidence can add to one clue's score. */
export const SOCIAL_CAP = 0.1;

/** Clues whose story thread has had its share: no more is drawn to it. */
const SPENT = ['thread-spent', 'thread-budget', 'thread-limit'];

export type Leaning = {
  id: string;
  /** Its score from the mechanics alone. */
  base: number;
  /** What public evidence adds, from 0 to `SOCIAL_CAP`. */
  difference: number;
  /** The controversy it speaks to, or why it earns nothing. */
  reason: string;
};
export type Lean = {
  /** The pick from the mechanics alone. */
  baseline: string | null;
  selected: string | null;
  why:
    | 'no-options'
    | 'no-evidence'
    /** Only one clue is close to the best. */
    | 'no-close-call'
    /** The round's story budget is spent: the neutral pick stands. */
    | 'no-budget'
    /** Evidence was weighed, and the mechanical pick is still the best. */
    | 'kept'
    | 'changed';
  /** The near ties, best first, as weighed. Empty when nothing was. */
  pool: Leaning[];
};

const round = (n: number) => Math.round(n * 1e6) / 1e6;

/**
 * Weighs the near ties of `ranking`. `baseline` is the clue the mechanics
 * give and `open` whether the story budget still lets a pick differ from the
 * neutral one. `seatsOf` names the seats a clue is about. Whatever the
 * evidence, a clue that is not a near tie is never picked, and equal sums
 * keep the mechanical order.
 */
export function lean(
  ranking: Ranking,
  baseline: string | null,
  open: boolean,
  seatsOf: (id: string) => readonly string[],
  evidence: Projection | null,
): Lean {
  const stays = (why: Lean['why'], pool: Leaning[] = []): Lean => ({
    baseline,
    selected: baseline,
    why,
    pool,
  });
  if (!ranking.ranked.length || !baseline) return stays('no-options');
  if (!open) return stays('no-budget');
  if (!evidence?.controversies.length) return stays('no-evidence');
  const close = closeCalls(ranking);
  // The mechanical pick leads its own near ties, or nothing is weighed.
  if (close.length < 2 || close[0].id !== baseline)
    return stays('no-close-call');
  const pool = close.map((c): Leaning => {
    if (SPENT.includes(c.features.connection.reason))
      return { id: c.id, base: c.score, difference: 0, reason: 'thread-spent' };
    const [first] = seatsOf(c.id)
      .map((seat) => ({ seat, heat: heatOf(evidence, seat) }))
      .sort((a, b) => b.heat - a.heat || (a.seat < b.seat ? -1 : 1));
    return first?.heat
      ? {
          id: c.id,
          base: c.score,
          difference: round(SOCIAL_CAP * Math.min(1, first.heat)),
          reason: 'controversy:' + first.seat,
        }
      : { id: c.id, base: c.score, difference: 0, reason: 'uncontested' };
  });
  const total = (l: Leaning) => round(l.base + l.difference);
  const best = pool.reduce((a, b) => (total(b) > total(a) ? b : a));
  return best.id === baseline
    ? stays('kept', pool)
    : { baseline, selected: best.id, why: 'changed', pool };
}
