// How the figures of AI games are written, the same on the record page and in
// the summary that is downloaded.

const FEW = 20;
/** So few games that a win rate says how many it is from. */
export const isFew = (games: number) => games > 0 && games < FEW;
export const percent = (part: number, of: number) =>
  of ? `${Math.round((part / of) * 100)}%` : '–';
export const capital = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);
/** An average to one place. */
export const one = (n: number | null) => (n === null ? '–' : n.toFixed(1));
export const plural = (n: number, thing: string) =>
  `${n} ${thing}${n === 1 ? '' : 's'}`;
/** A win rate, with the number of games it is from when that is small. */
export const rate = (wins: number, of: number, games: number) =>
  percent(wins, of) + (isFew(games) ? ` (${plural(games, 'game')})` : '');
