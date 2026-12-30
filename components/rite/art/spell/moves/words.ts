import { ORDER, reveal, type Pen } from '../canvas.ts';
import {
  dust,
  embers,
  glow,
  glyph,
  HOT,
  letterPoints,
  ORANGE,
  puff,
  shadow,
  sparks,
  tail,
  YELLOW,
} from '../effects.ts';
import { RESTING, type Cast, type Frame } from '../frame.ts';
import {
  bump,
  chance,
  curve,
  ease,
  mix,
  part,
  swing,
  TAU,
  type Point,
} from '../math.ts';
import { BREW } from '../table.ts';
import {
  fly,
  holdLine,
  land,
  letGo,
  letterSize,
  thrown,
  tilesOf,
} from './shared.ts';

// A word that is right goes from its stones into the crossword.

/** Four letters fly like embers. */
export function flyEmbers(t: number, cast: Cast, frame: Frame) {
  letGo(frame, cast, t, { hold: 0.05, fade: 0.3 });
  const { stones } = frame.table;
  const tiles = tilesOf(frame, cast);
  cast.stones.forEach((i, j) => {
    const since = t - j * 0.1;
    const look = frame.stone(i, cast.no);
    const tile = tiles[j];
    const way = thrown(j, stones[i], tile);
    const k = part(since, 0.02, 0.6);
    look.lit = 1 - part(since, 0, 0.05);
    look.halo = 1 - part(since, 0, 0.2);
    look.lift =
      RESTING * (1 - part(since, 0, 0.25)) + 0.5 * bump(part(since, 0, 0.2));
    const landed = since - 0.58;
    land(frame, tile, cast, landed);
    frame.on('over', (pen) => {
      if (k > 0 && k < 1) {
        const at = ease.both(k);
        const [x, y] = way(at);
        tail(pen, way, at, { radius: 15, length: 0.2, count: 18, alpha: 0.75 });
        embers(pen, {
          count: 9,
          seed: j * 7,
          t: since,
          life: 0.6,
          x,
          y,
          wide: 14,
          high: 14,
          rise: 12,
          spread: 0.5,
        });
        glyph(
          pen,
          cast.word[j],
          x,
          y,
          letterSize(frame.table, at) * (1 + 0.32 * bump(k)),
          {
            turn: 0.5 * Math.sin(k * Math.PI) * (j % 2 ? 1 : -1),
          },
        );
      }
      sparks(pen, {
        count: 10,
        seed: j + 3,
        t: landed,
        life: 0.36,
        x: tile.x,
        y: tile.y,
        speed: 135,
        gravity: 240,
      });
      dust(pen, tile.x, tile.y, landed, j);
    });
  });
}

/** Five letters or more hang over the tiles and are branded into them. */
export function brand(t: number, cast: Cast, frame: Frame) {
  letGo(frame, cast, t, { hold: 0.02, fade: 0.25 });
  const { stones, stone, unit } = frame.table;
  const tiles = tilesOf(frame, cast);
  let shake = 0;
  cast.stones.forEach((i, j) => {
    const from = stones[i];
    const tile = tiles[j];
    const up = ease.both(part(t, j * 0.025, 0.5 + j * 0.025));
    const strike = 0.72 + j * 0.12;
    const down = ease.in(part(t, strike - 0.09, strike));
    const since = t - strike;
    const x = mix(from[0], tile.x, up);
    const y = mix(from[1], tile.y - 30, up) + 30 * down;
    const size = mix(54 * stone, 58 * unit, up) * (1 - 0.38 * down);
    frame.stone(i, cast.no).lit = 1 - part(t, j * 0.025, 0.06 + j * 0.025);
    land(frame, tile, cast, since, 1.2);
    if (since > 0) {
      shake += 2.4 * swing(since, 16, 13);
      frame.tile(tile).squash = 1 - 0.12 * bump(part(since, 0, 0.12));
    }
    frame.on('over', (pen) => {
      if (since < 0) {
        if (up > 0.4) {
          pen.globalAlpha = 0.55 * up * (1 - 0.4 * down);
          pen.drawImage(shadow(), x - 20, tile.y - 12 + 8 * (1 - down), 40, 30);
          pen.globalAlpha = 1;
        }
        glow(pen, x, y, size * 0.8, ORANGE, 0.55);
        glyph(
          pen,
          cast.word[j],
          x,
          y + Math.sin(t * 9 + j) * 1.5 * up * (1 - down),
          size,
        );
        return;
      }
      for (const side of [-1, 1])
        sparks(pen, {
          count: 9,
          seed: j * 3 + side,
          t: since,
          life: 0.34,
          x: tile.x + side * 15 * unit,
          y: tile.y + 12 * unit,
          angle: side > 0 ? -0.35 : Math.PI + 0.35,
          fan: 0.8,
          speed: 210,
          gravity: 320,
        });
      puff(
        pen,
        frame.pictures,
        'smoke',
        [tile.x, tile.y + 12, 58],
        part(since, 0.02, 0.85),
        { alpha: 0.85, flip: j % 2 === 0 },
      );
      glow(pen, tile.x, tile.y, 44, HOT, 1 - part(since, 0, 0.12));
    });
  });
  frame.fx.camera.y += shake;
}

