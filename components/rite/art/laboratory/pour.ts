// One pour played on the shelf: the vial that leaves its place and tips, the
// stream, and the liquid rising in the other vial. `pourMotion`
// (lib/rite/pour-motion.ts) works out where everything is; this draws it and
// says when the stream starts, when the liquid lies still and when the vial
// is home. No React here; `usePour` (use-pour.ts) starts one per pour.
import {
  pourMotion,
  sloshStill,
  stepSlosh,
  STILL,
  type Point,
  type PourPose,
} from '@/lib/rite/pour-motion';
import {
  VIAL_FOOT,
  VIAL_LIP,
  type Glass,
  type ShelfLayout,
} from '@/lib/rite/vial-layout';
import { drawPuff } from './full-vial';
import { drawVial, traceGlass } from './glass';
import { LIQUIDS } from './liquids';
import { placeTurned, type Shelf, type ShelfMovement } from './shelf';

/** A vial that keeps sloshing is put back this long after it came home. */
const SETTLE = 700;

const clamp = (value: number, low = 0, high = 1) =>
  Math.min(high, Math.max(low, value));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** One of a pour's two vials, as it was before the pour. */
export type PourVial = {
  id: string;
  /** Its place in `layout.spots`. */
  index: number;
  layers: readonly number[];
};
export type PourScene = {
  layout: ShelfLayout;
  from: PourVial;
  to: PourVial;
  units: number;
  /** How far the vial that pours is already lifted off its shelf. */
  lift: number;
};
/** What happens as a pour plays. Each is called once, in this order. */
export type PourEvents = {
  /** The stream starts. */
  sound: () => void;
  /** All the liquid is in and still: a full vial may take its cork. */
  landed: () => void;
  /** The vial stands on its shelf again. */
  home: () => void;
};
export type PlayingPour = {
  from: string;
  to: string;
  /** Skips to the end: whatever has not happened yet happens now. */
  finish(): void;
  /** Drops the pour where it is; nothing more happens. */
  cancel(): void;
};

export function playPour(
  shelf: Shelf,
  { layout, from, to, units, lift }: PourScene,
  events: PourEvents,
): PlayingPour {
  const { glass } = layout;
  const start = performance.now();
  const { color, times, poseAt } = pourMotion({
    geometry: {
      field: layout.field.width,
      width: glass.width,
      height: glass.height,
      unit: glass.unit,
      source: layout.spots[from.index],
      target: layout.spots[to.index],
      lift,
      lip: VIAL_LIP,
      foot: VIAL_FOOT,
    },
    source: from.layers,
    target: to.layers,
    units,
  });
  const waiting = [
    { at: times.sound, call: events.sound },
    { at: times.landed, call: events.landed },
  ];
  let elapsed = 0,
    pose = poseAt(0),
    slosh = STILL,
    over = false;

  /** Whatever is due by `ms`. A frame or a timer gets here first. */
  const reach = (ms: number) => {
    while (waiting.length && ms >= waiting[0].at) waiting.shift()!.call();
  };
  const end = () => {
    if (over) return;
    over = true;
    timers.forEach(clearTimeout);
    reach(Infinity);
    events.home();
  };
  const movement: ShelfMovement = {
    step(now) {
      if (over) return false;
      const ms = Math.max(0, now - start),
        passed = ms - elapsed,
        next = poseAt(ms);
      if (passed > 0) {
        const speed = ((next.source.x - pose.source.x) / passed) * 1000;
        slosh = stepSlosh(slosh, speed, passed, !!next.stream);
      }
      elapsed = ms;
      pose = next;
      reach(ms);
      if (ms < times.home || ms < times.landed) return true;
      if (!sloshStill(slosh) && ms < times.home + SETTLE) return true;
      end();
      return false;
    },
    pose(id) {
      if (id === from.id) return 'away';
      if (id !== to.id || elapsed >= times.landed) return undefined;
      return {
        rows: pose.target.rows,
        tilt: pose.target.rock,
        inside: (ctx) =>
          drawStream(ctx, glass, color, pose, elapsed, layout.spots[to.index]),
      };
    },
    over(ctx) {
      const { rotation, pivot, rows } = pose.source;
      placeTurned(ctx, pose.source, rotation, pivot);
      drawVial(ctx, glass, rows, { tilt: rotation - slosh.angle });
    },
  };
  // Frames stop while the board is off screen, and a pour must still end.
  const timers = [
    ...waiting.map(({ at }) => setTimeout(() => reach(at), at)),
    setTimeout(() => {
      stop();
      end();
    }, times.home + SETTLE),
  ];
  const stop = shelf.play(movement);
  return {
    from: from.id,
    to: to.id,
    finish() {
      if (over) return;
      stop();
      end();
    },
    cancel() {
      over = true;
      timers.forEach(clearTimeout);
      stop();
    },
  };
}

