import { LAB_EMPTY, LAB_UNITS, type Pour } from './lab.ts';
import type { Vial } from './types.ts';

/**
 * A stored Laboratory board in a few hundred characters: its vials, a slash
 * and a shortest solution. The vials that hold anything are listed bottom
 * liquid first, as letters separated by dots; the rest of the board's
 * `colors + LAB_EMPTY` vials are empty. The solution is two base-36 digits
 * for each pour: the vial poured from and the vial poured into. Shapes are
 * not stored, because every deal picks its own.
 */
export const labPoursStored = (code: string) => code.split('/')[1].length / 2;

export function encodeLab(vials: Vial[], solution: Pour[]) {
  // Full and part-filled vials first, so the empty ones need no text.
  const order = [...vials].sort(
    (a, b) => Number(!a.layers.length) - Number(!b.layers.length),
  );
  // Liquids are lettered in the order they appear.
  const liquids = [...new Set(order.flatMap((vial) => vial.layers))];
  const index = (id: string) =>
    order.findIndex((vial) => vial.id === id).toString(36);
  const filled = order
    .filter((vial) => vial.layers.length)
    .map((vial) =>
      vial.layers.map((c) => (liquids.indexOf(c) + 10).toString(36)).join(''),
    )
    .join('.');
  return `${filled}/${solution.map((move) => index(move.from) + index(move.to)).join('')}`;
}

export function decodeLab(
  code: string,
  { colors, units }: { colors: number; units: number },
): { vials: Vial[]; solution: Pour[] } {
  const [text, pours] = code.split('/');
  const filled = text.split('.');
  return {
    vials: Array.from({ length: colors + LAB_EMPTY }, (_, i) => ({
      id: `v${i}`,
      shape: 0,
      layers: (filled[i] ?? '').split('').map((c) => parseInt(c, 36) - 10),
      ...(units === LAB_UNITS ? {} : { units }),
    })),
    solution: (pours.match(/.{2}/g) ?? []).map((move) => ({
      from: `v${parseInt(move[0], 36)}`,
      to: `v${parseInt(move[1], 36)}`,
    })),
  };
}
