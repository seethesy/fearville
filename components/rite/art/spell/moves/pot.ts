import { ORDER, reveal, scratch } from '../canvas.ts';
import { hotTile } from '../draw.ts';
import {
  boneLetter,
  bubble,
  drops,
  dust,
  embers,
  glow,
  glyph,
  heat,
  HOT,
  ORANGE,
  puff,
  sparks,
  tail,
} from '../effects.ts';
import type { Frame } from '../frame.ts';
import {
  bump,
  chance,
  clamp,
  curve,
  ease,
  mix,
  part,
  swing,
  TAU,
  type Point,
} from '../math.ts';
import { blank, shine } from '../verse.ts';
import { BREW, CANDLES, POT, WIDTH } from '../table.ts';
import { surface } from './shared.ts';
import { pourVerse } from './verse.ts';

// What the whole cauldron does: letters shuffled, the opening, the ending,
// and the fire going out.
export type Shuffle = {
  /** For each stone, the stone its new letter comes from. */
  order: number[];
  /** The letters before. */
  from: string[];
};

/** The brew is stirred and carries the stones round to their new places. */
export function stir(t: number, { order }: Shuffle, frame: Frame) {
  const { fx, table } = frame;
  const count = order.length;
  const k = ease.both(part(t, 0.05, 1.4));
  const mid = bump(part(t, 0.05, 1.4));
  fx.pressed = bump(part(t, 0, 0.3));
  fx.brew.turn = TAU * k;
  fx.brew.twist = 2.6 * mid;
  fx.brew.glow = 0.12 * mid;
  const across = table.stones[0]
    ? Math.max(...table.stones.map(([x]) => x)) - POT[0]
    : 91;
  const down = POT[1] - table.stones[0][1];
  // With an odd number of stones the ring has no widest point on the right.
  const wide = across / Math.max(...table.angles.map(Math.cos));
  order.forEach((from, to) => {
    let steps = (((to - from) % count) + count) % count;
    if (steps > count / 2) steps -= count;
    const angle = table.angles[from] + (TAU + (steps * TAU) / count) * k;
    const far = 1 - 0.42 * mid * (to % 2) + 0.07 * mid * (1 - (to % 2));
    const look = fx.stones[to];
    look.scale = 1 - 0.2 * mid;
    look.x = POT[0] + wide * far * Math.cos(angle) - table.stones[to][0];
    look.y = POT[1] + down * far * Math.sin(angle) - table.stones[to][1];
    look.turn = 0.22 * mid * Math.sin(angle * 2 + to);
    look.lift = 0.18 * mid;
    look.front = to % 2;
  });
  for (let i = 0; i < 4; i++)
    frame.ripple(BREW.x, BREW.y, t - 0.1 - i * 0.24, {
      strength: 0.35,
      life: 0.7,
    });
  frame.on('brew', (pen) => {
    pen.globalCompositeOperation = 'lighter';
    pen.lineCap = 'round';
    for (let i = 0; i < 3; i++)
      for (let s = 0; s < 22; s++) {
        const angle = TAU * k + (i * TAU) / 3 - s * 0.075;
        const far = 0.36 + 0.2 * i + 0.004 * s;
        pen.strokeStyle = `rgba(${heat(0.85 - 0.03 * s)},${mid * (1 - s / 22) * 0.55})`;
        pen.lineWidth = 3.4 * (1 - s / 26);
        pen.beginPath();
        pen.ellipse(
          BREW.x,
          BREW.y,
          BREW.across * far,
          BREW.down * far,
          0,
          angle - 0.08,
          angle,
        );
        pen.stroke();
      }
  });
}

