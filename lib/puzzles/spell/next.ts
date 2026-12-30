import type { Level } from '../../rite/levels.ts';
import { dealSpell, letterSets, lettersOf, spelledBy } from './deal.ts';

/** What a player has met at a level: each set of letters with how often. */
export type Met = {
  times: ReadonlyMap<string, number>;
  /** The words of their last puzzles at any level. */
  recent: ReadonlySet<string>;
};
/** How many puzzles back a word still counts as met. */
export const RECENT_PUZZLES = 10;
/** Sets of letters looked at for one puzzle, and the boards of each. */
const SETS = 3;
const BOARDS = 6;
/**
 * The most seeds tried to find a set that is due. When one of 4,000 is left,
 * all of them miss it once in more than a million million times.
 */
const DRAWS = 120_000;

const newSeed = () => `night-${crypto.randomUUID().slice(0, 12)}`;

/**
 * A seed for a player's next puzzle. Its letters are among those dealt to them
 * least often, so none comes back before every other has been dealt, and of
 * a few boards it has the one with the fewest words of their last puzzles.
 */
export function nextSpell(
  level: Level,
  { times, recent }: Met,
  { draw = newSeed, sets = SETS, boards = BOARDS } = {},
) {
  const all = letterSets(level);
  const round = Math.min(...all.map((letters) => times.get(letters) ?? 0));
  let best: { seed: string; met: number } | undefined;
  const looked = new Set<string>();
  const due = all.filter((each) => (times.get(each) ?? 0) === round).length;
  for (let i = 0; i < DRAWS && looked.size < Math.min(sets, due); i++) {
    const stem = draw();
    const letters = lettersOf(stem, level);
    if ((times.get(letters) ?? 0) > round || looked.has(letters)) continue;
    looked.add(letters);
    const spelled = spelledBy(letters, level);
    for (let board = 1; board <= boards; board++) {
      const seed = `${stem}.${board}`;
      const { answer } = dealSpell(seed, level, { letters, spelled });
      const met = answer.words.filter((word) => recent.has(word)).length;
      if (!best || met < best.met) best = { seed, met };
      if (!met) break;
    }
    if (!best?.met) break;
  }
  return { seed: best?.seed ?? draw(), times: round + 1 };
}
