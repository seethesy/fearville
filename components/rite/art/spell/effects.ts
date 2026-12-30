import { HEADING, made, type Pen, type Picture } from './canvas.ts';
import { chance, clamp, mix, TAU, type Point } from './math.ts';
import type { Pictures } from './pictures.ts';

// Colors of light, as the inside of rgb().
export const HOT = '255,236,190';
export const YELLOW = '255,176,74';
export const ORANGE = '255,122,26';
export const RED = '216,64,10';

/** Pictures made here once: soft lights, shadows and glowing letters. */
const kept = new Map<string, Picture>();
export function keep(key: string, make: () => Picture) {
  let picture = kept.get(key);
  if (!picture) kept.set(key, (picture = make()));
  return picture;
}

const spot = (color: string) =>
  keep(`light ${color}`, () =>
    made(
      64,
      64,
      (pen) => {
        const light = pen.createRadialGradient(32, 32, 0, 32, 32, 32);
        for (const [at, alpha] of [
          [0, 1],
          [0.12, 0.72],
          [0.3, 0.34],
          [0.55, 0.11],
          [0.8, 0.025],
          [1, 0],
        ])
          light.addColorStop(at, `rgba(${color},${alpha})`);
        pen.fillStyle = light;
        pen.fillRect(0, 0, 64, 64);
      },
      1,
    ),
  );
/** A round soft light. */
export function glow(
  pen: Pen,
  x: number,
  y: number,
  radius: number,
  color = ORANGE,
  alpha = 1,
  mode: GlobalCompositeOperation = 'lighter',
) {
  if (alpha <= 0.003 || radius <= 0) return;
  const { globalCompositeOperation: before, globalAlpha } = pen;
  pen.globalCompositeOperation = mode;
  pen.globalAlpha = globalAlpha * clamp(alpha);
  pen.drawImage(spot(color), x - radius, y - radius, radius * 2, radius * 2);
  pen.globalAlpha = globalAlpha;
  pen.globalCompositeOperation = before;
}
export const shadow = () =>
  keep('shadow', () =>
    made(64, 64, (pen) => {
      const dark = pen.createRadialGradient(32, 32, 0, 32, 32, 32);
      dark.addColorStop(0, '#000c');
      dark.addColorStop(0.6, '#0009');
      dark.addColorStop(1, '#0000');
      pen.fillStyle = dark;
      pen.fillRect(0, 0, 64, 64);
    }),
  );

const HEAT_STOPS = [
  [0, 60, 10, 2],
  [0.25, 170, 38, 4],
  [0.5, 255, 106, 20],
  [0.75, 255, 178, 76],
  [1, 255, 244, 214],
];
const HEAT = Array.from({ length: 33 }, (_, i) => {
  const k = i / 32;
  const j = Math.max(
    1,
    HEAT_STOPS.findIndex(([at]) => at >= k),
  );
  const [low, high] = [HEAT_STOPS[j - 1], HEAT_STOPS[j]];
  const q = (k - low[0]) / (high[0] - low[0]);
  return [1, 2, 3].map((c) => Math.round(mix(low[c], high[c], q))).join();
});
/** The color of something this hot, from 0 (dull red) to 1 (white). */
export const heat = (k: number) => HEAT[Math.round(clamp(k) * 32)];

type Burst = {
  /** Seconds since it began; nothing shows before. */
  t: number;
  x: number;
  y: number;
  count?: number;
  seed?: number;
  life?: number;
  /** How far apart they start. */
  wide?: number;
  high?: number;
  /** The last ones start this much later. */
  spread?: number;
};
type Thrown = Burst & {
  /** The way they go, and how far to its sides. */
  angle?: number;
  fan?: number;
  speed?: number;
  gravity?: number;
  drag?: number;
};