/** Every stone goes under and comes up with another letter. */
export function dunk(t: number, { from }: Shuffle, frame: Frame) {
  const { fx, table } = frame;
  fx.pressed = bump(part(t, 0, 0.3));
  // Eight stones start a little closer together, to end with the sound.
  const step = Math.min(0.06, 0.3 / (from.length - 1));
  table.stones.forEach(([x, y], j) => {
    const look = fx.stones[j];
    const since = t - j * step;
    const down = ease.both(part(since, 0, 0.36));
    const up = ease.both(part(since, 0.5, 0.86));
    if (since < 0.45) look.letter = from[j];
    look.sink = down - up;
    look.lift =
      0.3 * bump(part(since, 0.72, 1.1)) + 0.12 * bump(part(since, 0, 0.12));
    look.wet = up * (1 - part(since, 0.86, 1.15));
    look.turn =
      0.12 * swing(Math.max(0, since - 0.6), 2.2, 5) * (j % 2 ? 1 : -1);
    frame.ripple(x, y, since - 0.2, { strength: 0.75, life: 0.5 });
    frame.ripple(x, y, since - 0.6, { strength: 0.75, life: 0.5 });
    frame.on('brew', (pen) => {
      for (let i = 0; i < 7; i++) {
        const k = part(since, 0.28 + i * 0.04, 0.5 + i * 0.05);
        if (k > 0 && k < 1)
          bubble(
            pen,
            x + (chance(i + j * 9) - 0.5) * 38,
            y + (chance(i + j * 5 + 3) - 0.5) * 30,
            1.5 + 5 * k * chance(i + j),
            1 - ease.in(k),
          );
      }
    });
    frame.on('over', (pen) =>
      drops(pen, {
        count: 5,
        seed: j + 2,
        t: since - 0.6,
        x,
        y: y + 4,
        speed: 120,
        radius: 2.4,
        apart: 46,
      }),
    );
  });
}

/** The letters light, leave their stones and settle on others. */
export function trade(t: number, { order, from }: Shuffle, frame: Frame) {
  const { fx, show, table, pictures } = frame;
  fx.pressed = bump(part(t, 0, 0.3));
  const step = Math.min(0.04, 0.2 / (order.length - 1));
  order.forEach((source, to) => {
    const look = fx.stones[to];
    const away = part(t, 0.02 + to * 0.03, 0.24 + to * 0.03);
    const k = part(t, 0.18 + source * step, 0.92 + source * step);
    const home = part(t, 0.9 + source * step, 1.35 + source * step);
    const [a, b] = [table.stones[source], table.stones[to]];
    look.letter = '';
    look.lit = 0;
    look.halo =
      0.5 * (bump(part(t, 0.02 + to * 0.03, 0.4 + to * 0.03)) + bump(home));
    look.draw = (pen) => {
      const before = pen.globalAlpha;
      const face = (letter: string, lit: boolean, alpha: number) => {
        if (alpha <= 0) return;
        pen.globalAlpha = before * alpha;
        pen.drawImage(
          pictures.of(`stone-${letter}${lit ? '-lit' : ''}`),
          -45,
          -45,
          90,
          90,
        );
        pen.globalAlpha = before;
      };
      if (away <= 0) face(from[to], false, 1);
      else if (away < 1) face(from[to], true, bump(0.5 + away * 0.5));
      if (home > 0) {
        face(show.letters[to], false, 1);
        face(show.letters[to], true, 1 - ease.both(home));
      }
    };
    if (k > 0 && k < 1)
      frame.on('over', (pen) => {
        const mid: Point = [
          195 + (a[0] + b[0] - 390) * 0.1 + (b[1] - a[1]) * 0.5,
          677 + (a[1] + b[1] - 1354) * 0.1 - (b[0] - a[0]) * 0.5 - 30,
        ];
        const way = (v: number) =>
          curve([a[0], a[1] - 3], mid, [b[0], b[1] - 3], v);
        const at = ease.both(k);
        tail(pen, way, at, { radius: 13, length: 0.2, count: 14, alpha: 0.6 });
        glyph(
          pen,
          show.letters[to],
          ...way(at),
          54 * table.stone * (1 + 0.12 * bump(k)),
          { turn: 0.25 * Math.sin(k * TAU) },
        );
      });
    frame.ripple(...b, t - 0.9 - source * step, { strength: 0.5, life: 0.5 });
  });
}

