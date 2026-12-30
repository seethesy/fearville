import {
  beam,
  drops,
  embers,
  dust,
  glow,
  glyph,
  ORANGE,
  puff,
  RED,
  YELLOW,
} from '../effects.ts';
import { RESTING, type Cast, type Frame } from '../frame.ts';
import {
  bump,
  chance,
  ease,
  mix,
  part,
  swing,
  TAU,
  type Point,
} from '../math.ts';
import { POT } from '../table.ts';
import { flashAt, letGo, tilesOf } from './shared.ts';
import { nowSpots } from '../draw.ts';

// Words that do not go into the crossword: wrong ones, repeated ones and
// extra ones.

/** A bubble swells under a wrong word and bursts. */
export function brewObjects(t: number, cast: Cast, frame: Frame) {
  const { fx, table } = frame;
  const swell = part(t, 0, 0.44);
  const since = t - 0.44;
  const radius = 47 * ease.sine(swell);
  const [x, y] = [POT[0], 680];
  const light =
    since < 0
      ? 1 - 0.25 * Math.sin(swell * 20) * swell
      : 1 - part(since, 0, 0.1);
  fx.now = {
    text: cast.word.toUpperCase(),
    alpha: 1 - part(since, 0, 0.25),
    letter: (i) =>
      since > 0
        ? {
            y: -14 * bump(part(since, 0, 0.3)),
            turn: (chance(i) - 0.5) * part(since, 0, 0.3),
          }
        : {},
  };
  for (const i of cast.stones) {
    const look = frame.stone(i, cast.no);
    look.lit = look.halo = light;
    look.lift = RESTING * light;
  }
  const moved: Point[] = table.stones.map(([sx, sy], i) => {
    const look = fx.stones[i];
    const out =
      since < 0
        ? 3 * swell
        : 3 * (1 - part(since, 0, 0.05)) + 15 * swing(since, 2.3, 5);
    look.x = (look.x ?? 0) + Math.cos(table.angles[i]) * out;
    look.y = (look.y ?? 0) + Math.sin(table.angles[i]) * out * 0.9;
    if (since > 0)
      look.turn =
        0.12 * swing(Math.max(0, since - 0.03), 2.6, 5) * (i % 2 ? 1 : -1);
    return [sx + look.x, sy + look.y];
  });
  const line = 1 - part(since, 0, 0.08);
  if (line > 0)
    frame.on('line', (pen) =>
      beam(
        pen,
        cast.stones.map((i) => moved[i]),
        { alpha: line },
      ),
    );
  if (since < 0) fx.brew.pull = -0.18 * swell;
  frame.on('brew', (pen) => {
    if (since < 0) {
      const wobble = 1 + 0.05 * Math.sin(t * 34);
      glow(pen, x, y, radius * 1.8, ORANGE, 0.45);
      const skin = pen.createRadialGradient(
        x - radius * 0.35,
        y - radius * 0.45,
        radius * 0.05,
        x,
        y,
        radius * wobble,
      );
      skin.addColorStop(0, 'rgba(255,226,160,.9)');
      skin.addColorStop(0.18, 'rgba(255,140,40,.35)');
      skin.addColorStop(0.7, 'rgba(120,30,4,.45)');
      skin.addColorStop(0.93, 'rgba(255,150,54,.95)');
      skin.addColorStop(1, 'rgba(255,190,100,0)');
      pen.fillStyle = skin;
      pen.beginPath();
      pen.ellipse(
        x,
        y - radius * 0.12,
        radius * wobble,
        (radius * 1.04) / wobble,
        0,
        0,
        TAU,
      );
      pen.fill();
      return;
    }
    const open = part(since, 0, 0.12);
    if (open >= 1) return;
    pen.strokeStyle = `rgba(${YELLOW},${1 - open})`;
    pen.lineWidth = 2.5;
    for (let j = 0; j < 9; j++) {
      const angle = (j * TAU) / 9;
      pen.beginPath();
      pen.arc(
        x + Math.cos(angle) * 14 * open,
        y + Math.sin(angle) * 14 * open,
        40 + 10 * open,
        angle,
        angle + 0.45,
      );
      pen.stroke();
    }
  });
  for (const [late, strength] of [
    [0, 1.3],
    [0.1, 0.8],
    [0.2, 0.5],
  ])
    frame.ripple(x, y, since - late, { strength, life: 0.7, speed: 1.35 });
  frame.on('over', (pen) => {
    drops(pen, {
      count: 14,
      seed: 4,
      t: since,
      x,
      y,
      speed: 230,
      radius: 3.6,
      apart: 120,
    });
    puff(pen, frame.pictures, 'steam', [x, y + 10, 120], part(since, 0, 0.7), {
      alpha: 0.8,
    });
  });
}

/** A glint passes over a word that is there already. */
export function glint(t: number, cast: Cast, frame: Frame) {
  letGo(frame, cast, t, { fade: 0.25 });
  const { unit } = frame.table;
  tilesOf(frame, cast).forEach((tile, j) => {
    const k = part(t, 0.12 + j * 0.075, 0.44 + j * 0.075);
    frame.tile(tile).flash = 0.55 * bump(k);
    if (k <= 0 || k >= 1) return;
    frame.on('tiles', (pen) => {
      pen.translate(tile.x, tile.y);
      pen.scale(unit, unit);
      pen.beginPath();
      pen.roundRect(-19, -19, 38, 36, 4);
      pen.clip();
      pen.globalCompositeOperation = 'lighter';
      pen.translate(mix(-46, 46, ease.both(k)), 0);
      pen.rotate(0.5);
      const light = pen.createLinearGradient(-15, 0, 15, 0);
      light.addColorStop(0, 'rgba(255,190,90,0)');
      light.addColorStop(0.42, 'rgba(255,226,160,.55)');
      light.addColorStop(0.55, 'rgba(255,250,232,1)');
      light.addColorStop(1, 'rgba(255,190,90,0)');
      pen.fillStyle = light;
      pen.fillRect(-15, -50, 30, 100);
    });
  });
}