export function sparks(
  pen: Pen,
  {
    t,
    x,
    y,
    count = 14,
    seed = 1,
    life = 0.6,
    wide = 0,
    high = 0,
    spread = 0,
    angle = -Math.PI / 2,
    fan = TAU,
    speed = 130,
    gravity = 260,
    drag = 2.4,
    width = 1.7,
  }: Thrown & { width?: number },
) {
  if (t < 0) return;
  pen.save();
  pen.globalCompositeOperation = 'lighter';
  pen.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const r = (j: number) => chance(seed * 13.7 + i * 7.3 + j * 3.1);
    const age = t - r(0) * spread;
    const length = life * (0.45 + 0.75 * r(1));
    if (age < 0 || age > length) continue;
    const k = age / length;
    const way = angle + (r(2) - 0.5) * fan;
    const v = speed * (0.3 + 0.9 * r(3));
    const slow = Math.exp(-drag * age);
    const far = (1 - slow) / drag;
    const px = x + (r(4) - 0.5) * wide + Math.cos(way) * v * far;
    const py =
      y +
      (r(5) - 0.5) * high +
      Math.sin(way) * v * far +
      0.5 * gravity * age * age;
    const vx = Math.cos(way) * v * slow;
    const vy = Math.sin(way) * v * slow + gravity * age;
    const hot = 1 - k * 0.85;
    pen.globalAlpha = Math.min(1, (1 - k) * 2.2);
    pen.strokeStyle = `rgb(${heat(hot)})`;
    pen.lineWidth = width * (0.6 + 0.7 * r(6)) * (1 - k * 0.5);
    pen.beginPath();
    pen.moveTo(px - vx * 0.03, py - vy * 0.03);
    pen.lineTo(px, py);
    pen.stroke();
    glow(pen, px, py, width * 4 * (1 - k * 0.6), heat(hot * 0.7), 0.5);
  }
  pen.restore();
}

export function embers(
  pen: Pen,
  {
    t,
    x,
    y,
    count = 12,
    seed = 1,
    life = 1.2,
    wide = 20,
    high = 8,
    spread = 0.6,
    rise = 46,
    width = 1.5,
  }: Burst & { rise?: number; width?: number },
) {
  if (t < 0) return;
  pen.save();
  pen.globalCompositeOperation = 'lighter';
  for (let i = 0; i < count; i++) {
    const r = (j: number) => chance(seed * 11.9 + i * 5.7 + j * 2.3);
    const age = t - r(0) * spread;
    const length = life * (0.5 + 0.7 * r(1));
    if (age < 0 || age > length) continue;
    const k = age / length;
    const px =
      x +
      (r(2) - 0.5) * wide +
      Math.sin(age * (3 + 4 * r(3)) + r(4) * 6) * 9 * k;
    const py =
      y + (r(5) - 0.5) * high - rise * (0.5 + r(6)) * age * (1 - 0.25 * k);
    const flicker = 0.7 + 0.3 * Math.sin(age * 30 + i);
    glow(
      pen,
      px,
      py,
      width * 4.2,
      heat(0.95 * (1 - k * 0.8)),
      flicker * (1 - k) * Math.min(1, age * 12),
    );
    pen.fillStyle = `rgba(${heat(0.95 * (1.1 - k * 0.7))},${flicker * (1 - k)})`;
    pen.beginPath();
    pen.arc(px, py, width * (1 - k * 0.5) * 0.8, 0, TAU);
    pen.fill();
  }
  pen.restore();
}

export function flakes(
  pen: Pen,
  {
    t,
    x,
    y,
    count = 16,
    seed = 1,
    life = 1,
    wide = 30,
    high = 20,
    spread = 0,
    angle = -Math.PI / 2,
    fan = TAU,
    speed = 50,
    gravity = 60,
    drag = 2,
    size = 3.4,
    color = '#4a423c',
    hot = 0,
    alpha = 1,
  }: Thrown & { size?: number; color?: string; hot?: number; alpha?: number },
) {
  if (t < 0) return;
  pen.save();
  for (let i = 0; i < count; i++) {
    const r = (j: number) => chance(seed * 9.1 + i * 6.7 + j * 4.3);
    const age = t - r(9) * spread;
    const length = life * (0.55 + 0.6 * r(0));
    if (age < 0 || age > length) continue;
    const k = age / length;
    const way = angle + (r(1) - 0.5) * fan;
    const v = speed * (0.4 + r(2));
    const far = (1 - Math.exp(-drag * age)) / drag;
    pen.save();
    pen.translate(
      x +
        (r(3) - 0.5) * wide +
        Math.cos(way) * v * far +
        Math.sin(age * 6 + i) * 3 * k,
      y +
        (r(4) - 0.5) * high +
        Math.sin(way) * v * far +
        0.5 * gravity * age * age,
    );
    pen.rotate(r(6) * 6 + age * (r(7) - 0.5) * 14);
    pen.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(age * 7 * r(8) + i)));
    pen.globalAlpha = alpha * Math.min(1, (1 - k) * 2.5);
    pen.fillStyle = hot ? `rgb(${heat(hot * (1 - k * 1.1))})` : color;
    pen.beginPath();
    const s = size * (0.5 + r(5));
    for (let j = 0; j < 5; j++) {
      const corner = (j * TAU) / 5;
      pen.lineTo(
        Math.cos(corner) * s * (0.6 + 0.6 * chance(i * 3 + j)),
        Math.sin(corner) * s * (0.6 + 0.6 * chance(i * 5 + j)),
      );
    }
    pen.fill();
    pen.restore();
  }
  pen.restore();
}
/** Stone dust under something that lands. */
export const dust = (pen: Pen, x: number, y: number, t: number, seed = 1) =>
  flakes(pen, {
    count: 9,
    seed,
    t,
    life: 0.45,
    x,
    y: y + 14,
    wide: 34,
    high: 6,
    speed: 52,
    fan: 3,
    gravity: 120,
    size: 2,
    color: '#a89a8c',
    alpha: 0.7,
    drag: 4,
  });

