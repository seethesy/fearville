import { ORDER, reveal } from '../canvas.ts';
import {
  beam,
  bolt,
  flakes,
  glow,
  HOT,
  leg,
  ORANGE,
  RED,
  sparks,
  YELLOW,
} from '../effects.ts';
import { RESTING, type Frame } from '../frame.ts';
import {
  bump,
  chance,
  clamp,
  ease,
  mix,
  part,
  swing,
  TAU,
  type Point,
} from '../math.ts';

// Choosing letters: the first, each further one, the line to the finger and
// going back.
export type Choice = {
  no: number;
  stone: number;
  /** The stone before it, or for a letter taken back the one after. */
  other: number;
  /** Which letter of the word it is, from 0. */
  index: number;
};

/** The crust over the first letter breaks off its light. */
export function breakCrust(t: number, { no, stone }: Choice, frame: Frame) {
  const [x, y] = frame.table.stones[stone];
  const size = frame.table.stone;
  const look = frame.stone(stone, no);
  look.lit = ease.out(part(t, 0.15, 0.26));
  look.scale =
    1 + 0.1 * bump(part(t, 0.13, 0.4)) - 0.05 * bump(part(t, 0, 0.15));
  look.lift = RESTING * ease.back(part(t, 0.15, 0.5));
  look.halo =
    ease.out(part(t, 0.15, 0.3)) * (1 + 0.6 * bump(part(t, 0.15, 0.55)));
  const crack = ease.out(part(t, 0, 0.15));
  const fade = 1 - part(t, 0.15, 0.22);
  look.draw = (pen) => {
    if (fade <= 0) return;
    pen.save();
    pen.globalCompositeOperation = 'lighter';
    pen.lineCap = 'round';
    for (let j = 0; j < 9; j++) {
      let angle = (j * TAU) / 9 + chance(j) * 0.5;
      let far = 3;
      pen.beginPath();
      pen.moveTo(0, 0);
      for (let s = 0; s < 5; s++) {
        far += 7 * crack;
        angle += (chance(j * 7 + s) - 0.5) * 0.9;
        if (far < 34)
          pen.lineTo(Math.cos(angle) * far, Math.sin(angle) * far * 0.95);
      }
      pen.strokeStyle = `rgba(${RED},${0.6 * fade})`;
      pen.lineWidth = 5;
      pen.stroke();
      pen.strokeStyle = `rgba(${YELLOW},${fade})`;
      pen.lineWidth = 1.3;
      pen.stroke();
    }
    pen.restore();
  };
  frame.on('over', (pen) => {
    const since = t - 0.15;
    if (since > 0)
      glow(pen, x, y, 62 * size, HOT, 0.7 * (1 - part(since, 0, 0.18)));
    flakes(pen, {
      count: 20,
      seed: stone + 5,
      t: since,
      life: 0.6,
      x,
      y,
      wide: 80 * size,
      high: 74 * size,
      speed: 110,
      gravity: 330,
      size: 5.6,
      color: '#8a8078',
      drag: 3,
    });
    flakes(pen, {
      count: 9,
      seed: stone + 9,
      t: since,
      life: 0.45,
      x,
      y,
      wide: 74 * size,
      high: 66 * size,
      speed: 130,
      gravity: 300,
      size: 3.6,
      hot: 0.9,
      drag: 3,
    });
    for (let j = 0; j < 6; j++) {
      const way = (j * TAU) / 6 + stone;
      sparks(pen, {
        count: 2,
        seed: stone + j * 3,
        t: since,
        life: 0.4,
        x: x + 30 * size * Math.cos(way),
        y: y + 27 * size * Math.sin(way),
        angle: way,
        fan: 1.2,
        speed: 200,
        gravity: 300,
      });
    }
  });
  frame.ripple(x, y, t - 0.15, { strength: 0.7, life: 0.55 });
}

