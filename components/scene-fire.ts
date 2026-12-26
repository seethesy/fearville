// The fire on the chapel's roof, drawn on a canvas: the one scene that is.
// Its flames change shape all the time, which moving a finished picture
// cannot do. components/scene-blaze.tsx runs it; it loads with the "Evil
// Wins" scene alone. Measures are in the picture's own pixels.

/** The part of the picture the canvas covers, from its top left corner. */
export const FIRE_WIDTH = 390;
export const FIRE_HEIGHT = 330;

/** One tongue: where on the fire's line it stands (0 to 1), its width and
    height, how it curls, where its wave starts and how far it leans. */
type Tongue = readonly [
  at: number,
  width: number,
  height: number,
  curl: number,
  wave: number,
  lean: number,
];
type Point = readonly [x: number, y: number];

type Fire = {
  /** The line it burns along: a ridge, a hole or a window sill. */
  line: readonly Point[];
  height: number;
  /** Where on the line the inner flames draw together. */
  peak: number;
  /** Tongues at least this tall, next to the tallest, have a yellow core. */
  core: number;
  ink: number;
  /** Flamelets that tear off and burn out. */
  torn: number;
  /** How thick the fire is at its foot, next to its height. */
  body: number;
  front: readonly Tongue[];
  back: readonly Tongue[];
};

/** The holes in the roof, the ridge, two windows and the house beside it. */
const FIRES: readonly Fire[] = [
  {
    line: [
      [20.1, 276.9],
      [30.2, 268.3],
      [40.2, 274.7],
    ],
    height: 30,
    peak: 0.5,
    core: 0.3,
    ink: 1.5,
    torn: 1,
    body: 0.1,
    front: [
      [0.136, 6.856, 8.067, 0.184, -0.435, -0.74],
      [0.483, 10.54, 30, 0.234, 0.394, -0.645],
      [0.846, 7.722, 8.914, 0.265, -0.372, -0.71],
    ],
    back: [
      [0.219, 13.187, 13.191, 0.137, 0.362, -0.697],
      [0.708, 13.187, 16.016, -0.161, 0.218, -0.913],
    ],
  },
  {
    line: [
      [106.3, 245.7],
      [114.1, 253],
      [121.9, 258.9],
      [131.9, 253.1],
      [141.3, 247],
      [150.1, 251.2],
      [159.3, 253.5],
      [167.9, 245.8],
      [176.1, 237.6],
    ],
    height: 100,
    peak: 0.5,
    core: 0.42,
    ink: 2.8,
    torn: 0,
    body: 0.1,
    front: [
      [0.063, 10.867, 31.378, 0.296, 0.248, -0.765],
      [0.203, 13, 51.011, -0.236, 0.316, -0.592],
      [0.336, 9.798, 40.309, 0.236, 0.317, -0.637],
      [0.487, 16.1, 90, 0.142, 0.042, -0.711],
      [0.647, 11.219, 39.514, 0.264, -0.471, -0.692],
      [0.792, 13.591, 43.35, -0.181, 0.473, -0.653],
      [0.936, 11.021, 39.393, 0.132, -0.362, -0.606],
    ],
    back: [
      [0.079, 14.979, 37.8, -0.203, 0.063, -0.885],
      [0.272, 16.051, 55.561, 0.247, 0.239, -0.922],
      [0.426, 19.263, 66.681, -0.124, -0.273, -0.826],
      [0.63, 14.979, 48.57, 0.155, -0.24, -0.684],
      [0.771, 14.979, 40.675, 0.145, 0.336, -0.771],
      [0.954, 14.979, 48.181, -0.249, -0.288, -0.925],
    ],
  },
  {
    line: [
      [196.6, 221],
      [198.6, 236.5],
      [200.6, 245],
      [202, 245.1],
      [203.3, 243.2],
      [204.7, 243.3],
      [206, 241.2],
      [207.4, 241.2],
      [208.2, 229.3],
    ],
    height: 26,
    peak: 0.5,
    core: 0.3,
    ink: 2.4,
    torn: 1,
    body: 0.1,
    front: [
      [0.14, 13.876, 7.472, 0.243, -0.364, -0.671],
      [0.471, 19.008, 26, -0.228, -0.058, -0.566],
      [0.831, 16.798, 7.26, -0.204, 0.361, -0.619],
    ],
    back: [
      [0.179, 26.083, 12.385, 0.113, -0.266, -0.675],
      [0.876, 26.083, 10.152, 0.205, 0.303, -0.638],
    ],
  },
  {
    line: [
      [107.6, 322.9],
      [115.7, 322.9],
    ],
    height: 43.8,
    peak: 0.631,
    core: 0.42,
    ink: 1.7,
    torn: 0,
    body: 0.14,
    front: [
      [0.133, 2.152, 18.172, -0.284, -0.031, -0.595],
      [0.492, 3.669, 43.806, 0.217, 0.05, -0.582],
      [0.859, 2.279, 19.471, -0.276, 0.023, -0.746],
    ],
    back: [
      [0.236, 5.571, 21.428, 0.166, 0.033, -0.736],
      [0.799, 7.179, 27.611, -0.269, -0.446, -0.695],
    ],
  },
  {
    line: [
      [137.6, 322.9],
      [145.7, 322.9],
    ],
    height: 34.2,
    peak: 0.65,
    core: 0.42,
    ink: 1.7,
    torn: 0,
    body: 0.14,
    front: [
      [0.128, 2.077, 13.592, 0.173, 0.387, -0.654],
      [0.491, 3.801, 34.178, -0.178, 0.175, -0.667],
      [0.863, 2.223, 15.213, -0.15, -0.3, -0.62],
    ],
    back: [],
  },
  {
    line: [
      [69, 227],
      [79, 227],
    ],
    height: 20,
    peak: 0.5,
    core: 0.3,
    ink: 1.5,
    torn: 0,
    body: 0.1,
    front: [
      [0.151, 3.018, 4.812, -0.18, 0.436, -0.748],
      [0.52, 4.362, 20, -0.247, -0.048, -0.653],
      [0.869, 2.62, 5.083, -0.144, 0.372, -0.656],
    ],
    back: [],
  },
];

