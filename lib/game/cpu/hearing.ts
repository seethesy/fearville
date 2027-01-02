// What one player has heard: every line said aloud, and every line said in
// private while they were there, in the order they came. What was said in a
// conversation they were not in is nowhere in it.
import { claimKey } from './talk-text.ts';
import type { Heard, PublicRecord, Sight, Spoken } from './types.ts';

type Listener = Pick<Sight, 'open' | 'mind'>;
type Merged = {
  open: readonly Spoken[];
  /** How many lines of each kind are in the list. */
  aloud: number;
  own: number;
  list: Spoken[];
};
const merged = new WeakMap<readonly Spoken[], Merged>();

/** Everything a seat heard. The list only grows, so it is kept and added to. */
export function heardBy({ open, mind }: Listener): readonly Spoken[] {
  const own = mind.heard;
  if (!own.length) return open.spoken;
  let kept = merged.get(own);
  if (kept?.open !== open.spoken || kept.aloud > open.spoken.length) {
    kept = { open: open.spoken, aloud: 0, own: 0, list: [] };
    merged.set(own, kept);
  }
  const { list } = kept;
  const add = (s: Spoken) => list.push({ ...s, n: list.length + 1 });
  while (kept.own < own.length || kept.aloud < open.spoken.length) {
    const next = own[kept.own];
    if (next && next.after <= kept.aloud) {
      add(next);
      kept.own++;
    } else if (kept.aloud < open.spoken.length) add(open.spoken[kept.aloud++]);
    else break;
  }
  return list;
}

/** The record of the table with what this seat heard in place of what
 * everybody did. */
export const known = (sight: Listener): PublicRecord =>
  sight.mind.heard.length
    ? { ...sight.open, spoken: heardBy(sight) as Spoken[] }
    : sight.open;

const unpacked = new WeakMap<readonly Spoken[], Heard[]>();
/**
 * Everything in `spoken`, each line from whoever it is about: what somebody
 * passed on counts as said by the player who told them, `via` them.
 */
export function facts(spoken: readonly Spoken[]): readonly Heard[] {
  let list = unpacked.get(spoken);
  if (!list) unpacked.set(spoken, (list = []));
  while (list.length < spoken.length) {
    const s = spoken[list.length];
    list.push(
      s.claim.kind === 'told'
        ? { ...s, by: s.claim.by, claim: s.claim.fact, via: s.by }
        : s,
    );
  }
  return list;
}
export const factKey = (s: Heard) => `${s.by} ${claimKey(s.claim)}`;

/** The others in the private conversation a seat is in, or null. */
export function company({ open, mind }: Listener): string[] | null {
  const room = open.rooms.find((r) => r.seats.includes(mind.seat));
  return room ? room.seats.filter((id) => id !== mind.seat) : null;
}

/**
 * What a seat knows that all of `others` have heard as well: said aloud, or in
 * private with every one of them there. Null stands for the whole table.
 */
export function shared(
  sight: Listener,
  others: readonly string[] | null,
): readonly Spoken[] {
  if (!sight.mind.heard.length) return sight.open.spoken;
  return heardBy(sight).filter(
    (s) => !s.with || others?.every((id) => s.with!.includes(id)),
  );
}

/** On how many days two players were seen together with few others about. */
export const daysTogether = (
  { together }: Pick<PublicRecord, 'together'>,
  a: string,
  b: string,
): number =>
  new Set(
    together.flatMap(({ day, seats }) =>
      seats.length <= FEW && seats.includes(a) && seats.includes(b)
        ? [day]
        : [],
    ),
  ).size;
/** More people than this is a crowd, and being in one says nothing. */
const FEW = 3;
