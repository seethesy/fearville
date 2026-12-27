import type { Decision, Draw, Option } from './types.ts';

// cyrb53: an even 53-bit hash of short text, quick enough for the thousands
// of draws in a game. It guards nothing: a game's seed is in its log.
function hash53(text: string): number {
  let a = 0xdeadbeef,
    b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a =
    Math.imul(a ^ (a >>> 16), 2246822507) ^
    Math.imul(b ^ (b >>> 13), 3266489909);
  b =
    Math.imul(b ^ (b >>> 16), 2246822507) ^
    Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}
/** The draws of one seat in one game. */
export const drawsFor =
  (seed: string, who: string): Draw =>
  (label) =>
    hash53(`${seed}\n${who}\n${label}`) / 2 ** 53;
/** An even pick among `items`. */
export const pickOne = <T>(items: readonly T[], draw: number): T =>
  items[Math.min(items.length - 1, Math.floor(draw * items.length))];
export const clamp = (n: number) => Math.min(1, Math.max(0, n));
const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Settles one choice. `options` are the ones the CPU weighed; `legal` lists
 * every legal value when that is more than it weighed. By `randomness` it
 * takes any legal value at all, each as likely as the next, and says so.
 * Otherwise it takes the best score, and the seed settles a tie.
 */
export function settle<T>(
  options: Option<T>[],
  randomness: number,
  draw: Draw,
  legal: { value: T; label: string }[] = options,
): Decision<T> {
  const tie = (o: Option<T>) => draw('tie\n' + o.label);
  const ranked = options
    .map((o) => ({ ...o, score: round(clamp(o.score)) }))
    .sort((a, b) => b.score - a.score || tie(a) - tie(b));
  const rest = (taken: string) =>
    ranked
      .filter((o) => o.label !== taken)
      .map(({ label, score }) => ({ label, score }));
  if (draw('random') * 100 < randomness) {
    const any = pickOne(legal, draw('random pick'));
    return {
      value: any.value,
      label: any.label,
      why: 'Random choice.',
      score: ranked.find((o) => o.label === any.label)?.score ?? null,
      random: true,
      considered: rest(any.label),
      legal: legal.length,
    };
  }
  const best = ranked[0];
  return {
    value: best.value,
    label: best.label,
    why: best.why,
    score: best.score,
    random: false,
    considered: rest(best.label),
    legal: legal.length,
  };
}