const FLIES = 54;
/** Three letters come apart into fireflies and gather again on the tiles. */
export function fireflies(t: number, cast: Cast, frame: Frame) {
  letGo(frame, cast, t, { hold: 0.05, fade: 0.35 });
  const { stones, stone, unit } = frame.table;
  const tiles = tilesOf(frame, cast);
  cast.stones.forEach((i, j) => {
    const from = stones[i];
    const to = tiles[j];
    const late = j * 0.09;
    const look = frame.stone(i, cast.no);
    look.mask = (pen, lit) =>
      reveal(
        pen,
        lit,
        [-45, -45, 90, 90],
        ORDER.spots(j),
        1 - part(t, late, late + 0.34),
        { soft: 0.12 },
      );
    look.halo = 1 - part(t, late, late + 0.3);
    const gathered = part(t, late + 1.12, late + 1.6);
    const before = frame.litBefore(to, cast.slot!);
    const tile = frame.tile(to);
    tile.in ||= before || gathered >= 1;
    if (!tile.in) {
      tile.lit = 0;
      if (gathered > 0)
        tile.mask = (pen, lit) =>
          reveal(
            pen,
            lit,
            [-21.5, -21.5, 43, 43],
            ORDER.spots(j + 3),
            ease.sine(gathered),
            { soft: 0.3 },
          );
    } else {
      tile.lit = 1;
      tile.mask = undefined;
    }
    tile.glow = tile.in ? 1 : gathered;
    tile.flash = 0.6 * bump(part(t, late + 1.3, late + 1.85));
    const points = letterPoints(cast.word[j]);
    frame.on('over', (pen) => {
      for (let m = 0; m < FLIES; m++) {
        const r = (n: number) => chance(j * 50 + m * 3.3 + n);
        const start = late + r(1) * 0.34;
        const long = 0.72 + 0.42 * r(2);
        const k = part(t, start, start + long);
        const rested = t - start - long;
        if (t < start || rested > 0.22) continue;
        const [u, v] = points[(m * 7) % points.length];
        const at = ease.both(k);
        const away = Math.sin(Math.PI * k);
        const x =
          mix(from[0] + u * 54 * stone, to.x + u * 36 * unit, at) +
          away * (Math.sin(t * 4.4 + r(3) * 7) * 26 + (r(4) - 0.5) * 90);
        const y =
          mix(from[1] + v * 54 * stone, to.y + v * 36 * unit, at) +
          away * (Math.cos(t * 3.7 + r(5) * 7) * 20 + (r(6) - 0.5) * 56);
        const blink = 0.55 + 0.45 * Math.sin(t * (10 + r(7) * 9) + r(8) * 7);
        const alpha =
          k >= 1 ? 1 - rested / 0.22 : Math.min(1, (t - start) * 12);
        glow(pen, x, y, 7.5, r(9) > 0.5 ? YELLOW : ORANGE, alpha * blink * 0.8);
        glow(pen, x, y, 2.7, HOT, alpha * (0.5 + 0.5 * blink));
      }
    });
  });
}

