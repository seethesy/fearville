import { reveal, type Edge, type Field, type Pen } from '../canvas.ts';
import {
  beam,
  drops,
  dust,
  glyph,
  HOT,
  glow,
  sparks,
  tail,
} from '../effects.ts';
import { RESTING, type Cast, type Frame, type StoneLook } from '../frame.ts';
import { bump, curve, ease, mix, part, type Point } from '../math.ts';
import type { Table, Tile } from '../table.ts';

/** A stone in or out of the light bit by bit, as its field has come. */
export const lightBy = (
  look: StoneLook,
  order: Field,
  come: number,
  edge: Edge,
) => {
  look.mask = (pen, lit) =>
    reveal(pen, lit, [-45, -45, 90, 90], order, come, edge);
};
export const pathOf = (table: Table, stones: readonly number[]) =>
  stones.map((i): Point => [...table.stones[i]]);

/** The cast letters leave the stones, the line and the row under the grid. */
export function letGo(
  frame: Frame,
  cast: Cast,
  t: number,
  { hold = 0, fade = 0.22, line = true } = {},
) {
  const gone = 1 - ease.both(part(t, hold, hold + fade));
  for (const i of cast.stones) {
    const look = frame.stone(i, cast.no);
    look.lit ??= gone;
    look.halo ??= gone;
    look.lift ??= RESTING * gone;
  }
  if (line)
    fadeLine(frame, cast, 1 - part(t, hold * 0.6, hold * 0.6 + fade * 0.8));
  fadeNow(frame, cast, 1 - part(t, hold, hold + fade));
}
export function fadeLine(frame: Frame, cast: Cast, alpha: number) {
  if (alpha > 0)
    frame.on('line', (pen) =>
      beam(pen, pathOf(frame.table, cast.stones), { alpha }),
    );
}
export function fadeNow(frame: Frame, cast: Cast, alpha: number) {
  frame.fx.now = { text: cast.word.toUpperCase(), alpha };
}
/** The line and the letters stay until `until`, then fade. */
export function holdLine(
  frame: Frame,
  cast: Cast,
  t: number,
  until: number,
  fade = 0.22,
) {
  const alpha = 1 - part(t, until, until + fade);
  fadeLine(frame, cast, alpha);
  fadeNow(frame, cast, alpha);
}

/** The tiles of the word cast, first letter first. */
export const tilesOf = (frame: Frame, { slot }: Cast): Tile[] =>
  slot === undefined ? [] : frame.table.slots[slot];

/** A letter lands on its tile `since` seconds ago; below 0 it is on its way. */
export function land(
  frame: Frame,
  tile: Tile,
  cast: Cast,
  since: number,
  flash = 1,
) {
  const look = frame.tile(tile);
  look.in ||= since >= 0 || frame.litBefore(tile, cast.slot!);
  look.lit = look.in ? 1 : 0;
  if (since < 0) return;
  look.flash = Math.max(
    look.flash ?? 0,
    flash * (1 - ease.out(part(since, 0, 0.34))),
  );
  look.brighter = 1 + 0.6 * (1 - part(since, 0, 0.4));
  look.scale = 1 + 0.09 * bump(part(since, 0, 0.2));
}

export type Path = (at: number) => Point;
/** From a stone to its tile, thrown up to one side and then the other. */
export const thrown = (j: number, from: Point, to: Tile): Path => {
  const high: Point = [
    mix(from[0], to.x, 0.35) + (j % 2 ? 64 : -64),
    mix(from[1], to.y, 0.5) - 30,
  ];
  return (k) => curve([from[0], from[1] - 6], high, [to.x, to.y], k);
};
type Flight = {
  /** When the jth letter leaves, and for how long it is in the air. */
  leaves: (j: number) => number;
  lasts: (j: number) => number;
  path?: (j: number, from: Point, to: Tile) => Path;
  /** How much larger a letter gets on its way. */
  swell?: number;
  spin?: number;
  trail?: boolean;
  sparkCount?: number;
};
/** Letters leave their stones and land on their tiles. */
export function fly(
  frame: Frame,
  cast: Cast,
  t: number,
  {
    leaves,
    lasts,
    path = thrown,
    swell = 0.3,
    spin = 0.5,
    trail = true,
    sparkCount = 10,
  }: Flight,
) {
  const { table } = frame;
  const tiles = tilesOf(frame, cast);
  cast.stones.forEach((i, j) => {
    const start = leaves(j);
    const long = lasts(j);
    const k = part(t, start, start + long);
    const tile = tiles[j];
    const way = path(j, table.stones[i], tile);
    const look = frame.stone(i, cast.no);
    const landed = t - start - long;
    look.lit ??= 1 - part(t, start, start + 0.06);
    look.halo ??= 1 - part(t, start, start + 0.2);
    look.lift ??= RESTING * (1 - part(t, start, start + 0.25));
    land(frame, tile, cast, landed);
    frame.on('over', (pen) => {
      if (k > 0 && k < 1) {
        const at = ease.both(k);
        const [x, y] = way(at);
        if (trail)
          tail(pen, way, at, {
            radius: 15,
            length: 0.2,
            count: 18,
            alpha: 0.75,
          });
        glyph(
          pen,
          cast.word[j],
          x,
          y,
          letterSize(table, at) * (1 + swell * bump(k)),
          {
            turn: spin * Math.sin(k * Math.PI) * (j % 2 ? 1 : -1),
          },
        );
      }
      sparks(pen, {
        count: sparkCount,
        seed: j + 3,
        t: landed,
        life: 0.36,
        x: tile.x,
        y: tile.y,
        speed: 135,
        gravity: 240,
      });
      dust(pen, tile.x, tile.y, landed, j);
    });
  });
}
/** A letter's size on its way from a stone (0) to a tile (1). */
export const letterSize = ({ stone, unit }: Table, at: number) =>
  mix(54 * stone, 36 * unit, at);

export const flashAt = (
  pen: Pen,
  x: number,
  y: number,
  k: number,
  radius: number,
) => {
  if (k > 0 && k < 1) glow(pen, x, y, radius, HOT, 1 - k);
};
/** Every stone comes up out of the brew, one after another from `from`. */
export function surface(frame: Frame, t: number, from: number, step: number) {
  frame.table.stones.forEach(([x, y], i) => {
    const look = frame.fx.stones[i];
    const since = t - from - i * step;
    const up = ease.out(part(since, 0, 0.42));
    look.sink = 1 - up;
    if (since <= 0) look.hide = true;
    look.lift = 0.5 * bump(part(since, 0.2, 0.6));
    look.wet = 1 - part(since, 0.35, 0.8);
    look.turn =
      0.1 *
      Math.exp(-5 * Math.max(0, since)) *
      Math.sin(4 * Math.PI * Math.max(0, since)) *
      (i % 2 ? 1 : -1);
    frame.ripple(x, y, since, { strength: 0.8, life: 0.6 });
    frame.on('over', (pen) => splash(pen, x, y + 4, since - 0.05, i + 11));
  });
}
export const splash = (
  pen: Pen,
  x: number,
  y: number,
  t: number,
  seed: number,
) =>
  drops(pen, { count: 5, seed, t, x, y, speed: 115, radius: 2.5, apart: 50 });