/** The colors of the flames, from the outside in, and the ink around them:
    the app's tokens, read from the page. */
export type FireColors = {
  ink: string;
  flames: readonly [string, string, string, string, string];
  ember: string;
};

/** How finely the fire is drawn; each step down costs the phone less. */
export type FireDetail = {
  /** Canvas pixels to a page pixel, at most. */
  density: number;
  /** Pictures a second. */
  rate: number;
  sparks: number;
  /** Straight pieces along one side of a tongue. */
  pieces: number;
};
export const FIRE_DETAIL: readonly FireDetail[] = [
  { density: 2, rate: 30, sparks: 30, pieces: 16 },
  { density: 1.25, rate: 24, sparks: 18, pieces: 10 },
  { density: 1, rate: 15, sparks: 10, pieces: 8 },
  { density: 0.75, rate: 8, sparks: 6, pieces: 6 },
];

const TURN = Math.PI * 2;

/** A point `at` (0 to 1) of the way along a fire's line. */
function pointOn(line: readonly Point[]) {
  const lengths = line
    .slice(1)
    .map(([x, y], i) => Math.hypot(x - line[i][0], y - line[i][1]));
  const whole = lengths.reduce((sum, length) => sum + length, 0);
  return (at: number): Point => {
    let left = Math.max(0, Math.min(1, at)) * whole;
    let i = 0;
    while (i < lengths.length - 1 && left > lengths[i]) left -= lengths[i++];
    const part = lengths[i] ? left / lengths[i] : 0;
    const [x, y] = line[i];
    const [nextX, nextY] = line[i + 1];
    return [x + (nextX - x) * part, y + (nextY - y) * part];
  };
}
const BURNING = FIRES.map((fire, i) => ({
  ...fire,
  on: pointOn(fire.line),
  /** So that no two fires move alike. */
  offset: i * 1.7,
}));
type Burning = (typeof BURNING)[number];

/** A tongue at one moment. */
type Flame = {
  at: number;
  width: number;
  height: number;
  curl: number;
  wave: number;
  lean: number;
  /** Its painted height next to the fire's tallest. */
  share: number;
};

/** Flames breathe at their own pace: height, lean and the travelling wave. */
function flameAt(
  [at, width, height, curl, wave, lean]: Tongue,
  i: number,
  fire: Burning,
  t: number,
  pace: number,
): Flame {
  const own = fire.offset + i * 2.4;
  const breath =
    1 +
    0.13 * Math.sin(t * 5.1 * pace + own) +
    0.09 * Math.sin(t * 8.7 * pace + own * 1.9);
  return {
    at,
    width,
    height: height * breath,
    curl: curl * (1.05 + 0.35 * Math.sin(t * 2.3 + own)),
    wave: wave - t * 6.2 * pace,
    lean: lean * (1 + 0.12 * Math.sin(t * 1.3 + fire.offset)),
    share: height / fire.height,
  };
}

type Pen = CanvasRenderingContext2D;

/** Adds a tongue's outline to the path: a tapering limb that bends with the
    wind while a wave travels up it. */