/** The liquid in the air, and the rings it makes where it lands. */
function drawStream(
  ctx: CanvasRenderingContext2D,
  glass: Glass,
  color: number,
  { stream, wet }: PourPose,
  ms: number,
  spot: Point,
) {
  if (!stream) return;
  const { hex, light, glow = hex } = LIQUIDS[color];
  const middle = glass.width / 2,
    surface = stream.to.y - spot.y + 2,
    lip = { x: stream.from.x - spot.x, y: stream.from.y - spot.y };
  const top = mix(lip.y, surface, stream.tail),
    bottom = mix(lip.y, surface, stream.head),
    length = bottom - top,
    thin = glass.width * 0.055 + 1.1;
  /** The stream leaves the lip sideways, then falls down the middle. */
  const across = (y: number) =>
    mix(lip.x, middle, 1 - (1 - clamp((y - lip.y) / 26)) ** 2);
  const half = (y: number) => {
    const start =
      stream.tail > 0
        ? thin * clamp((y - top) / 14, 0.15)
        : mix(glass.width * 0.1 + 1, thin, clamp((y - lip.y) / 16));
    const front =
      stream.head < 1
        ? clamp((1.02 - (y - top) / Math.max(8, length)) * 5, 0.3)
        : 1;
    return start * front + Math.sin(y * 0.16 - ms * 0.022) * 0.35;
  };
  ctx.save();
  if (length > 1) {
    const body = ctx.createLinearGradient(
      middle - thin * 1.6,
      0,
      middle + thin * 1.6,
      0,
    );
    body.addColorStop(0, glow);
    body.addColorStop(0.42, hex);
    body.addColorStop(0.62, light);
    body.addColorStop(1, glow);
    ctx.fillStyle = body;
    const steps = Math.max(1, Math.min(30, Math.ceil(length / 2)));
    const heights = Array.from(
      { length: steps + 1 },
      (_, i) => top + (length * i) / steps,
    );
    ctx.beginPath();
    for (const y of heights) ctx.lineTo(across(y) - half(y), y);
    for (const y of heights.reverse()) ctx.lineTo(across(y) + half(y), y);
    ctx.closePath();
    ctx.fill();
  }
  if (wet > 0) {
    traceGlass(ctx, glass);
    ctx.clip();
    ctx.strokeStyle = light;
    ctx.lineWidth = 1.2;
    for (const offset of [0, 0.5]) {
      const spread = (ms / 420 + offset) % 1;
      ctx.globalAlpha = (1 - spread) * 0.75 * wet;
      ctx.beginPath();
      ctx.ellipse(
        middle,
        surface - 1,
        glass.width * (0.1 + 0.4 * spread),
        1 + 2.6 * spread,
        0,
        0,
        7,
      );
      ctx.stroke();
    }
  }
  ctx.restore();
}

const SPARKS = 10;

/** Sparks that fly off a vial's neck as its cork goes in. */
export function fillSparks(
  { x, y }: Point,
  { width }: Glass,
  color: number,
): ShelfMovement {
  const start = performance.now();
  const { light } = LIQUIDS[color];
  const sparks = Array.from({ length: SPARKS }, (_, i) => {
    const angle = -Math.PI * (0.12 + (0.76 * i) / (SPARKS - 1)),
      reach = 26 + (i % 3) * 12;
    return {
      begins: 220 + (i % 3) * 30,
      lasts: 620 + (i % 4) * 90,
      x: x + width / 2 + Math.cos(angle) * width * 0.3,
      dx: Math.cos(angle) * reach,
      dy: Math.sin(angle) * reach,
      radius: 2 + (i % 3) * 0.8,
    };
  });
  const ends = Math.max(...sparks.map((s) => s.begins + s.lasts));
  let elapsed = 0;
  return {
    step(now) {
      elapsed = now - start;
      return elapsed < ends;
    },
    pose: () => undefined,
    over(ctx) {
      ctx.globalCompositeOperation = 'lighter';
      for (const spark of sparks) {
        const age = (elapsed - spark.begins) / spark.lasts;
        if (age < 0 || age >= 1) continue;
        const out = 1 - (1 - age) ** 3,
          strength = Math.sin(Math.PI * Math.min(1, age * 1.15 + 0.08)),
          glow = spark.radius * 2.4 * (1 - age * 0.4),
          core = spark.radius * (1 - age * 0.5),
          atX = spark.x + spark.dx * out,
          atY = y - 4 + spark.dy * out;
        drawPuff(ctx, light, atX, atY, glow, glow, strength * 0.8);
        drawPuff(ctx, '#ffffff', atX, atY, core, core, strength);
      }
    },
  };
}
