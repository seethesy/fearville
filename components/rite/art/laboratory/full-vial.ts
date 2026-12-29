// A vial full of one liquid: a cork in its neck and light turning slowly up
// through the liquid. Drawn in the vial's own coordinates, like glass.ts.
import { VIAL_FOOT, type Glass } from '@/lib/rite/vial-layout';
import {
  drawGlassBack,
  drawGlassFront,
  drawLiquid,
  traceGlass,
  wholeRows,
} from './glass';
import { LIQUIDS } from './liquids';

const clamp = (value: number, low = 0, high = 1) =>
  Math.min(high, Math.max(low, value));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const soft = (t: number) => t * t * (3 - 2 * t);
const drop = (t: number) =>
  t < 0.62
    ? (t / 0.62) ** 2
    : 1 - 0.16 * Math.sin(((t - 0.62) / 0.38) * Math.PI);

const blobs = new Map<string, HTMLCanvasElement>();
/** A soft round spot, drawn once for each color. */
function blob(color: string) {
  let spot = blobs.get(color);
  if (spot) return spot;
  spot = document.createElement('canvas');
  spot.width = spot.height = 96;
  const ctx = spot.getContext('2d')!;
  const fade = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
  fade.addColorStop(0, `${color}ff`);
  fade.addColorStop(0.35, `${color}9c`);
  fade.addColorStop(0.7, `${color}2e`);
  fade.addColorStop(1, `${color}00`);
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 96, 96);
  blobs.set(color, spot);
  return spot;
}
/** A soft spot of light (or shadow) centred on `x`, `y`. */
export function drawPuff(
  ctx: CanvasRenderingContext2D,
  color: string,
  x: number,
  y: number,
  radiusX: number,
  radiusY: number,
  strength: number,
) {
  if (strength <= 0.004) return;
  ctx.save();
  ctx.globalAlpha *= Math.min(1, strength);
  ctx.drawImage(
    blob(color),
    x - radiusX,
    y - radiusY,
    radiusX * 2,
    radiusY * 2,
  );
  ctx.restore();
}

/** The cork, its middle at `y`. */
function drawCork(
  ctx: CanvasRenderingContext2D,
  width: number,
  y: number,
  turn: number,
  strength: number,
) {
  const half = width * 0.4;
  ctx.save();
  ctx.globalAlpha *= strength;
  ctx.translate(width / 2, y);
  ctx.rotate(turn);
  ctx.beginPath();
  ctx.moveTo(-half - 2, -11);
  ctx.quadraticCurveTo(0, -16, half + 2, -11);
  ctx.lineTo(half - 1, 8);
  ctx.quadraticCurveTo(0, 12, -half + 1, 8);
  ctx.closePath();
  const bark = ctx.createLinearGradient(-half, 0, half, 0);
  bark.addColorStop(0, '#8a5a2c');
  bark.addColorStop(0.3, '#cf9a5e');
  bark.addColorStop(0.7, '#b98046');
  bark.addColorStop(1, '#7c4e22');
  ctx.fillStyle = bark;
  ctx.fill();
  ctx.strokeStyle = '#4d2d10';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.strokeStyle = '#efc995';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-half + 1, -10);
  ctx.quadraticCurveTo(0, -14, half - 1, -10);
  ctx.stroke();
  ctx.fillStyle = '#6d4319';
  for (const [x, spotY, radius] of [
    [-0.35, -3, 1.4],
    [0.3, 1, 1.2],
    [0.05, -7, 1],
    [-0.1, 5, 1],
  ]) {
    ctx.beginPath();
    ctx.arc(x * half, spotY, radius, 0, 7);
    ctx.fill();
  }
  ctx.restore();
}

/** A thin ribbon of light that curls up from the cork. */
function drawWisp(
  ctx: CanvasRenderingContext2D,
  color: string,
  x: number,
  seconds: number,
  strength: number,
) {
  const tall = 48,
    wide = 12;
  for (let i = 0; i < 22; i++) {
    const rise = i / 21;
    const curl = rise * 2.6 - seconds * 1.2;
    const fade =
      Math.sin(Math.PI * Math.min(1, rise * 1.04)) ** 1.2 *
      (0.72 + 0.28 * Math.sin(seconds * 0.64 - rise * 3));
    drawPuff(
      ctx,
      color,
      x +
        Math.sin(curl) * wide * rise +
        Math.sin(curl * 0.53 + 1) * wide * 0.5 * rise,
      -8 - rise * tall,
      3.2 + rise * 5,
      3.6 + rise * 4.4,
      strength * fade,
    );
  }
}

