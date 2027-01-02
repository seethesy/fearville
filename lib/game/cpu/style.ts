// How each kind of player plays, whatever they know.
import type { Archetype, Draw, Option, Sight } from './types.ts';

export type Style = {
  /** How gladly it speaks, from 0 to 1. */
  talk: number;
  /** The day it is ready to say what its role is without being asked. */
  opens: number;
  /** Added to the score of nominating somebody. */
  nominate: number;
  /** Added to the score of a yes vote. */
  yes: number;
  /** How gladly it asks others what they know. */
  asks: number;
  /** Added to the wish to talk in private, and taken from the open table. */
  aside: number;
};
export const STYLES: Record<Archetype, Style> = {
  Sleuth: { talk: 0.6, opens: 2, nominate: 0, yes: 0, asks: 0.35, aside: 0.08 },
  Leader: {
    talk: 0.9,
    opens: 1,
    nominate: 0.15,
    yes: 0.05,
    asks: 0.2,
    aside: -0.12,
  },
  Follower: {
    talk: 0.45,
    opens: 2,
    nominate: -0.2,
    yes: 0.05,
    asks: 0,
    aside: 0,
  },
  Quiet: {
    talk: 0.15,
    opens: 3,
    nominate: -0.25,
    yes: -0.05,
    asks: -0.1,
    aside: 0.06,
  },
  Bluffer: {
    talk: 0.7,
    opens: 2,
    nominate: 0,
    yes: 0,
    asks: 0.05,
    aside: 0.05,
  },
  Chaotic: {
    talk: 0.7,
    opens: 1,
    nominate: 0.1,
    yes: 0.1,
    asks: 0.1,
    aside: 0,
  },
  Breaker: { talk: 0.4, opens: 2, nominate: 0.1, yes: 0.05, asks: 0, aside: 0 },
};

/**
 * The options as this kind of player sees them. A Chaotic player is moved by
 * a mood the seed draws for each option; a Breaker is drawn to whatever is
 * odd (`odd`, from 0 to 1). Nobody else changes the scores.
 */
export function tempered<T>(
  options: Option<T>[],
  { mind }: Pick<Sight, 'mind'>,
  draw: Draw,
  odd?: (o: Option<T>) => number,
): Option<T>[] {
  if (mind.cpu.archetype === 'Chaotic')
    return options.map((o) => {
      const mood = (draw('mood\n' + o.label) - 0.5) * 0.7;
      return {
        ...o,
        score: o.score + mood,
        why: mood > 0.15 ? `${o.why} And I feel like it.` : o.why,
      };
    });
  if (mind.cpu.archetype === 'Breaker' && odd)
    return options.map((o) => {
      const pull = odd(o);
      return {
        ...o,
        score: o.score + 0.5 * pull,
        why: pull >= 0.5 ? `Odd but allowed. ${o.why}` : o.why,
      };
    });
  return options;
}