/** The puzzle opens: the pot flings out its tiles, the verse and the stones. */
export function erupt(t: number, _: unknown, frame: Frame) {
  const { fx, table } = frame;
  const from: Point = [195, 672];
  fx.brew.pull = -0.22 * bump(part(t, 0, 0.3));
  fx.brew.glow = 0.9 * bump(part(t, 0.1, 1.5));
  fx.brew.boil = bump(part(t, 0.05, 1.7));
  fx.brew.time = t * 1.4;
  fx.camera.y = 2.2 * swing(Math.max(0, t - 0.22), 13, 5);
  // However many tiles, the last one has landed before the stones are up.
  const step = Math.min(0.036, 1.66 / table.thrown.length);
  table.thrown.forEach((tile, i) => {
    const look = frame.tile(tile);
    const since = t - 0.24 - i * step;
    const k = part(since, 0, 0.62);
    const landed = since - 0.62;
    if (since <= 0) {
      look.hide = true;
      return;
    }
    look.over = landed < 0.1;
    if (k < 1) {
      const [x, y] = curve(
        from,
        [
          mix(from[0], tile.x, 0.6) + (chance(i) - 0.5) * 90,
          tile.y - 150 - 60 * chance(i + 4),
        ],
        [tile.x, tile.y],
        ease.sine(k),
      );
      look.x = x - tile.x;
      look.y = y - tile.y;
      look.scale = mix(0.35, 1, ease.out(k)) * (1 + 0.35 * bump(k));
      look.turn = (chance(i + 7) - 0.5) * 9 * (1 - k);
      frame.on('over', (pen) => glow(pen, x, y, 54, ORANGE, 0.8 * (1 - k)));
    } else {
      look.squash = 1 - 0.14 * bump(part(landed, 0, 0.14));
      frame.on('tiles', (pen) =>
        hotTile(pen, frame, tile, 0.8 * (1 - part(landed, 0, 0.35))),
      );
    }
    frame.on('over', (pen) => dust(pen, tile.x, tile.y + 3, landed, i));
  });
  frame.on('over', (pen) => {
    puff(pen, frame.pictures, 'burst', [195, 690, 190], part(t, 0.2, 0.95), {
      alpha: 0.9,
    });
    sparks(pen, {
      count: 34,
      seed: 5,
      t: t - 0.22,
      life: 0.9,
      x: 195,
      y: 665,
      fan: 1.3,
      speed: 560,
      gravity: 620,
      width: 2,
      spread: 0.4,
    });
    drops(pen, {
      count: 16,
      seed: 8,
      t: t - 0.24,
      x: 195,
      y: 672,
      speed: 430,
      radius: 4,
      apart: 110,
      gravity: 760,
      spread: 0.4,
    });
    puff(pen, frame.pictures, 'steam', [195, 690, 210], part(t, 0.5, 1.6), {
      alpha: 0.7,
    });
  });
  for (let i = 0; i < 4; i++)
    frame.ripple(BREW.x, BREW.y, t - 0.22 - i * 0.2, {
      strength: 1.3 - 0.2 * i,
      life: 0.8,
      speed: 1.4,
    });
  const flight = part(t, 0.62, 1.32);
  const near = ease.out(flight);
  const lies = t - 1.32;
  if (flight <= 0) fx.paper.hide = true;
  else if (flight < 1 || lies < 0.3)
    fx.paper = {
      y: mix(from[1] - table.paper.y, 0, near) - 60 * bump(flight),
      turn: 1.6 * (1 - near),
      scale: mix(0.15, 1, near) * (1 + 0.1 * bump(flight)),
      squash: 1 - 0.06 * bump(part(lies, 0, 0.2)),
      alpha: part(flight, 0, 0.15),
    };
  // Six stones or eight, the last one floats when the opening ends.
  surface(frame, t, 1.45, Math.min(0.06, 0.36 / table.stones.length));
}

