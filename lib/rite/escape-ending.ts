// Escape Fearville's ending, as numbers: what is where, and how bright, at
// each moment. Times are in milliseconds from the start of the scene, which
// is when the block that cleared the carriage's way has landed; lengths are
// in pixels. components/rite/escape-scene.ts draws it.
//
// The board's centre glows for a moment. As the glow goes, the harp starts
// and the carriage runs: it is off the screen as the harp's last chime
// starts. Three very faint ripples open from the centre and cross the whole
// screen with tiny glints riding them. Each one that reaches the board's
// frame makes its light one step brighter; the light goes out as the result
// arrives.
import { MOTION } from '../motion.ts';

/** How long the block that cleared the way takes to land, and its dust to rise. */
export const ESCAPE_LANDING = MOTION.slide * 2;

export const ENDING = {
  glow: MOTION.endingGlow,
  /** From the harp's start to the first ripple's arrival at the frame. */
  hit: MOTION.endingRipple,
  gap: MOTION.endingRippleGap,
  exit: MOTION.endingCarriage,
  total: MOTION.ending,
  /** How bright the frame is once each ripple has reached it. */
  steps: [0.5, 0.76, 1],
  /** When the first ripple sets off from the centre. */
  start: 60,
  /** The ripples and glints have faded out when the result shows. */
  fade: 320,
} as const;

/** The middle of the frame's sides, and its corners, from the board's centre, for a frame 1px wide. */
export const FRAME_SIDE = 0.469;
export const FRAME_CORNER = 0.64;

export const RIPPLES = ENDING.steps.map((_, n) => n);

/** 0 up to 1 with a soft start and end. */
export const soft = (x: number) =>
  x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);

/** A number from 0 to 1 that is always the same for the same `n`. */
export function chance(n: number) {
  const value = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return value - Math.floor(value);
}

/** How long the scene still waits for a block that moved at `moved` to land. */
export const landingLeft = (moved: number, now: number) =>
  Math.max(0, Math.min(ESCAPE_LANDING, moved + ESCAPE_LANDING - now));

/** Pixels a ripple travels in a millisecond over a board `width` wide. */
const speed = (width: number) =>
  (width * FRAME_SIDE) / (ENDING.glow + ENDING.hit - ENDING.start);
/** When ripple `n` leaves the centre. */
export const setsOff = (n: number) => ENDING.start + n * ENDING.gap;

/** How far ripple `n` has come from the centre. */
export const rippleRadius = (t: number, n: number, width: number) =>
  Math.max(0, (t - setsOff(n)) * speed(width));
/** When the first ripple is `radius` from the centre. */
export const rippleReaches = (radius: number, width: number) =>
  ENDING.start + radius / speed(width);

const fadeOut = (t: number) =>
  1 - soft((t - ENDING.total + ENDING.fade) / ENDING.fade);

/** How bright ripple `n` is; `end` is the radius at which it is gone. */
export function rippleStrength(
  t: number,
  n: number,
  width: number,
  end: number,
) {
  const radius = rippleRadius(t, n, width);
  const far = radius / end;
  if (!radius || far >= 1) return 0;
  return (
    0.112 *
    soft(radius / 26) *
    (1 - 0.4 * far) *
    (1 - soft((far - 0.72) / 0.28)) *
    (1 - 0.12 * n) *
    fadeOut(t)
  );
}
/** When ripple `n` has faded out on its way to `end`, or with the scene. */
export const rippleGone = (n: number, width: number, end: number) =>
  Math.min(ENDING.total, setsOff(n) + end / speed(width));
/** The width of ripple `n`'s band, which grows as it travels. */
export const rippleWidth = (radius: number, n: number, end: number) =>
  (24 + 54 * Math.sqrt(Math.min(1, radius / end))) * 1.1 * (1 - 0.1 * n);

/**
 * A ripple is a few rings drawn once and scaled up. A ring's band grows with
 * it, faster than the ripple's does, so each ring stands in while the ripple
 * is near the radius it was drawn for and hands over to the next.
 */