const ring = (pen: Pen, grown: number, from: number, to: number) => {
  pen.beginPath();
  pen.ellipse(BREW.x, BREW.y, 140 + grown, 128 + grown * 0.91, 0, from, to);
};
/** The word with every letter: the runes light all round and it bursts out. */
export function fullRing(t: number, cast: Cast, frame: Frame) {
  const { fx, table } = frame;
  holdLine(frame, cast, t, 0.62);
  for (let i = 0; i < 12; i++) {
    const at = (i + 10) % 12;
    fx.runes[at] = Math.max(
      fx.runes[at],
      (1.1 + 0.6 * bump(part(t, 0.55, 1))) *
        ease.out(part(t, 0.04 + i * 0.042, 0.12 + i * 0.042)) *
        (1 - ease.both(part(t, 1.3, 2.2))),
    );
  }
  const burst = t - 0.62;
  fly(frame, cast, t, {
    leaves: () => 0.66,
    lasts: (j) => 0.52 + 0.05 * j,
    swell: 0.75,
    spin: 0.7,
    sparkCount: 16,
    path: (j, from, to) => {
      const angle = table.angles[cast.stones[j]];
      const high: Point = [
        195 + 207 * Math.cos(angle),
        320 + 150 * Math.sin(angle),
      ];
      return (k) => curve([from[0], from[1] - 6], high, [to.x, to.y], k);
    },
  });
  fx.brew.glow =
    0.35 * part(t, 0.05, 0.6) * (1 - part(t, 0.7, 1)) +
    0.9 * bump(part(burst, 0, 0.8));
  fx.camera.y += 2.4 * swing(Math.max(0, burst), 12, 7);
  for (const late of [0, 0.12])
    frame.ripple(BREW.x, BREW.y, burst - late, {
      strength: 1.4,
      life: 0.8,
      speed: 1.4,
    });
  frame.on('rim', (pen) => {
    const k = part(t, 0.04, 0.56);
    const alpha = 1 - ease.both(part(t, 0.9, 1.7));
    pen.globalCompositeOperation = 'lighter';
    pen.lineCap = 'round';
    for (const [width, color, strength] of [
      [14, ORANGE, 0.25],
      [5, YELLOW, 0.6],
      [2, HOT, 1],
    ] as const) {
      pen.strokeStyle = `rgba(${color},${strength * alpha})`;
      pen.lineWidth = width;
      ring(pen, 0, -Math.PI / 2, -Math.PI / 2 + TAU * k);
      pen.stroke();
    }
    if (k > 0 && k < 1) {
      const angle = -Math.PI / 2 + TAU * k;
      glow(
        pen,
        BREW.x + 140 * Math.cos(angle),
        BREW.y + 128 * Math.sin(angle),
        30,
        HOT,
      );
    }
  });
  frame.on('over', (pen) => {
    for (let i = 0; i < 18; i++) {
      const angle = (i * TAU) / 18;
      sparks(pen, {
        count: 4,
        seed: i + 3,
        t: burst,
        life: 0.6,
        x: BREW.x + 140 * Math.cos(angle),
        y: BREW.y + 128 * Math.sin(angle),
        angle,
        fan: 0.7,
        speed: 250,
        gravity: 200,
        width: 2,
      });
    }
    const wide = part(burst, 0, 0.5);
    if (wide <= 0 || wide >= 1) return;
    pen.globalCompositeOperation = 'lighter';
    pen.strokeStyle = `rgba(${YELLOW},${(1 - wide) * 0.8})`;
    pen.lineWidth = 7 * (1 - wide) + 1;
    ring(pen, 170 * ease.out(wide), 0, TAU);
    pen.stroke();
  });
}

