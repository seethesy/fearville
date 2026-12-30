/*
 * What can happen in the cauldron, and which of them a cast plays. The names
 * are those of the sounds as well (`spell.<moment>`).
 */
/** How long each moment lasts, in seconds. */
export const SECONDS = {
  first: 0.6,
  join: 0.75,
  back: 0.8,
  embers: 1.45,
  irons: 2.2,
  fireflies: 2.2,
  quill: 1.6,
  burn: 1.5,
  seep: 1.4,
  carry: 1.8,
  wrong: 1,
  glint: 0.9,
  hop: 1.05,
  coals: 1.3,
  extra: 1,
  stir: 1.5,
  dunk: 1.45,
  trade: 1.6,
  line: 1.9,
  open: 3,
  ring: 1.8,
  last: 2.4,
  win: 3.1,
  concede: 4.5,
} as const;
export type Moment = keyof typeof SECONDS;

export type WordMoment = 'embers' | 'irons' | 'fireflies' | 'ring' | 'last';
/** A word that is right goes to its squares: by its length, but the one with
 * every letter and the last one have a moment of their own. */
export function wordMoment(
  length: number,
  letters: number,
  last: boolean,
): WordMoment {
  if (last) return 'last';
  if (length === letters) return 'ring';
  return length > 4 ? 'irons' : length > 3 ? 'embers' : 'fireflies';
}

export type FillMoment = 'quill' | 'burn' | 'seep' | 'carry';
/** Then its blank in the verse fills. The quill and the seeping ink take
 * turns; `before` is which of the two came last. */
export function fillMoment(
  after: WordMoment,
  before: FillMoment | undefined,
): FillMoment {
  if (after === 'fireflies') return 'carry';
  if (after === 'irons' || after === 'last') return 'burn';
  return before === 'quill' ? 'seep' : 'quill';
}

/** A placed word cast again, by how often that word was. */
export const againMoment = (times: number) =>
  times <= 1 ? 'glint' : times === 2 ? 'hop' : 'coals';

export type ShuffleMoment = 'stir' | 'dunk' | 'trade';
const SHUFFLES: readonly ShuffleMoment[] = ['stir', 'dunk', 'trade'];
/** Any of the three, but never the same one twice in a row. */
export function shuffleMoment(
  before: ShuffleMoment | undefined,
  random: () => number = Math.random,
) {
  const open = SHUFFLES.filter((moment) => moment !== before);
  return open[Math.floor(random() * open.length)];
}

/** For each stone, the stone its next letter comes from. Hardly any letter
 * stays where it is, so every shuffle shows a new ring. */
export function shuffled(count: number, random: () => number = Math.random) {
  for (;;) {
    const order = Array.from({ length: count }, (_, i) => i);
    for (let i = count - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    if (order.filter((from, to) => from !== to).length >= count - 1)
      return order;
  }
}
