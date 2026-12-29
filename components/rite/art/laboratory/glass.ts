// One clear glass vial and the liquid in it, drawn on a canvas. Everything is
// drawn in the vial's own coordinates: its top left corner is 0, 0.
import {
  LIQUID_PICTURE,
  placeLiquid,
  type PlacedLiquid,
  type PlacedRow,
} from '@/lib/rite/liquid-rows';
import type { VialRow } from '@/lib/rite/pour-motion';
import { VIAL_LIP, type Glass } from '@/lib/rite/vial-layout';
import { LIQUIDS, liquidPicture } from './liquids';

export const wholeRows = (layers: readonly number[]): VialRow[] =>
  layers.map((color) => ({ color, amount: 1 }));

/** `picked` is lifted to pour; `marked` can take the pour. */
export type GlassOutline = 'plain' | 'picked' | 'marked';
const OUTLINES: Record<GlassOutline, { edge: string[]; width: number }> = {
  plain: { edge: ['#fff7ea', '#b9a898', '#8d7d70', '#fbeede'], width: 2.2 },
  picked: { edge: ['#ffe39a', '#ffd97a', '#ffd97a', '#ffe39a'], width: 3 },
  marked: { edge: ['#ffffff', '#ffffff', '#ffffff', '#ffffff'], width: 2.8 },
};
/** A vial's lines and highlights are measured on one this wide. */
const DRAWN_WIDTH = 58;
/** The mouth: an oval a little wider than the glass under it. */
const MOUTH = VIAL_LIP + 0.5;

/** The glass: open at the lip, a half circle at the bottom. */
export function traceGlass(
  ctx: CanvasRenderingContext2D,
  { width, height }: Glass,
  /** Traces this far outside the glass. */
  out = 0,
) {
  const radius = width / 2 - 1;
  ctx.beginPath();
  ctx.moveTo(1 - out, VIAL_LIP);
  ctx.lineTo(1 - out, height - 1 - radius);
  ctx.arc(width / 2, height - 1 - radius, radius + out, Math.PI, 0, true);
  ctx.lineTo(width - 1 + out, VIAL_LIP);
}

/** The light along the glass's edge, from its left side to its right. */
function edgeLight(
  ctx: CanvasRenderingContext2D,
  { width }: Glass,
  outline: GlassOutline,
) {
  const light = ctx.createLinearGradient(0, 0, width, 0);
  OUTLINES[outline].edge.forEach((color, i) => {
    light.addColorStop([0, 0.3, 0.65, 1][i], color);
  });
  return light;
}

/** One half of the mouth's ring: the far one is behind what is in the vial. */
function drawMouth(
  ctx: CanvasRenderingContext2D,
  glass: Glass,
  outline: GlassOutline,
  half: 'far' | 'near',
) {
  const { width } = glass,
    size = width / DRAWN_WIDTH;
  const oval = (from: number, to: number) => {
    ctx.beginPath();
    ctx.ellipse(
      width / 2,
      MOUTH,
      width / 2 + 3 * size,
      4.6 * size,
      0,
      from,
      to,
    );
  };
  if (half === 'far') {
    oval(0, Math.PI * 2);
    ctx.fillStyle = '#0a0707aa';
    ctx.fill();
    oval(Math.PI, Math.PI * 2);
  } else oval(0, Math.PI);
  ctx.strokeStyle = edgeLight(ctx, glass, outline);
  ctx.lineWidth = (OUTLINES[outline].width + 0.6) * size;
  ctx.stroke();
}