const DROP = 1.46;
/** The last word: one letter hangs over its tile until it drops. */
export function lastLetter(t: number, cast: Cast, frame: Frame) {
  const { fx, table } = frame;
  holdLine(frame, cast, t, 0.05, 0.25);
  const tiles = tilesOf(frame, cast);
  const open = tiles.findLastIndex(
    (tile) => !tile.given && !frame.litBefore(tile, cast.slot!),
  );
  const last = open < 0 ? tiles.length - 1 : open;
  const tile = tiles[last];
  const hover = Math.min(
    Math.max(table.paper.y + 70, tile.y - 86),
    tile.y - 34,
  );
  const hush =
    ease.both(part(t, 0.55, 0.8)) *
    (1 - ease.out(part(t, DROP + 0.06, DROP + 0.6)));
  fly(frame, cast, t, {
    leaves: (j) => (j === last ? 0.16 : 0.03 + j * 0.05),
    lasts: (j) => (j === last ? DROP - 0.16 : 0.46),
    trail: false,
    path: (j, from, to) =>
      j === last ? () => [-99, -99] : thrown(j, from, to),
  });
  const from = table.stones[cast.stones[last]];
  const rise = ease.out(part(t, 0.16, 0.72));
  const drop = ease.in(part(t, DROP - 0.13, DROP));
  const since = t - DROP;
  fx.dark = Math.max(fx.dark, 0.55 * hush);
  fx.camera.scale = 1 + 0.03 * hush;
  fx.camera.y += 5.5 * swing(Math.max(0, since), 12, 8);
  if (since < 0)
    frame.on('tiles', (pen) =>
      glow(
        pen,
        tile.x,
        tile.y,
        44,
        ORANGE,
        0.45 * hush * (0.7 + 0.3 * Math.sin(t * 12)),
      ),
    );
  frame.on('over', (pen) => {
    if (t > 0.16 && since < 0) {
      const [riseX, riseY] = curve(
        [from[0], from[1] - 6],
        [from[0] - 70, hover + 60],
        [tile.x, hover],
        rise,
      );
      const y = mix(riseY, tile.y, drop);
      const x = riseX + 1.4 * part(t, 0.9, DROP - 0.13) * Math.sin(t * 75);
      const face = Math.cos(part(t, 0.3, 1.1) * TAU);
      glow(pen, x, y, 60, ORANGE, 0.8);
      glyph(
        pen,
        cast.word[last],
        x,
        y + 3 * Math.sin(t * 5) * (1 - drop),
        mix(54 * table.stone, 64, rise) * (1 - 0.4 * drop),
        {
          sx: Math.abs(face) < 0.12 ? 0.12 : face,
          sy: 1 + 0.5 * bump(drop),
        },
      );
      pen.globalCompositeOperation = 'lighter';
      const beam = pen.createLinearGradient(0, y, 0, tile.y);
      beam.addColorStop(0, `rgba(${YELLOW},${0.3 * hush})`);
      beam.addColorStop(1, `rgba(${YELLOW},0)`);
      pen.fillStyle = beam;
      pen.fillRect(tile.x - 15, y, 30, Math.max(0, tile.y - y));
    }
    sparks(pen, {
      count: 34,
      seed: 3,
      t: since,
      life: 0.6,
      x: tile.x,
      y: tile.y,
      speed: 330,
      gravity: 420,
      width: 2.1,
    });
    puff(
      pen,
      frame.pictures,
      'burst',
      [tile.x, tile.y + 14, 110],
      part(since, 0, 0.55),
      { alpha: 0.9 },
    );
    const wide = part(since, 0, 0.5);
    if (wide <= 0 || wide >= 1) return;
    pen.strokeStyle = `rgba(${YELLOW},${1 - wide})`;
    pen.lineWidth = 8 * (1 - wide) + 1;
    pen.beginPath();
    pen.arc(tile.x, tile.y, 20 + 190 * ease.out(wide), 0, TAU);
    pen.stroke();
  });
  for (const other of table.tiles) {
    const far = Math.hypot(other.x - tile.x, other.y - tile.y);
    const wave = bump(part(since - far / 650, 0, 0.34));
    if (wave <= 0) continue;
    const look = frame.tile(other);
    look.height = (look.height ?? 0) + 13 * wave;
    look.flash = Math.max(look.flash ?? 0, 0.7 * wave);
  }
}
