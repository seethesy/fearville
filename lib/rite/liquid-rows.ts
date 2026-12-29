// Where each unit of liquid in a vial is drawn: how high it stands and how its
// picture covers it. Lengths are in the vial's own coordinates turned level
// with the liquid (by `-tilt`), x right and y down.
import { liquidLevel } from './liquid-surface.ts';
import type { VialRow } from './pour-motion.ts';
import { VIAL_FOOT, type Glass } from './vial-layout.ts';

/**
 * A liquid's picture, in its own units. Its uneven upper edge waves about the
 * liquid's level, `above` units below the picture's top, and strays at most
 * `wave` units from it. It is clear over that edge and solid under it.
 */
export const LIQUID_PICTURE = { width: 60, height: 38, above: 6, wave: 2.2 };
const BELOW = LIQUID_PICTURE.height - LIQUID_PICTURE.above;
/** A row grows out from behind the one under it over this part of a unit. */
const EMERGES = 0.15;

/**
 * The size of one of the picture's units: every row reaches past the deepest
 * dip of the edge under it, and one picture spans the glass from side to side.
 */
export const liquidScale = ({ width, unit }: Glass) =>
  Math.max(
    unit / (BELOW - LIQUID_PICTURE.wave - 0.3),
    (width * 1.02) / LIQUID_PICTURE.width,
  );

export type PlacedRow = {
  color: number;
  /** Where its uneven edge waves about. */
  level: number;
  /** The top and the height its picture is drawn at. */
  top: number;
  height: number;
  /** The part of that height, 0 to 1, that nothing under it covers. */
  shown: number;
  /** Its flat color, for a picture still loading, starts under every dip. */
  body: number;
  /** 0 to 1: how much of the surface's far side shows behind its edge. */
  far: number;
};
export type PlacedLiquid = {
  scale: number;
  left: number;
  right: number;
  bottom: number;
  /** The middle of the vial's floor, where a picture is centred. */
  middle: number;
  /** Bottom first, as the vial's rows. */
  rows: PlacedRow[];
};

export function placeLiquid(
  glass: Glass,
  rows: readonly VialRow[],
  tilt = 0,
): PlacedLiquid {
  const { width, height, unit } = glass;
  const { above, wave } = LIQUID_PICTURE;
  const floor = height - VIAL_FOOT,
    cos = Math.cos(tilt),
    sin = Math.sin(tilt),
    scale = liquidScale(glass);
  const corners = [
    [0, 0],
    [width, 0],
    [0, floor],
    [width, floor],
  ];
  const across = corners.map(([x, y]) => x * cos - y * sin),
    bottom = Math.max(...corners.map(([x, y]) => x * sin + y * cos)) + 1;
  const emerged = (row: number) =>
    row < rows.length ? Math.min(1, rows[row].amount / EMERGES) : 0;

  let volume = 0,
    // What the row above has to cover: the glass's floor, then each edge.
    under = bottom;
  const placed = rows.map(({ color, amount }, row): PlacedRow => {
    volume += amount * unit * width;
    const out = emerged(row),
      level =
        // A row that has only begun hides behind the edge under it.
        2 * wave * scale * (1 - out) -
        liquidLevel(width, -60, floor, tilt, volume);
    // In a tipped vial's corner a unit stands taller than its picture.
    const tall = scale * Math.max(1, (under - level) / (BELOW * scale));
    const top = level - above * tall,
      drawn = LIQUID_PICTURE.height * tall,
      shown = Math.min(1, Math.max(0, (under + 0.5 - top) / drawn));
    under = level + wave * tall;
    return {
      color,
      level,
      top,
      height: drawn,
      shown,
      body: under + 0.3,
      far: out * (1 - emerged(row + 1)),
    };
  });
  return {
    scale,
    left: Math.min(...across),
    right: Math.max(...across),
    bottom,
    middle: (width / 2) * cos - floor * sin,
    rows: placed,
  };
}