/** The dark inside of the glass, behind the liquid. */
export function drawGlassBack(
  ctx: CanvasRenderingContext2D,
  glass: Glass,
  outline: GlassOutline = 'plain',
) {
  traceGlass(ctx, glass);
  ctx.fillStyle = '#0b08088c';
  ctx.fill();
  drawMouth(ctx, glass, outline, 'far');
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

/** The surface's far side, which shows as a band of light behind its edge. */
function drawFarSide(
  ctx: CanvasRenderingContext2D,
  { scale, left, right, middle }: PlacedLiquid,
  { color, level, far }: PlacedRow,
  sway: number,
) {
  const top = level - 3.9 * far * scale;
  ctx.beginPath();
  for (let x = left - 2; x <= right + 2; x += 2) {
    const at = (x - middle - sway) / scale;
    ctx.lineTo(
      x,
      top + (Math.sin(at * 0.19 + color) + Math.sin(at * 0.31)) * 0.5 * scale,
    );
  }
  ctx.save();
  ctx.strokeStyle = '#0a0707b8';
  ctx.lineWidth = 2 * scale;
  ctx.stroke();
  const depth = level + LIQUID_PICTURE.wave * scale + 1;
  ctx.lineTo(right + 2, depth);
  ctx.lineTo(left - 2, depth);
  ctx.closePath();
  ctx.fillStyle = LIQUIDS[color].far;
  ctx.fill();
  ctx.restore();
}

/**
 * The liquid: each row's picture, or its flat color until that has loaded.
 * Rows are drawn from the top one down, and each one's uneven edge covers the
 * end of the one above it.
 */
export function drawLiquid(
  ctx: CanvasRenderingContext2D,
  glass: Glass,
  rows: readonly VialRow[],
  { tilt = 0, sway }: LiquidMotion = {},
) {
  if (!rows.length) return;
  const liquid = placeLiquid(glass, rows, tilt);
  const { scale, left, right, bottom, middle } = liquid;
  const tile = LIQUID_PICTURE.width * scale,
    pixels = scale * density(ctx);

  ctx.save();
  traceGlass(ctx, glass);
  ctx.clip();
  ctx.rotate(-tilt);
  for (let row = rows.length - 1; row >= 0; row--) {
    const placed = liquid.rows[row],
      { color, top, body } = placed,
      moved = sway?.(row) ?? 0;
    if (placed.far > 0) drawFarSide(ctx, liquid, placed, moved);
    const picture = liquidPicture(color, pixels);
    if (!picture) {
      ctx.fillStyle = LIQUIDS[color].hex;
      ctx.fillRect(left, body, right - left, Math.max(0, bottom - body));
      continue;
    }
    const cut = picture.height * placed.shown,
      height = placed.height * placed.shown;
    // Every other picture is mirrored, so one runs into the next.
    const centre = middle + moved;
    for (
      let n = Math.floor((left - centre) / tile + 0.5);
      centre + (n - 0.5) * tile < right;
      n++
    ) {
      ctx.save();
      ctx.translate(centre + n * tile, top);
      if (n & 1) ctx.scale(-1, 1);
      ctx.drawImage(
        picture,
        0,
        0,
        picture.width,
        cut,
        -tile / 2 - 0.4,
        0,
        tile + 0.8,
        height,
      );
      ctx.restore();
    }
  }
  ctx.restore();
}

/** Room around a kept front for its outline and its mouth. */
const AROUND = 6;
const fronts = new Map<string, HTMLCanvasElement>();
/**
 * The front of the glass. It is painted once for each size and outline and
 * kept, since a pour and a full vial draw it again on every frame.
 */
export function drawGlassFront(
  ctx: CanvasRenderingContext2D,
  glass: Glass,
  outline: GlassOutline = 'plain',
) {
  const pixels = Math.round(density(ctx) * 100) / 100,
    key = [glass.width, glass.height, outline, pixels].join();
  let front = fronts.get(key);
  if (!front) {
    front = document.createElement('canvas');
    front.width = Math.ceil((glass.width + AROUND * 2) * pixels);
    front.height = Math.ceil((glass.height + AROUND * 2) * pixels);
    const own = front.getContext('2d')!;
    own.scale(pixels, pixels);
    own.translate(AROUND, AROUND);
    paintGlassFront(own, glass, outline);
    // A board has one size and three outlines; a few more cover a resize.
    if (fronts.size > 8) fronts.clear();
    fronts.set(key, front);
  }
  ctx.drawImage(
    front,
    -AROUND,
    -AROUND,
    front.width / pixels,
    front.height / pixels,
  );
}

/** Round shading, highlights, outline and the near side of the mouth. */
function paintGlassFront(
  ctx: CanvasRenderingContext2D,
  glass: Glass,
  outline: GlassOutline,
) {
  const { width, height } = glass,
    size = width / DRAWN_WIDTH,
    // Where the straight sides end and the round bottom begins.
    waist = height - width / 2;
  ctx.save();
  traceGlass(ctx, glass);
  ctx.clip();
  const round = ctx.createLinearGradient(0, 0, width, 0);
  round.addColorStop(0, '#00000080');
  round.addColorStop(0.13, '#00000024');
  round.addColorStop(0.3, '#ffffff1a');
  round.addColorStop(0.52, '#ffffff00');
  round.addColorStop(0.8, '#00000029');
  round.addColorStop(1, '#0000008a');
  ctx.fillStyle = round;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  ctx.save();
  const shine = ctx.createLinearGradient(0, VIAL_LIP, 0, waist);
  shine.addColorStop(0, '#ffffff80');
  shine.addColorStop(0.5, '#ffffff36');
  shine.addColorStop(1, '#ffffff0a');
  ctx.fillStyle = shine;
  ctx.beginPath();
  ctx.roundRect(
    6.5 * size,
    VIAL_LIP + 9 * size,
    6 * size,
    Math.max(6 * size, waist - VIAL_LIP - 9 * size),
    3 * size,
  );
  ctx.fill();

  ctx.lineCap = 'round';
  ctx.strokeStyle = '#ffffff66';
  ctx.lineWidth = 1.7 * size;
  ctx.beginPath();
  ctx.moveTo(width - 5.5 * size, VIAL_LIP + 18 * size);
  ctx.lineTo(width - 5.5 * size, waist);
  ctx.quadraticCurveTo(
    width - 5.5 * size,
    waist + 8 * size,
    width - 9.5 * size,
    waist + 14 * size,
  );
  ctx.moveTo(12 * size, waist + 13 * size);
  ctx.quadraticCurveTo(
    18 * size,
    waist + 22 * size,
    width / 2,
    waist + 23 * size,
  );
  ctx.stroke();

  traceGlass(ctx, glass, 2.4 * size);
  ctx.strokeStyle = '#ffffff4d';
  ctx.lineWidth = 0.8 * size;
  ctx.stroke();
  traceGlass(ctx, glass);
  ctx.strokeStyle = edgeLight(ctx, glass, outline);
  ctx.lineWidth = OUTLINES[outline].width * size;
  ctx.stroke();
  drawMouth(ctx, glass, outline, 'near');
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
  drawGlassBack(ctx, glass, outline);
  drawLiquid(ctx, glass, rows, motion);
  inside?.(ctx);
  drawGlassFront(ctx, glass, outline);
}