/** Specks of light that circle up through the liquid. */
function drawSpecks(
  ctx: CanvasRenderingContext2D,
  { width, height, unit, units }: Glass,
  color: string,
  seconds: number | null,
) {
  const top = height - VIAL_FOOT - units * unit + 2;
  for (let i = 0; i < 9; i++) {
    const rise = seconds === null ? (i + 0.5) / 9 : (seconds / 6.5 + i / 9) % 1;
    const turn = rise * 9 + i * 2.4;
    const near = Math.cos(turn);
    const x = width / 2 + Math.sin(turn) * width * 0.34,
      y = mix(height - 8, top, rise),
      strength = Math.sin(Math.PI * rise) * (near > 0 ? 1 : 0.35),
      radius = 2.1 + near * 0.7;
    drawPuff(ctx, color, x, y, radius * 2.6, radius * 2.6, strength * 0.9);
    drawPuff(ctx, '#ffffff', x, y, radius, radius, strength);
  }
}

/** One band of light that runs up the glass as the vial fills. */
function drawSweep(
  ctx: CanvasRenderingContext2D,
  glass: Glass,
  progress: number,
) {
  const y = mix(glass.height + 30, -30, soft(progress));
  const band = ctx.createLinearGradient(0, y - 34, 0, y + 34);
  band.addColorStop(0, '#ffffff00');
  band.addColorStop(0.5, '#ffffffb0');
  band.addColorStop(1, '#ffffff00');
  ctx.save();
  traceGlass(ctx, glass);
  ctx.clip();
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = band;
  ctx.fillRect(0, y - 34, glass.width, 68);
  ctx.restore();
}

/** How far into the glass a vial that has just filled is. */
export type FullVialTime = {
  /** Seconds on a clock that keeps running, or null for a light that rests. */
  seconds: number | null;
  /**
   * Seconds since the vial filled. The cork drops in, a flash fades and a
   * band of light sweeps up within the first second; a vial that was already
   * full (`Infinity`) shows its cork at once.
   */
  age: number;
};

export function drawFullVial(
  ctx: CanvasRenderingContext2D,
  glass: Glass,
  color: number,
  { seconds, age }: FullVialTime,
) {
  const { width, height } = glass;
  const { hex, light, glow = hex } = LIQUIDS[color];
  const still = seconds === null,
    since = still ? Infinity : age,
    clock = seconds ?? 0;
  const shown = easeOut(clamp(since / 0.5)),
    flash = Math.max(0, 1 - since / 0.75),
    breath = still ? 0.5 : 0.5 + 0.5 * Math.sin(clock * 0.9);
  const middle = width / 2,
    waist = height * 0.55;

  // The light behind the glass.
  const reach = 24 + flash * 26,
    strength = shown * (0.66 + 0.3 * breath + flash * 0.4);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawPuff(
    ctx,
    glow,
    middle,
    waist,
    middle + reach * 1.5,
    height * 0.54 + reach,
    strength,
  );
  drawPuff(
    ctx,
    light,
    middle,
    waist,
    middle + reach * 0.7,
    height * 0.5 + reach * 0.4,
    strength * 0.34,
  );
  ctx.restore();

  drawGlassBack(ctx, glass);
  drawLiquid(ctx, glass, wholeRows(Array<number>(glass.units).fill(color)), {
    sway: still ? undefined : (row) => Math.sin(clock * 0.5 + row * 0.55) * 7,
  });

  // The light inside it.
  ctx.save();
  traceGlass(ctx, glass);
  ctx.clip();
  ctx.globalCompositeOperation = 'screen';
  drawPuff(
    ctx,
    light,
    middle + Math.sin(clock * 0.8) * width * 0.16,
    waist,
    middle,
    height * 0.42,
    0.22 + 0.1 * breath,
  );
  drawSpecks(ctx, glass, light, seconds);
  ctx.restore();

  // The cork stands in the mouth, behind the near side of its ring.
  const corked = clamp((since - 0.02) / 0.34);
  drawCork(
    ctx,
    width,
    mix(-40, 1, drop(corked)),
    (1 - corked) * -0.16,
    Math.min(1, corked * 5),
  );
  drawGlassFront(ctx, glass);
  ctx.save();
  ctx.globalAlpha *= 0.85 * shown;
  traceGlass(ctx, glass);
  ctx.strokeStyle = light;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();

  if (still) return;
  drawWisp(ctx, light, middle, clock, 0.34 * clamp((age - 0.5) / 0.8));
  if (age > 0.3 && age < 1) drawSweep(ctx, glass, (age - 0.3) / 0.7);
}
