// Whether a finished game has its log, and whether it could do without. The
// figures never need a log: only a score that is not worked out yet does.
import { FORMULA } from './enjoyment.ts';
import type { GameRow } from './library.ts';

export const LOG_STATES = ['kept', 'held', 'none'] as const;
/**
 * `kept`: it is here, and can be removed. `held`: it is here, and stays until
 * the parts of the score are saved. `none`: an admin removed it, or the game
 * was given up and never had one.
 */
export type LogState = (typeof LOG_STATES)[number];
export function logState(
  game: Pick<GameRow, 'state' | 'formula' | 'checks_tried' | 'log_gone'>,
): LogState {
  if (game.checks_tried === null || game.log_gone !== null) return 'none';
  return game.state === 'won' && game.formula !== FORMULA ? 'held' : 'kept';
}
/** The same of a game `g` in SQL, for those whose log can be removed. */
export const REMOVABLE = `g.checks_tried IS NOT NULL AND g.log_gone IS NULL
  AND NOT (g.state='won' AND g.formula IS NOT ${FORMULA})`;

/** The numbers of games, by whether they have their logs. */
export type Picked = Record<LogState, number[]>;
export const pickedOf = (
  games: Iterable<readonly [id: number, state: LogState]>,
): Picked => {
  const picked: Picked = { kept: [], held: [], none: [] };
  for (const [id, state] of games) picked[state].push(id);
  return picked;
};
export const countOf = (picked: Picked) =>
  LOG_STATES.reduce((n, s) => n + picked[s].length, 0);

/** Numbers in few words: "3, 7 to 12 and 20". Past `most` it says how many more. */
export function inWords(numbers: readonly number[], most = 8): string {
  const runs: [from: number, to: number][] = [];
  for (const n of numbers.toSorted((a, b) => a - b)) {
    const last = runs.at(-1);
    if (last && n === last[1] + 1) last[1] = n;
    else runs.push([n, n]);
  }
  const words = runs
    .slice(0, most)
    .map(([from, to]) =>
      to > from + 1
        ? `${from} to ${to}`
        : to > from
          ? `${from}, ${to}`
          : String(from),
    );
  const rest = runs.slice(most).reduce((n, [from, to]) => n + to - from + 1, 0);
  if (rest) words.push(`${rest} more`);
  return words.length > 1
    ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`
    : words.join('');
}