function tongue(
  pen: Pen,
  pieces: number,
  [x, y]: Point,
  {
    width,
    height,
    lean,
    curl,
    wave,
  }: Pick<Flame, 'width' | 'height' | 'lean' | 'curl' | 'wave'>,
  fat = 0.5,
) {
  const spine = (s: number): Point => [
    x +
      lean * height * s ** 1.5 +
      curl * height * Math.sin(Math.PI * 1.5 * s + wave) * s * 0.5,
    y - height * s,
  ];
  const far: Point[] = [];
  for (let i = 0; i <= pieces; i++) {
    const s = i / pieces;
    const [midX, midY] = spine(s);
    const [aheadX, aheadY] = spine(s + 0.02);
    const dx = aheadX - midX;
    const dy = aheadY - midY;
    const bulge = 1 + fat * Math.sin(Math.PI * Math.min(1, s * 1.35));
    const half =
      (width * 0.5 * (1 - s) ** 1.12 * bulge + 0.05) /
      (Math.hypot(dx, dy) || 1);
    if (i) pen.lineTo(midX - dy * half, midY + dx * half);
    else pen.moveTo(midX - dy * half, midY + dx * half);
    far.push([midX + dy * half, midY - dx * half]);
  }
  for (const [farX, farY] of far.toReversed()) pen.lineTo(farX, farY);
  pen.closePath();
}

/** The painted layers inside the outline, from the outside in: how tall and
    wide the tongues are, how far they draw together at the foot, and how
    tall a tongue must be to have the layer. */
const LAYERS = [
  { tall: 1, wide: 1, inset: 0, from: 0 },
  { tall: 0.78, wide: 0.72, inset: 0.06, from: 0 },
  { tall: 0.55, wide: 0.54, inset: 0.14, from: 'core' },
  { tall: 0.34, wide: 0.42, inset: 0.26, from: 0.42 },
] as const;

function drawFire(
  pen: Pen,
  fire: Burning,
  t: number,
  pieces: number,
  { ink, flames }: FireColors,
) {
  const pace = fire.height > 60 ? 0.8 : 1.15;
  const front = fire.front.map((of, i) => flameAt(of, i, fire, t, pace));
  const back = fire.back.map((of, i) =>
    flameAt(of, i + 9, fire, t, pace * 0.8),
  );
  const tallest = front.toSorted((a, b) => b.share - a.share);

  const frontPath = (tall: number, wide: number, inset: number, from = 0) => {
    pen.beginPath();
    for (const flame of front) {
      if (flame.share <= from) continue;
      const [x, y] = fire.on(fire.peak + (flame.at - fire.peak) * (1 - inset));
      const width = Math.min(
        Math.max(flame.width * 1.12, flame.height * 0.3),
        flame.height * 0.8 + 3,
      );
      tongue(pen, pieces, [x, y + 1], {
        ...flame,
        width: width * wide,
        height: flame.height * tall,
      });
    }
  };
  const backPath = () => {
    pen.beginPath();
    for (const flame of back) tongue(pen, pieces, fire.on(flame.at), flame);
  };
  /** The glowing foot all along the line. */
  const foot = (tall: number, inset: number, color: string, more = 0) => {
    pen.beginPath();
    for (let i = 0; i <= 8; i++)
      pen.lineTo(
        ...fire.on(fire.peak + (i / 8 - fire.peak) * (1 - inset * 0.9)),
      );
    pen.lineWidth =
      Math.max(1.4, fire.height * fire.body * tall * 0.8) * 2 + more;
    pen.strokeStyle = color;
    pen.stroke();
  };
  /** Flamelets tear off the tallest tongues, rise and burn out. */
  const tornPath = (grow: number) => {
    pen.beginPath();
    for (let i = 0; i < fire.torn; i++) {
      const age = (t * (0.75 + i * 0.13) + i * 0.47 + fire.offset) % 1;
      const from = tallest[i % tallest.length];
      const [x, y] = fire.on(from.at);
      const size =
        fire.height *
        0.15 *
        (1 - i * 0.15) *
        Math.sin(Math.PI * Math.min(1, age * 1.1 + 0.05));
      if (size > 0.6)
        tongue(
          pen,
          pieces,
          [
            x + from.lean * from.height * (1.05 + age * 0.3),
            y - from.height * (0.98 + age * 0.22),
          ],
          {
            width: size * 0.42 + grow,
            height: size * 1.2 + grow,
            lean: from.lean * 1.5,
            curl: 0.3,
            wave: from.wave,
          },
          1.1,
        );
    }
  };

  // The ink around it all, then a dark red that closes the slits between
  // the tongues, then the layers.
  const slits = (0.5 + fire.height * 0.012) * 2;
  pen.strokeStyle = ink;
  pen.lineWidth = fire.ink * 2 + slits;
  backPath();
  pen.stroke();
  frontPath(1, 1, 0);
  pen.stroke();
  pen.lineWidth = fire.ink * 2;
  tornPath(0);
  pen.stroke();
  foot(1, 0, ink, fire.ink * 2);
  pen.strokeStyle = pen.fillStyle = flames[0];
  pen.lineWidth = slits;
  backPath();
  pen.stroke();
  pen.fill();
  frontPath(1, 1, 0);
  pen.stroke();
  LAYERS.forEach(({ tall, wide, inset, from }, i) => {
    pen.fillStyle = flames[i + 1];
    frontPath(tall, wide, inset, from === 'core' ? fire.core : from);
    pen.fill();
    foot(tall, inset, flames[i + 1]);
    if (i > 1) return;
    tornPath(i ? -1.8 : 0);
    pen.fill();
  });
}

