import { boardSize } from './board.ts';
import { LAB_UNITS, vialLocked } from './lab.ts';
import type { Block, BoardSize, Vial } from './types.ts';

// Text that is equal for two starting boards exactly when they are the same
// puzzle under other names: block names and skins, liquid colours, the order
// of the vials, or an Escape board turned upside down.

/** Boards with the gate in the middle row are the same puzzle upside down. */
const FLIPS = (size: BoardSize) => size % 2 === 1;

export function sameEscape(board: { size?: BoardSize; blocks: Block[] }) {
  const size = boardSize(board);
  const text = (flip: boolean) =>
    board.blocks
      .map(({ x, y, len, horiz }) => {
        const top = flip ? size - (horiz ? 1 : len) - y : y;
        return `${x}${top}${len}${horiz ? 'h' : 'v'}`;
      })
      .sort()
      .join('');
  const plain = text(false);
  if (!FLIPS(size)) return `${size}:${plain}`;
  const flipped = text(true);
  return `${size}:${flipped < plain ? flipped : plain}`;
}

type Names = Map<number, number>;
/** Splits liquids that stand in different places until nothing more splits. */
function refine(vials: number[][], names: Names): Names {
  for (let count = 0; ;) {
    const marks = new Map([...names.keys()].map((c) => [c, [] as string[]]));
    for (const layers of vials) {
      const text = layers.map((c) => names.get(c)).join();
      layers.forEach((c, i) => marks.get(c)!.push(`${text}@${i}`));
    }
    const signs = new Map(
      [...marks].map(([c, places]) => [
        c,
        `${String(names.get(c)).padStart(3, '0')}|${places.sort().join(';')}`,
      ]),
    );
    const order = [...new Set(signs.values())].sort();
    names = new Map([...signs].map(([c, sign]) => [c, order.indexOf(sign)]));
    if (order.length === count) return names;
    count = order.length;
  }
}
function firstNames(vials: number[][], names: Names): string {
  const settled = refine(vials, names);
  const byName = new Map<number, number[]>();
  for (const [c, name] of settled)
    byName.set(name, [...(byName.get(name) ?? []), c]);
  const tied = [...byName.entries()]
    .sort(([a], [b]) => a - b)
    .find(([, liquids]) => liquids.length > 1)?.[1];
  if (!tied)
    return vials
      .map((layers) => layers.map((c) => settled.get(c)!.toString(36)).join(''))
      .sort()
      .join('.');
  // Alike so far: name each of them first in turn and keep the earliest text.
  return tied
    .map((first) =>
      firstNames(
        vials,
        new Map(
          [...settled].map(([c, name]) => [c, c === first ? 0 : name + 1]),
        ),
      ),
    )
    .sort()[0];
}
export function sameLaboratory(vials: Vial[]) {
  // Finished vials are all alike, whichever liquid each holds.
  const open = vials.filter((vial) => !vialLocked(vial));
  const layers = open.map((vial) => vial.layers).filter((all) => all.length);
  const names: Names = new Map(layers.flat().map((c) => [c, 0]));
  return `${vials[0]?.units ?? LAB_UNITS}:${vials.length - open.length}:${open.length - layers.length}:${firstNames(layers, names)}`;
}
