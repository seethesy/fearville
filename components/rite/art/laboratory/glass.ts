// One clear glass vial and the liquid in it, drawn on a canvas. Everything is
// drawn in the vial's own coordinates: its top left corner is 0, 0.
import { liquidLevel } from '@/lib/rite/liquid-surface';
import {
  VIAL_FOOT,
  VIAL_LIP,
  VIAL_NECK,
  type Glass,
} from '@/lib/rite/vial-layout';
import { LIQUIDS, liquidPicture, pictureWidth } from './liquids';

/** One unit of liquid, bottom first in a list. `amount` is 0 to 1. */
export type VialRow = { color: number; amount: number };
export const wholeRows = (layers: readonly number[]): VialRow[] =>
  layers.map((color) => ({ color, amount: 1 }));

/** `picked` is lifted to pour; `marked` can take the pour or is in a hint. */
export type GlassOutline = 'plain' | 'picked' | 'marked';
const OUTLINES: Record<
  GlassOutline,
  { line: string; width: number; rim: string; strength: number }
> = {
  plain: { line: '#dff1ffcc', width: 1.4, rim: '#e6f5ff', strength: 0.88 },
  picked: { line: '#ffd97a', width: 2.6, rim: '#ffe39a', strength: 1 },
  marked: { line: '#ffffff', width: 2.2, rim: '#ffffff', strength: 1 },
};
const SHADE = '#03070a';

const bottomRadius = (width: number) => Math.min(width * 0.42, 20);

/** The glass: open at the lip, round at the bottom. */
export function traceGlass(
  ctx: CanvasRenderingContext2D,
  { width, height }: Glass,
) {
  const radius = bottomRadius(width);
  ctx.beginPath();
  ctx.moveTo(1, VIAL_LIP);
  ctx.lineTo(1, height - radius - 1);
  ctx.arcTo(1, height - 1, 1 + radius, height - 1, radius);
  ctx.lineTo(width - 1 - radius, height - 1);
  ctx.arcTo(width - 1, height - 1, width - 1, height - radius - 1, radius);
  ctx.lineTo(width - 1, VIAL_LIP);
}

/** The dark inside of the glass, behind the liquid. */
export function drawGlassBack(ctx: CanvasRenderingContext2D, glass: Glass) {
  traceGlass(ctx, glass);
  ctx.fillStyle = '#050d118c';
  ctx.fill();
}

/** How many device pixels one CSS pixel covers in this drawing. */
function density(ctx: CanvasRenderingContext2D) {
  const { a, b } = ctx.getTransform();
  return Math.hypot(a, b);
}

type LiquidMotion = {
  /** How far the vial is turned, in radians; the surface stays level. */
  tilt?: number;
  /** Moves the picture in one row sideways, for liquid that stirs. */
  sway?: (row: number) => number;
};

/**
 * The liquid, each row's picture over its flat color, so a row still shows
 * before its picture has loaded. Rows are drawn from the top one down: each
 * covers the end of the one above it, which keeps one clean edge between them.
 */
export function drawLiquid(
  ctx: CanvasRenderingContext2D,
  glass: Glass,
  rows: readonly VialRow[],
  { tilt = 0, sway }: LiquidMotion = {},
) {
  if (!rows.length) return;
  const { width, height, unit } = glass;
  const floor = height - VIAL_FOOT,
    rim = -60;
  const cos = Math.cos(tilt),
    sin = Math.sin(tilt);
  let volume = 0;
  const surfaces = rows.map(({ amount }) => {
    volume += amount * unit * width;
    return -liquidLevel(width, rim, floor, tilt, volume);
  });
  // The corners of the vial once the drawing is turned level.
  const across = (x: number, y: number) => x * cos - y * sin;
  const down = (x: number, y: number) => x * sin + y * cos;
  const sides = [
    across(0, rim),
    across(width, rim),
    across(0, floor),
    across(width, floor),
  ];
  const left = Math.min(...sides) - 2,
    right = Math.max(...sides) + 2;
  const bottom =
    Math.max(down(0, floor), down(width, floor), down(0, 0), down(width, 0)) +
    2;
  const middle = across(width / 2, floor);
  const tile = pictureWidth(unit);
  const pixels = (unit + 1.5) * density(ctx);

  ctx.save();
  traceGlass(ctx, glass);
  ctx.clip();
  ctx.rotate(-tilt);
  for (let row = rows.length - 1; row >= 0; row--) {
    const { color } = rows[row];
    const surface = surfaces[row];
    ctx.fillStyle = LIQUIDS[color].hex;
    const body = surface + unit * 0.1;
    ctx.fillRect(left, body, right - left, Math.max(0, bottom - body));
    const picture = liquidPicture(color, pixels);
    if (!picture) continue;
    // Every other picture is mirrored, so one runs into the next.
    const centre = middle + (sway?.(row) ?? 0);
    for (
      let n = Math.floor((left - centre) / tile + 0.5);
      centre + (n - 0.5) * tile < right;
      n++
    ) {
      ctx.save();
      ctx.translate(centre + n * tile, surface - 1);
      if (n & 1) ctx.scale(-1, 1);
      ctx.drawImage(picture, -tile / 2 - 0.4, 0, tile + 0.8, unit + 1.5);
      ctx.restore();
    }
  }
  ctx.restore();
}

/** The front of the glass: round shading, one highlight, outline and rim. */
export function drawGlassFront(
  ctx: CanvasRenderingContext2D,
  glass: Glass,
  outline: GlassOutline = 'plain',
) {
  const { width, height } = glass;
  const { line, width: thickness, rim, strength } = OUTLINES[outline];
  ctx.save();
  traceGlass(ctx, glass);
  ctx.clip();
  const round = ctx.createLinearGradient(0, 0, width, 0);
  round.addColorStop(0, `${SHADE}80`);
  round.addColorStop(0.15, `${SHADE}10`);
  round.addColorStop(0.72, '#ffffff00');
  round.addColorStop(0.8, '#ffffff30');
  round.addColorStop(0.88, '#ffffff00');
  round.addColorStop(1, `${SHADE}8c`);
  ctx.fillStyle = round;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#ffffff9c';
  ctx.lineWidth = Math.max(1.6, width * 0.05);
  ctx.beginPath();
  ctx.moveTo(width * 0.17, VIAL_NECK - 2);
  ctx.lineTo(width * 0.17, height - bottomRadius(width) - 3);
  ctx.stroke();

  traceGlass(ctx, glass);
  ctx.strokeStyle = line;
  ctx.lineWidth = thickness;
  ctx.stroke();

  ctx.globalAlpha *= strength;
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.roundRect(-2, 0, width + 4, 4.6, 2.3);
  ctx.fill();
  ctx.restore();
}

/** A vial with whatever is in it. `inside` draws between liquid and glass. */
export function drawVial(
  ctx: CanvasRenderingContext2D,
  glass: Glass,
  rows: readonly VialRow[],
  {
    outline,
    inside,
    ...motion
  }: LiquidMotion & {
    outline?: GlassOutline;
    inside?: (ctx: CanvasRenderingContext2D) => void;
  } = {},
) {
  drawGlassBack(ctx, glass);
  drawLiquid(ctx, glass, rows, motion);
  inside?.(ctx);
  drawGlassFront(ctx, glass, outline);
}