/** A number from 0 to 1 that is always the same for the same spark. */
const chance = (i: number, seed: number) => {
  const x = Math.sin((i + 1) * seed) * 43758.5453;
  return x - Math.floor(x);
};
const SPARKS = Array.from({ length: FIRE_DETAIL[0].sparks }, (_, i) => ({
  x: [160, 140, 118, 200, 30][i % 5] + (chance(i, 12.9) - 0.5) * 30,
  y: [206, 214, 200, 226, 266][i % 5],
  rise: 70 + chance(i, 78.2) * 90,
  speed: 0.16 + chance(i, 37.7) * 0.2,
  start: chance(i, 4.1),
  size: 0.8 + chance(i, 9.3) * 1.3,
  sway: chance(i, 5.7) * TURN,
}));

function drawSparks(pen: Pen, count: number, t: number, colors: FireColors) {
  for (const spark of SPARKS.slice(0, count)) {
    const age = (t * spark.speed + spark.start) % 1;
    const glimmer = 0.75 + 0.25 * Math.sin(t * 11 + spark.sway);
    pen.globalAlpha = Math.min(1, age * 8) * (1 - age) * glimmer;
    pen.fillStyle = age < 0.5 ? colors.ember : colors.flames[2];
    pen.beginPath();
    pen.ellipse(
      spark.x -
        spark.rise * age * (0.62 + 0.3 * age) +
        Math.sin(t * 2.2 + spark.sway) * 5 * age,
      spark.y - spark.rise * age,
      spark.size * 1.6,
      spark.size * 0.8,
      Math.sin(t + spark.sway) * 0.5 - 2.2,
      0,
      TURN,
    );
    pen.fill();
  }
  pen.globalAlpha = 1;
}

/** Draws the whole fire as it is `t` seconds in. `scale` is canvas pixels to
    a picture pixel. */
export function drawBlaze(
  pen: Pen,
  t: number,
  scale: number,
  { sparks, pieces }: FireDetail,
  colors: FireColors,
) {
  pen.setTransform(scale, 0, 0, scale, 0, 0);
  pen.clearRect(0, 0, FIRE_WIDTH, FIRE_HEIGHT);
  pen.lineJoin = pen.lineCap = 'round';
  for (const fire of BURNING) drawFire(pen, fire, t, pieces, colors);
  drawSparks(pen, sparks, t, colors);
}

/** The page's speed the fire must leave room for, in frames a second. */
const SMOOTH = 50;
/** How long it counts frames before it judges, in milliseconds. */
const WATCH = 1000;
/** The detail for a screen that is slow by itself. */
const SAVING = 1;

/**
 * Chooses the fire's detail by the page's own speed. Call it with each
 * frame's time; it answers the step of `FIRE_DETAIL` to draw. After a second
 * below fifty frames it goes one step down, until the page is smooth. If
 * even the last step changes nothing, the fire is not what holds the page
 * back (a phone saving power shows thirty frames at best), so it settles for
 * one step down. A long pause (the page was away) starts the second over.
 */
export function fireKeeper() {
  let level = 0;
  let settled = false;
  let before = 0;
  let from = 0;
  let last = 0;
  let frames = 0;
  const judge = (rate: number) => {
    if (settled || rate >= SMOOTH) return;
    before ||= rate;
    if (level < FIRE_DETAIL.length - 1) level++;
    else {
      settled = true;
      if (rate < before * 1.1) level = SAVING;
    }
  };
  return (now: number) => {
    const away = now - last > 500;
    last = now;
    if (!from || away) {
      from = now;
      frames = 0;
    } else {
      frames++;
      if (now - from >= WATCH) {
        judge((frames * 1000) / (now - from));
        from = now;
        frames = 0;
      }
    }
    return level;
  };
}