/** The ending: the verse is spoken into the pot, and light stands over it. */
export function speakInto(t: number, _: unknown, frame: Frame) {
  const { fx, table } = frame;
  const arrived = pourVerse(t, frame);
  fx.brew.glow = 0.9 * arrived * (1 - 0.55 * ease.both(part(t, 3, 3.8)));
  fx.brew.twist = 2.2 * bump(part(t, 0.4, 3));
  fx.brew.boil = 0.5 * arrived * (1 - part(t, 3, 3.7));
  fx.brew.time = t;
  fx.dark =
    0.5 * ease.both(part(t, 0.2, 1.2)) * (1 - ease.both(part(t, 2.7, 3.6)));
  fx.now.alpha = ease.both(part(t, 2.7, 3.3));
  for (let i = 0; i < 9; i++)
    frame.ripple(195 + 30 * (chance(i) - 0.5), 677, t - 1 - i * 0.17, {
      strength: 0.8,
      life: 0.6,
    });
  const since = t - 2.35;
  const alpha =
    ease.out(part(since, 0, 0.25)) * (1 - ease.both(part(since, 0.7, 1.35)));
  const above = table.top - 30;
  frame.on('over', (pen) => {
    if (alpha > 0) {
      // The rays are all soft: a quarter of the screen's pixels shows the same.
      const high = 690 - above;
      const [rays, on] = scratch(Math.ceil(WIDTH / 4), Math.ceil(high / 4));
      on.scale(rays.width / WIDTH, rays.height / high);
      on.translate(0, -above);
      on.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 26; i++) {
        const off = chance(i) + chance(i + 31) - 1;
        const x =
          195 +
          off * 120 * (0.35 + 0.65 * ease.out(part(since, 0, 0.4))) +
          5 * Math.sin(t * 1.7 + i);
        const width = 16 + 44 * chance(i + 3);
        const flicker =
          0.55 + 0.45 * Math.sin(t * (5 + 7 * chance(i + 5)) + i * 2);
        const color = heat(0.85 - 0.5 * Math.abs(off));
        const strength = 0.17 * alpha * flicker * (1 - 0.5 * Math.abs(off));
        const tip = mix(
          690,
          above,
          ease.out(part(since, 0.03 * chance(i), 0.4)),
        );
        const ray = on.createLinearGradient(x - width, 0, x + width, 0);
        ray.addColorStop(0, `rgba(${color},0)`);
        ray.addColorStop(0.5, `rgba(${color},${strength})`);
        ray.addColorStop(1, `rgba(${color},0)`);
        on.fillStyle = ray;
        on.beginPath();
        on.moveTo(x - width * 0.8, 690);
        on.lineTo(x - width * 1.25 + off * 40, tip);
        on.lineTo(x + width * 1.25 + off * 40, tip);
        on.lineTo(x + width * 0.8, 690);
        on.fill();
      }
      pen.save();
      pen.globalCompositeOperation = 'lighter';
      pen.drawImage(rays, 0, above, WIDTH, high);
      for (let i = 0; i < 30; i++) {
        const k = (((since * 1.5 + chance(i)) % 1) + 1) % 1;
        const x = 195 + (chance(i + 5) - 0.5) * 150;
        const y = mix(690, above, k);
        pen.strokeStyle = `rgba(${HOT},${alpha * bump(k) * 0.6})`;
        pen.lineWidth = 1.3;
        pen.beginPath();
        pen.moveTo(x, y);
        pen.lineTo(x, y + 46);
        pen.stroke();
      }
      glow(pen, 195, 684, 150, HOT, 0.8 * alpha);
      pen.restore();
    }
    embers(pen, {
      count: 80,
      seed: 5,
      t: since,
      life: 1.2,
      x: 195,
      y: 560,
      wide: 220,
      high: 240,
      rise: 230,
      spread: 0.5,
      width: 1.9,
    });
  });
  for (const tile of table.tiles) {
    const flare = bump(part(since - Math.abs(tile.x - 195) / 900, 0, 0.7));
    const look = frame.tile(tile);
    look.flash = 0.8 * flare;
    look.brighter = 1 + 1.2 * flare;
  }
  table.stones.forEach((_, i) => {
    const look = fx.stones[i];
    look.lit = ease.both(part(since, 0.1 + i * 0.05, 0.5 + i * 0.05));
    look.halo = look.lit * (1 + 0.5 * bump(part(since, 0.1, 1)));
  });
  for (let i = 0; i < 12; i++)
    fx.runes[i] =
      1.2 * part(arrived, i / 12, i / 12 + 0.1) * (1 - 0.5 * part(t, 3.2, 3.8));
}