/** The line to a further letter shakes like a plucked string. */
export function pluck(
  t: number,
  { no, stone, other, index }: Choice,
  frame: Frame,
) {
  const { fx, table } = frame;
  const a = table.stones[other];
  const b = table.stones[stone];
  const far = Math.hypot(a[0] - b[0], a[1] - b[1]);
  const [dx, dy] = [(a[0] - b[0]) / far, (a[1] - b[1]) / far];
  const reach = 15 * Math.exp(-5.2 * t) * (1 - part(t, 0.6, 0.75));
  const wave = (s: number) =>
    Math.sin(Math.PI * s) * 0.8 +
    Math.sin(Math.PI * 3 * s) * 0.25 * Math.exp(-6 * t);
  // The line is drawn through the stones chosen now, so it only shakes while
  // these two still follow each other.
  const { chosen } = frame.show;
  if (chosen[index] === stone && chosen[index - 1] === other)
    fx.bends.set(index, (s) => reach * Math.cos(TAU * 8 * t) * wave(s));
  const nudge = 5 * swing(t, 6, 6);
  const [from, to] = [fx.stones[other], fx.stones[stone]];
  to.x = (to.x ?? 0) + dx * nudge;
  to.y = (to.y ?? 0) + dy * nudge;
  from.x = (from.x ?? 0) - dx * nudge;
  from.y = (from.y ?? 0) - dy * nudge;
  const look = frame.stone(stone, no);
  look.lit = ease.out(part(t, 0, 0.1));
  look.lift = RESTING * ease.spring(part(t, 0, 0.7), 2, 5);
  look.halo = look.lit * (1 + 0.4 * Math.exp(-7 * t));
  if (chosen.includes(stone))
    frame.on('line', (pen) => {
      pen.globalAlpha = 0.5;
      for (const side of [-0.85, -0.4, 0.4, 0.85])
        beam(
          pen,
          leg(a, b, (s) => reach * side * wave(s)),
          {
            alpha: 0.35 * clamp(reach / 6),
            width: 0.5,
          },
        );
    });
  for (const s of [0.35, 0.65])
    frame.ripple(mix(a[0], b[0], s), mix(a[1], b[1], s), t - 0.02, {
      strength: 0.45,
      life: 0.6,
    });
}

/** Lightning from the last letter to the finger, for as long as it is away. */
export function crackle(t: number, from: Point, finger: Point, frame: Frame) {
  if (Math.hypot(finger[0] - from[0], finger[1] - from[1]) < 24) return;
  frame.on('line', (pen) => {
    const n = Math.floor(t * 13);
    const k = t * 13 - n;
    bolt(pen, from, finger, n * 17 + 3, {
      width: 3.3,
      branches: 3,
      alpha: 1 - 0.35 * k,
    });
    bolt(pen, from, finger, (n - 1) * 17 + 3, {
      width: 1.4,
      alpha: 0.45 * (1 - k),
    });
    glow(pen, ...finger, 26, ORANGE, 0.7 + 0.3 * chance(n));
    glow(pen, ...finger, 10, HOT);
    glow(pen, ...from, 56, ORANGE, 0.35 + 0.2 * chance(n + 4));
    for (let j = 0; j < 3; j++)
      sparks(pen, {
        count: 4,
        seed: (n - j) * 3 + 2,
        t: (k + j) / 13,
        life: 0.24,
        x: finger[0],
        y: finger[1],
        speed: 130,
        gravity: 200,
        width: 1.2,
      });
  });
}

/** A letter taken back crusts over, and the line to it breaks. */
export function crustOver(
  t: number,
  { no, stone, other }: Choice,
  frame: Frame,
) {
  const look = frame.stone(stone, no);
  const k = ease.sine(part(t, 0.04, 0.68));
  look.mask = (pen, lit) =>
    reveal(pen, lit, [-45, -45, 90, 90], ORDER.crust(), 1 - k, {
      soft: 0.22,
      edge: 0.2,
      color: '#ff5a14',
      strength: 0.8,
    });
  look.halo = 1 - ease.out(part(t, 0, 0.4));
  look.lift = RESTING * (1 - ease.both(part(t, 0.2, 0.75)));
  const { stones } = frame.table;
  const cool = part(t, 0, 0.34);
  const broken = part(t, 0.34, 0.66);
  if (broken >= 1 || other < 0) return;
  frame.on('line', (pen) => {
    for (let j = 0; j < 8; j++) {
      const at = j / 8;
      const gap = 0.012 + 0.03 * broken * chance(j + 2);
      const alpha = 1 - clamp(broken * 1.5 - chance(j) * 0.5);
      if (alpha <= 0) continue;
      pen.save();
      pen.translate(0, broken * broken * 9 * chance(j + 5));
      beam(
        pen,
        leg(
          stones[other],
          stones[stone],
          undefined,
          at + gap,
          at + 1 / 8 - gap,
        ),
        { alpha, cool, width: 1 - 0.4 * broken },
      );
      pen.restore();
    }
  });
}