/** Its tiles hop, one after another. */
export function hop(t: number, cast: Cast, frame: Frame) {
  letGo(frame, cast, t, { fade: 0.25 });
  tilesOf(frame, cast).forEach((tile, j) => {
    const look = frame.tile(tile);
    const since = t - 0.08 - j * 0.08;
    const up = part(since, 0, 0.32);
    look.height = 22 * bump(up) + 5 * bump(part(since, 0.32, 0.48));
    look.squash =
      1 + 0.1 * bump(part(since, 0, 0.16)) - 0.13 * bump(part(since, 0.3, 0.4));
    look.over = look.height > 0;
    look.turn = 0.09 * Math.sin(TAU * up) * (j % 2 ? 1 : -1);
    frame.on('over', (pen) => dust(pen, tile.x, tile.y + 3, since - 0.32, j));
  });
}

/** Its tiles flare up like coals that are stirred. */
export function stirCoals(t: number, cast: Cast, frame: Frame) {
  letGo(frame, cast, t, { fade: 0.3 });
  tilesOf(frame, cast).forEach((tile, j) => {
    const look = frame.tile(tile);
    const since = t - 0.05 - j * 0.06;
    const flare = bump(part(since, 0, 0.75));
    look.brighter = 1 + 1.4 * flare;
    look.flash = 0.75 * flare * (0.8 + 0.2 * Math.sin(t * 26 + j * 2));
    frame.on('tiles', (pen) => glow(pen, tile.x, tile.y, 46, RED, 0.7 * flare));
    frame.on('over', (pen) => {
      embers(pen, {
        count: 12,
        seed: j * 9 + 1,
        t: since,
        life: 0.8,
        x: tile.x,
        y: tile.y - 2,
        wide: 32,
        high: 22,
        rise: 62,
        spread: 0.45,
        width: 1.7,
      });
      if (flare > 0.02)
        puff(
          pen,
          frame.pictures,
          'fire',
          [tile.x + (chance(j) - 0.5) * 10, tile.y + 13, 34],
          t * 1.1 + j * 0.37,
          { alpha: 0.75 * flare, flip: j % 2 === 0 },
        );
    });
  });
}

/** The letters of an extra word melt and drip into the brew. */
export function drip(t: number, cast: Cast, frame: Frame) {
  letGo(frame, cast, t, { hold: 0.04, fade: 0.25 });
  const { fx, table } = frame;
  const text = cast.word.toUpperCase();
  const count = text.length;
  const starts = (j: number) => 0.12 + j * 0.09;
  const place = (j: number): Point => [
    195 + (j - (count - 1) / 2) * Math.min(34, 200 / count),
    662 + (j % 2) * 18,
  ];
  fx.now = {
    text,
    letter: (j) => ({
      alpha: t > starts(j) ? 0 : 1,
      y: 3 * part(t, 0, starts(j)),
    }),
  };
  const spots = nowSpots(text);
  frame.on('over', (pen) => {
    for (let j = 0; j < count; j++) {
      const k = part(t, starts(j), starts(j) + 0.42);
      if (k <= 0) continue;
      const [toX, toY] = place(j);
      if (k < 1) {
        const melted = ease.both(part(k, 0, 0.5));
        const x = mix(spots[j][1], toX, k);
        const y = mix(table.now, toY, ease.soft(k));
        glyph(pen, cast.word[j], x, y, 29, {
          alpha: 1 - melted,
          sy: 1 + 0.5 * melted,
          sx: 1 - 0.4 * melted,
        });
        if (melted > 0) {
          pen.globalAlpha = melted;
          glow(pen, x, y, 24, ORANGE, 0.8);
          const drop = pen.createRadialGradient(x - 1.5, y + 1, 0.5, x, y, 8);
          drop.addColorStop(0, '#fff4d6');
          drop.addColorStop(0.5, '#ffb24c');
          drop.addColorStop(1, '#f0600e');
          pen.fillStyle = drop;
          const tip = y - 11 - 13 * k * k;
          pen.beginPath();
          pen.moveTo(x, tip);
          pen.bezierCurveTo(x + 3, y - 5, x + 6.6, y - 1, x + 6.6, y + 3);
          pen.arc(x, y + 3, 6.6, 0, Math.PI);
          pen.bezierCurveTo(x - 6.6, y - 1, x - 3, y - 5, x, tip);
          pen.fill();
          pen.globalAlpha = 1;
        }
      }
      const since = t - starts(j) - 0.42;
      drops(pen, {
        count: 7,
        seed: j * 3 + 1,
        t: since,
        x: toX,
        y: toY,
        speed: 135,
        radius: 2.6,
        apart: 26,
        gravity: 620,
      });
      flashAt(pen, toX, toY, part(since, 0, 0.16), 30);
    }
  });
  for (let j = 0; j < count; j++)
    frame.ripple(...place(j), t - starts(j) - 0.42, {
      strength: 1.2,
      life: 0.75,
    });
  fx.brew.glow = 0.55 * bump(part(t, 0.55, 1.45));
}
