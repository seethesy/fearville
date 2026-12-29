// The laboratory shelves as a player meets them: each vial's spoken name,
// what a tap on a vial does and what a screen reader hears of a pour. The Night Rite and the Puzzle Room share these, so both follow the
// same rules in the same words.
import { pour, vialLocked, vialUnits, type Pour } from './lab.ts';
import type { Vial } from './types.ts';

/** Each liquid's colour and substance, by its number in `Vial.layers`. */
const LIQUID_NAMES = [
  'green with eyes',
  'red with bubbles',
  'blue with stars',
  'purple with smoke',
  'yellow with lightning',
  'teal with fish',
  'pink with spirals',
  'ink with runes',
  'orange with leaves',
  'silver with crosses',
];

/** Why a locked vial cannot be picked to pour from. */
export const LOCKED_VIAL_REASON =
  'That vial is full of one liquid and locked. Choose another vial to pour from.';

/** Why a picked vial cannot pour into another. */
export const REFUSED_POUR_REASON =
  'That pour is not possible. Use an empty vial or a matching top substance with room remaining.';

const units = (count: number) => `${count} ${count === 1 ? 'unit' : 'units'}`;

/**
 * A vial's spoken name: its number on the shelves, its liquids from the
 * bottom up and the room left. For example "Vial 2, from the bottom: 1 unit
 * of red with bubbles, 2 units of green with eyes; room for 1 more unit".
 */
export function vialName(vial: Vial, number: number, selected = false) {
  const runs: { color: number; count: number }[] = [];
  for (const color of vial.layers) {
    const top = runs.at(-1);
    if (top?.color === color) top.count++;
    else runs.push({ color, count: 1 });
  }
  const room = vialUnits(vial) - vial.layers.length;
  const start = `Vial ${number}${selected ? ', selected source' : ''}`;
  if (!runs.length) return `${start}: empty; room for ${units(room)}`;
  const contents = runs
    .map(({ color, count }) => `${units(count)} of ${LIQUID_NAMES[color]}`)
    .join(', ');
  const left = vialLocked(vial)
    ? 'full and locked'
    : room > 0
      ? `room for ${room} more ${room === 1 ? 'unit' : 'units'}`
      : 'full';
  return `${start}${runs.length > 1 ? ', from the bottom' : ''}: ${contents}; ${left}`;
}

/** A vial's number on the shelves, as its spoken name has it. */
export const numberOf = (vials: Vial[], id: string) =>
  vials.findIndex((vial) => vial.id === id) + 1;

export type VialTap =
  /** Picks the vial to pour from. */
  | { kind: 'pick' }
  /** Puts the picked vial back. */
  | { kind: 'drop' }
  /** Refused: nothing pours out of a locked vial. */
  | { kind: 'locked' }
  /** Pours the picked vial into this one; `after` is null when refused. */
  | { kind: 'pour'; after: Vial[] | null };

/** What a tap (or Enter or Space) on a vial does while `from` is picked. */
export function tapVial(vials: Vial[], from: string, vial: Vial): VialTap {
  if (from === vial.id) return { kind: 'drop' };
  if (from) return { kind: 'pour', after: pour(vials, { from, to: vial.id }) };
  return { kind: vialLocked(vial) ? 'locked' : 'pick' };
}

/** Whether two shelves hold the same liquids in the same vials. */
export const sameShelves = (a: Vial[], b: Vial[]) =>
  a.length === b.length &&
  a.every(
    (vial, i) =>
      vial.id === b[i].id && vial.layers.join() === b[i].layers.join(),
  );

/**
 * Names the vials that are locked in `after` and were not in `before`, or
 * nothing. An undone pour only ever unlocks, so it says nothing.
 */
export const lockNotice = (before: Vial[], after: Vial[]) =>
  after
    .flatMap((vial, i) => {
      const old = before.find((entry) => entry.id === vial.id);
      return old && !vialLocked(old) && vialLocked(vial)
        ? `Vial ${i + 1} is full of ${LIQUID_NAMES[vial.layers[0]]} and locked.`
        : [];
    })
    .join(' ');

/** What a screen reader hears of a pour: the two vials, and a lock it made. */
export const pourNotice = ({ from, to }: Pour, before: Vial[], after: Vial[]) =>
  [
    `Poured vial ${numberOf(before, from)} into vial ${numberOf(before, to)}.`,
    lockNotice(before, after),
  ]
    .filter(Boolean)
    .join(' ');
