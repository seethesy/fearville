import { LAB_EMPTY, LAB_UNITS, type Pour } from './lab.ts';
import type { Vial } from './types.ts';

/**
 * A stored Laboratory board in a few hundred characters. `vials` lists the
 * vials that hold anything, bottom liquid first, as letters separated by
 * dots; the rest of the board's `colors + LAB_EMPTY` vials are empty.
 * `solution` is a shortest solution, two base-36 digits for each pour: the
 * vial poured from and the vial poured into. Shapes are not stored, because
 * every deal picks its own.
 */
export type LabCode = {
  colors: number;
  units: number;
  vials: string;
  solution: string;
};

export function encodeLab(vials: Vial[], solution: Pour[]) {
  // Full and part-filled vials first, so the empty ones need no text.
  const order = [...vials].sort(
    (a, b) => Number(!a.layers.length) - Number(!b.layers.length),
  );
  // Liquids are lettered in the order they appear.
  const liquids = [...new Set(order.flatMap((vial) => vial.layers))];
  const index = (id: string) =>
    order.findIndex((vial) => vial.id === id).toString(36);
  return {
    vials: order
      .filter((vial) => vial.layers.length)
      .map((vial) =>
        vial.layers.map((c) => (liquids.indexOf(c) + 10).toString(36)).join(''),
      )
      .join('.'),
    solution: solution
      .map((move) => index(move.from) + index(move.to))
      .join(''),
  };
}

export function decodeLab(code: LabCode): { vials: Vial[]; solution: Pour[] } {
  const filled = code.vials.split('.');
  return {
    vials: Array.from({ length: code.colors + LAB_EMPTY }, (_, i) => ({
      id: `v${i}`,
      shape: 0,
      layers: (filled[i] ?? '').split('').map((c) => parseInt(c, 36) - 10),
      ...(code.units === LAB_UNITS ? {} : { units: code.units }),
    })),
    solution: Array.from({ length: code.solution.length / 2 }, (_, i) => ({
      from: `v${parseInt(code.solution[i * 2], 36)}`,
      to: `v${parseInt(code.solution[i * 2 + 1], 36)}`,
    })),
  };
}