/** Molten drops thrown up from a point; they come back down by themselves. */
export function drops(
  pen: Pen,
  {
    t,
    x,
    y,
    count = 8,
    seed = 1,
    speed = 150,
    gravity = 520,
    radius = 3,
    apart = 60,
    spread = 0,
  }: Burst & {
    speed?: number;
    gravity?: number;
    radius?: number;
    apart?: number;
  },
) {
  if (t < 0) return;
  for (let i = 0; i < count; i++) {
    const r = (j: number) => chance(seed * 8.3 + i * 9.7 + j * 2.9);
    const age = t - r(4) * spread;
    const v = speed * (0.45 + 0.7 * r(0));
    const length = (2 * v) / gravity;
    if (age < 0 || age > length) continue;
    const k = age / length;
    const px = x + (r(1) - 0.5) * apart * 2 * k * 1.2;
    const py = y - v * age + 0.5 * gravity * age * age + (r(2) - 0.5) * 10 * k;
    const size = radius * (0.5 + 0.8 * r(3));
    glow(pen, px, py, size * 4, ORANGE, 0.55);
    pen.fillStyle = `rgb(${heat(0.95 - 0.35 * k)})`;
    pen.beginPath();
    pen.ellipse(px, py, size * 0.85, size * 1.12, 0, 0, TAU);
    pen.fill();
  }
}

type Air = 'fire' | 'burst' | 'smoke' | 'steam';
const FRAMES: Record<Air, number> = {
  fire: 32,
  burst: 23,
  smoke: 39,
  steam: 39,
};
/** Fire or smoke from its drawn frames; (x, y) is where it comes from. A
 * flame goes round for ever, the others play once as `k` goes from 0 to 1. */
export function puff(
  pen: Pen,
  pictures: Pictures,
  kind: Air,
  [x, y, width]: [number, number, number],
  k: number,
  { alpha = 1, turn = 0, flip = false } = {},
) {
  const flame = kind === 'fire';
  if ((!flame && (k <= 0 || k >= 1)) || alpha <= 0.004) return;
  const bright = flame || kind === 'burst';
  const frames = FRAMES[kind];
  const at = (flame ? ((k % 1) + 1) % 1 : k) * frames;
  const frame = Math.floor(at);
  const between = at - frame;
  const height = (width * 156) / 102;
  pen.save();
  pen.translate(x, y);
  pen.rotate(turn);
  if (flip) pen.scale(-1, 1);
  if (bright) pen.globalCompositeOperation = 'lighter';
  const before = pen.globalAlpha;
  const show = (index: number, share: number) => {
    if (share < 0.01) return;
    pen.globalAlpha = before * share * alpha;
    pen.drawImage(
      pictures.of(kind),
      (index % 8) * 102,
      Math.floor(index / 8) * 156,
      102,
      156,
      -width / 2,
      -height * 0.915,
      width,
      height,
    );
  };
  const next = flame ? (frame + 1) % frames : Math.min(frames, frame + 1);
  show(frame, bright ? 1 - between : 1);
  show(next, bright ? between : between * 0.6);
  pen.restore();
}