export const RING_RADII = [45, 140, 420] as const;
/** How much of ripple radius `radius` ring `ring` shows, 0 to 1. */
export function ringShare(radius: number, ring: number) {
  const at = (r: number) => Math.log(Math.max(1, r));
  const here = at(radius);
  const own = at(RING_RADII[ring]);
  if (here < own) {
    if (!ring) return 1;
    const before = at(RING_RADII[ring - 1]);
    return Math.max(0, (here - before) / (own - before));
  }
  if (ring === RING_RADII.length - 1) return 1;
  const after = at(RING_RADII[ring + 1]);
  return Math.max(0, (after - here) / (after - own));
}

/** The time in which ring `ring` of ripple `n` can show at all. */
export function ringTimes(n: number, ring: number, width: number, end: number) {
  const reaches = (radius: number) => setsOff(n) + radius / speed(width);
  const gone = rippleGone(n, width, end);
  return {
    from: ring ? reaches(RING_RADII[ring - 1]) : setsOff(n),
    to:
      ring === RING_RADII.length - 1
        ? gone
        : Math.min(gone, reaches(RING_RADII[ring + 1])),
  };
}

/** The board's centre: brightness and scale of the glow. */
export const glowStrength = (t: number) =>
  soft(t / 110) * (1 - soft((t - 110) / (ENDING.glow - 40)));
export const glowScale = (t: number) => 0.55 + 0.45 * soft(t / 160);

/**
 * The frame's light, 0 to 1: `all` lights the whole frame, `sides` adds the
 * middle of each side, where a ripple arrives first, and `haze` is the wide
 * soft light around it. None but `sides` ever falls, and the two together
 * never do. All ends at 1 with the other light it needs.
 */
export function frameLight(t: number, width: number) {
  const met = ENDING.glow + ENDING.hit;
  const low =
    0.3 * soft(t / 130) + 0.08 * soft((t - 130) / Math.max(1, met - 130));
  const up = ENDING.steps.reduce<number>(
    (light, step, n) =>
      light + (step - light) * soft((t - met - n * ENDING.gap + 90) / 130),
    0,
  );
  const first = rippleRadius(t, 0, width);
  const lit = (distance: number) =>
    low + (1 - low) * up * soft((first - distance * width + 46) / 96);
  const all = lit(FRAME_CORNER);
  return {
    all,
    sides: Math.max(0, lit(FRAME_SIDE) - all),
    haze: all * soft((up - 0.4) / 0.6),
  };
}

export const GLINTS = 13;
/** How long one glint shines before it appears somewhere else. */
const GLINT_LIFE = 430;
export type GlintLife = {
  from: number;
  to: number;
  angle: number;
  /** Distance from the ripple's crest. */
  off: number;
};
/** The size of glint `i`. */
export const glintSize = (i: number) => 9.5 * (1 + 0.4 * chance(i));
/** The places glint `i` of ripple `n` shines at, one after another. */
export function glintLives(n: number, i: number): GlintLife[] {
  const lives: GlintLife[] = [];
  const phase = chance(i + n * 29);
  for (let k = 0; ; k++) {
    const from = (k - phase) * GLINT_LIFE;
    if (from >= ENDING.total) return lives;
    const to = Math.min(ENDING.total, from + GLINT_LIFE);
    if (to > setsOff(n))
      lives.push({
        from,
        to,
        angle: chance(k * 57 + i * 3 + n * 101) * 6.283,
        off: 14 * (chance(k + i) - 0.5),
      });
  }
}
/** How bright a glint of ripple `n` is at `t`, `from` being its life's start. */
export function glintStrength(
  t: number,
  from: number,
  n: number,
  width: number,
  end: number,
) {
  const radius = rippleRadius(t, n, width);
  const life = Math.min(1, Math.max(0, (t - from) / GLINT_LIFE));
  return (
    0.78 *
    Math.sin(life * Math.PI) ** 1.4 *
    soft((radius - 14) / 40) *
    (1 - soft((radius / end - 0.68) / 0.3)) *
    fadeOut(t)
  );
}

/** How much of its way the carriage has come, `q` (0 to 1) into its run. */
export const carriageWay = (q: number) => 0.3 * q + 0.7 * q * q;

/** Even moments of the scene, start and end included, for keyframes. */
export const moments = (steps: number) =>
  Array.from({ length: steps + 1 }, (_, i) => (i / steps) * ENDING.total);