const ASH = ['#cfc5b8', '#978c80', '#e6dccd'];
/** Giving up: the fire dies, and the missing letters settle as pale ash. */
export function fireDies(t: number, _: unknown, frame: Frame) {
  const { fx, show, table } = frame;
  const cold = ease.both(part(t, 0.1, 1.7));
  fx.brew.cold = cold;
  fx.dark = 0.5 * ease.both(part(t, 0.3, 1.8));
  fx.brewLight = 1 - cold;
  CANDLES.forEach(([x, y], i) => {
    const out = 0.35 + i * 0.3;
    fx.candles[i] = clamp(
      1 -
        part(t, out, out + 0.35) -
        0.15 * Math.sin(t * 40) * bump(part(t, out, out + 0.35)),
    );
    frame.on('over', (pen) =>
      puff(
        pen,
        frame.pictures,
        'smoke',
        [x + 1, y + 8, 50],
        part(t, out + 0.25, out + 1.5),
        { alpha: 0.9, flip: i % 2 === 0 },
      ),
    );
  });
  frame.on('over', (pen) => {
    puff(pen, frame.pictures, 'smoke', [165, 690, 170], part(t, 0.7, 2.6), {
      alpha: 0.55,
    });
    puff(pen, frame.pictures, 'smoke', [235, 695, 150], part(t, 1, 2.9), {
      alpha: 0.5,
      flip: true,
    });
  });
  const missing = table.tiles
    .filter(
      ({ words }) =>
        words.some(({ slot }) => show.gave.has(slot)) &&
        !words.some(({ slot }) => frame.found(slot)),
    )
    .toSorted((a, b) => a.y - b.y || a.x - b.x);
  // The last letter has settled before the verse fills.
  const step = Math.min(0.07, 1.4 / Math.max(1, missing.length));
  missing.forEach((tile, i) => {
    const settles = 1.15 + i * step;
    const k = part(t, settles, settles + 0.55);
    const letter = frame.letterOf(tile)!;
    if (k < 1) {
      frame.tile(tile).bone = 0;
      if (k > 0)
        frame.on('tiles', (pen) => {
          const side = 58.4 * table.unit;
          pen.globalAlpha = 0.92;
          reveal(
            pen,
            boneLetter(letter),
            [tile.x - side / 2, tile.y - table.unit - side / 2, side, side],
            ORDER.spots(i, 1.5),
            ease.sine(k),
            { soft: 0.22 },
          );
        });
    }
    frame.on('over', (pen) => {
      for (let j = 0; j < 7; j++) {
        const r = (n: number) => chance(i * 17 + j * 3 + n);
        const fall = part(
          t,
          settles - 0.75 + r(1) * 0.3,
          settles + 0.2 + r(1) * 0.2,
        );
        if (fall <= 0 || fall >= 1) continue;
        const size = 1.4 + 2 * r(6);
        pen.save();
        pen.translate(
          tile.x +
            (r(2) - 0.5) * 22 +
            (1 - fall) * 40 * Math.sin(fall * 5 + r(3) * 6),
          tile.y + (r(4) - 0.5) * 24 - (1 - fall) * (130 + 70 * r(5)),
        );
        pen.rotate(fall * 8 * r(7));
        pen.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(t * 5 + j)));
        pen.globalAlpha = Math.min(1, fall * 5) * 0.85;
        pen.fillStyle = ASH[j % 3];
        pen.fillRect(-size, -size * 0.6, size * 2, size * 1.2);
        pen.restore();
      }
    });
  });
  const written = part(t, 2.2, 2.9);
  for (const slot of show.gave)
    fx.words.set(slot, {
      wide: ease.both(clamp(written * 1.6)),
      draw: (pen, piece) => {
        blank(pen, piece, 1 - written);
        shine(
          pen,
          table,
          piece.text,
          piece.x,
          piece.y,
          ease.both(part(written, 0.3, 1)),
          'bone',
        );
      },
    });
}