export function bolt(
  pen: Pen,
  a: Point,
  b: Point,
  seed: number,
  { jag = 0.13, width = 2, alpha = 1, branches = 0 } = {},
) {
  let points = [a, b];
  let reach = Math.hypot(b[0] - a[0], b[1] - a[1]) * jag;
  for (let level = 0; level < 5; level++, reach *= 0.52) {
    const finer = [points[0]];
    for (let i = 1; i < points.length; i++) {
      const [from, to] = [points[i - 1], points[i]];
      const off = (n: number) => (chance(n) - 0.5) * 2 * reach;
      finer.push(
        [
          (from[0] + to[0]) / 2 + off(seed + level * 31 + i * 7),
          (from[1] + to[1]) / 2 + off(seed + level * 17 + i * 13 + 5),
        ],
        to,
      );
    }
    points = finer;
  }
  pen.save();
  pen.globalCompositeOperation = 'lighter';
  pen.lineJoin = pen.lineCap = 'round';
  for (const [wide, color, strength] of [
    [7, RED, 0.18],
    [3.4, ORANGE, 0.4],
    [1.5, YELLOW, 0.8],
    [0.6, HOT, 1],
  ] as const) {
    pen.strokeStyle = `rgba(${color},${strength * alpha})`;
    pen.lineWidth = width * wide;
    pen.beginPath();
    for (const point of points) pen.lineTo(...point);
    pen.stroke();
  }
  pen.restore();
  for (let j = 0; j < branches; j++) {
    const from =
      points[6 + Math.floor(chance(seed + j * 41) * (points.length - 14))];
    const way =
      Math.atan2(b[1] - a[1], b[0] - a[0]) +
      (chance(seed + j * 23) - 0.5) * 2.2;
    const far = 16 + chance(seed + j * 3) * 26;
    bolt(
      pen,
      from,
      [from[0] + Math.cos(way) * far, from[1] + Math.sin(way) * far],
      seed + j * 71 + 9,
      { jag: 0.2, width: width * 0.5, alpha: alpha * 0.7 },
    );
  }
}

/** The glowing line along these points; `cool` turns it to dead stone. */
export function beam(
  pen: Pen,
  points: Point[],
  { alpha = 1, width = 1, cool = 0 } = {},
) {
  if (points.length < 2 || alpha <= 0) return;
  pen.save();
  pen.lineCap = pen.lineJoin = 'round';
  const path = new Path2D();
  for (const point of points) path.lineTo(...point);
  if (cool < 1) {
    pen.globalCompositeOperation = 'lighter';
    for (const [wide, color, strength] of [
      [34, RED, 0.07],
      [24, RED, 0.13],
      [16, ORANGE, 0.2],
      [10, ORANGE, 0.42],
      [6, YELLOW, 0.8],
      [2.4, HOT, 1],
    ] as const) {
      pen.strokeStyle = `rgba(${color},${strength * alpha * (1 - cool)})`;
      pen.lineWidth = wide * width;
      pen.stroke(path);
    }
  }
  if (cool > 0) {
    pen.globalCompositeOperation = 'source-over';
    pen.strokeStyle = `rgba(58,46,40,${alpha * cool})`;
    pen.lineWidth = 5 * width;
    pen.stroke(path);
  }
  pen.restore();
}
/** The way from `a` to `b`, or a stretch of it, bent sideways by `bend`. */
export function leg(
  a: Point,
  b: Point,
  bend?: (at: number) => number,
  from = 0,
  to = 1,
): Point[] {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const length = Math.hypot(dx, dy) || 1;
  const steps = bend ? 22 : 1;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const at = mix(from, to, i / steps);
    const off = bend?.(at) ?? 0;
    return [
      a[0] + dx * at - (dy / length) * off,
      a[1] + dy * at + (dx / length) * off,
    ];
  });
}

/** The light behind something that flies along `path`, now at `k`. */
export function tail(
  pen: Pen,
  path: (k: number) => Point,
  k: number,
  { count = 12, length = 0.16, radius = 7, alpha = 0.8 } = {},
) {
  for (let i = count; i >= 0; i--) {
    const at = k - (length * i) / count;
    if (at < 0) continue;
    const [x, y] = path(at);
    glow(
      pen,
      x,
      y,
      radius * (1 - (0.7 * i) / count),
      heat(0.95 - (0.6 * i) / count),
      alpha * (1 - i / (count + 1)),
    );
  }
}

