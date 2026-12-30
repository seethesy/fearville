export type Point = [x: number, y: number];
export const TAU = Math.PI * 2;

export const clamp = (x: number, low = 0, high = 1) =>
  x < low ? low : x > high ? high : x;
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** How far `t` has come from `a` to `b`, from 0 to 1. */
export const part = (t: number, a: number, b: number) =>
  clamp((t - a) / (b - a));
/** Up and down again as `k` goes from 0 to 1. */
export const bump = (k: number) =>
  k <= 0 || k >= 1 ? 0 : Math.sin(Math.PI * k);
/** A swing of `speed` turns a second that dies away. */
export const swing = (t: number, speed: number, fade: number) =>
  Math.exp(-fade * t) * Math.sin(TAU * speed * t);
/** A number from 0 to 1 that `seed` always gives: every frame of a moment
 * draws the same sparks. */
export function chance(seed: number) {
  const x = Math.sin(seed * 127.1 + 3.7) * 43758.5453;
  return x - Math.floor(x);
}

export const ease = {
  out: (k: number) => 1 - (1 - k) ** 3,
  in: (k: number) => k ** 3,
  soft: (k: number) => k * k,
  both: (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2),
  sine: (k: number) => 0.5 - 0.5 * Math.cos(Math.PI * k),
  back: (k: number) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2,
  spring: (k: number, turns = 2.5, fade = 5) =>
    k >= 1 ? 1 : 1 - Math.exp(-fade * k) * Math.cos(turns * TAU * k),
};

/** A point on the curve from `a` to `b` that `m` pulls to itself. */
export const curve = (a: Point, m: Point, b: Point, k: number): Point => [
  (1 - k) ** 2 * a[0] + 2 * k * (1 - k) * m[0] + k * k * b[0],
  (1 - k) ** 2 * a[1] + 2 * k * (1 - k) * m[1] + k * k * b[1],
];

const SIDE = 128;
let grain: Float32Array | undefined;
/** Clouds that repeat every `SIDE` samples, from 0 to 1. */
export function clouds() {
  if (grain) return grain;
  const out = new Float32Array(SIDE * SIDE);
  let total = 0;
  const smooth = (t: number) => t * t * (3 - 2 * t);
  for (let cells = 4, weight = 1; cells <= 64; cells *= 2, weight *= 0.55) {
    const knots = Array.from({ length: cells * cells }, (_, i) =>
      chance(i * 1.31 + cells * 97),
    );
    const knot = (i: number, j: number) =>
      knots[(j % cells) * cells + (i % cells)];
    for (let y = 0; y < SIDE; y++)
      for (let x = 0; x < SIDE; x++) {
        const u = (x * cells) / SIDE;
        const v = (y * cells) / SIDE;
        const [i, j] = [Math.floor(u), Math.floor(v)];
        const [p, q] = [smooth(u - i), smooth(v - j)];
        out[y * SIDE + x] +=
          weight *
          mix(
            mix(knot(i, j), knot(i + 1, j), p),
            mix(knot(i, j + 1), knot(i + 1, j + 1), p),
            q,
          );
      }
    total += weight;
  }
  grain = out.map((value) => clamp((value / total - 0.5) * 2.1 + 0.5));
  return grain;
}
export const CLOUD_SIDE = SIDE;
/** The clouds at (u, v), where 1 is a whole repeat. */
export function cloud(u: number, v: number) {
  const x = Math.floor((((u % 1) + 1) % 1) * SIDE);
  const y = Math.floor((((v % 1) + 1) % 1) * SIDE);
  return clouds()[(y % SIDE) * SIDE + (x % SIDE)];
}