export function bubble(pen: Pen, x: number, y: number, r: number, alpha = 1) {
  pen.save();
  pen.globalAlpha *= alpha;
  pen.fillStyle = 'rgba(90,24,4,.55)';
  pen.beginPath();
  pen.arc(x, y, r, 0, TAU);
  pen.fill();
  pen.strokeStyle = 'rgba(255,150,54,.85)';
  pen.lineWidth = Math.max(0.6, r * 0.13);
  pen.stroke();
  pen.fillStyle = 'rgba(255,236,190,.9)';
  pen.beginPath();
  pen.arc(x - r * 0.38, y - r * 0.42, r * 0.2, 0, TAU);
  pen.fill();
  pen.restore();
}

// ── Letters on their own ────────────────────────────────────────────────────
type Finish = 'warm' | 'hot' | 'bone';
const letterPicture = (letter: string, finish: Finish) =>
  keep(`${finish} ${letter}`, () =>
    made(110, 110, (pen) => {
      pen.font = `400 64px '${HEADING}'`;
      pen.textAlign = 'center';
      const box = pen.measureText(letter);
      const x =
        55 - (box.actualBoundingBoxRight - box.actualBoundingBoxLeft) / 2;
      const y =
        55 + (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2;
      if (finish === 'bone') {
        pen.fillStyle = '#ddd3c4';
        pen.shadowColor = '#0008';
        pen.shadowBlur = 3;
        pen.fillText(letter, x, y);
        return;
      }
      const color = pen.createLinearGradient(0, 30, 0, 82);
      color.addColorStop(0, finish === 'hot' ? '#fff6dc' : '#ffb65a');
      color.addColorStop(1, finish === 'hot' ? '#ffc466' : '#e85a0c');
      pen.fillStyle = color;
      pen.shadowColor = '#ff6a10';
      pen.shadowBlur = 26;
      pen.fillText(letter, x, y);
      pen.shadowBlur = 9;
      pen.fillText(letter, x, y);
      pen.fillText(letter, x, y);
    }),
  );
export const boneLetter = (letter: string) =>
  letterPicture(letter.toUpperCase(), 'bone');
/** A letter in the air, `size` px tall; `hot` whitens it. */
export function glyph(
  pen: Pen,
  letter: string,
  x: number,
  y: number,
  size: number,
  { turn = 0, alpha = 1, hot = 1, sx = 1, sy = 1 } = {},
) {
  if (alpha <= 0.004) return;
  const shown = letter.toUpperCase();
  pen.save();
  pen.translate(x, y);
  pen.rotate(turn);
  pen.scale((size / 64) * sx, (size / 64) * sy);
  const before = pen.globalAlpha;
  pen.globalAlpha = before * alpha;
  pen.drawImage(letterPicture(shown, 'warm'), -55, -55, 110, 110);
  if (hot > 0) {
    pen.globalAlpha = before * alpha * clamp(hot);
    pen.drawImage(letterPicture(shown, 'hot'), -55, -55, 110, 110);
  }
  pen.restore();
}
const inked = new Map<string, Point[]>();
/** Points all over a letter, in no order, each within half a letter of 0. */
export function letterPoints(letter: string) {
  const shown = letter.toUpperCase();
  let points = inked.get(shown);
  if (points) return points;
  const picture = made(
    64,
    64,
    (pen) => {
      pen.font = `400 64px '${HEADING}'`;
      pen.textAlign = 'center';
      const box = pen.measureText(shown);
      pen.fillText(
        shown,
        32 - (box.actualBoundingBoxRight - box.actualBoundingBoxLeft) / 2,
        32 + (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2,
      );
    },
    1,
  );
  const { data } = picture.getContext('2d')!.getImageData(0, 0, 64, 64);
  points = [];
  for (let y = 0; y < 64; y += 2)
    for (let x = 0; x < 64; x += 2)
      if (data[(y * 64 + x) * 4 + 3] > 120)
        points.push([(x - 32) / 64, (y - 32) / 64]);
  const order = ([x, y]: Point) => chance(x * 91 + y * 37);
  points.sort((a, b) => order(a) - order(b));
  if (!points.length) points.push([0, 0]);
  inked.set(shown, points);
  return points;
}
