import type { Painter } from './brew.ts';
import {
  HEADING,
  made,
  scratch,
  screen,
  type Pen,
  type Picture,
} from './canvas.ts';
import {
  beam,
  boneLetter,
  glow,
  keep,
  leg,
  ORANGE,
  puff,
  shadow,
  YELLOW,
} from './effects.ts';
import { drawStone, lay, type Frame, type TileLook } from './frame.ts';
import { clamp, mix, type Point } from './math.ts';
import {
  BUTTON,
  CANDLES,
  ENTER,
  FOOT,
  POT,
  RUNES,
  SHUFFLE,
  WIDTH,
  widthOf,
  type Tile,
} from './table.ts';
import { drawVerse } from './verse.ts';

/** How bright the room is at a point: dark, but for the flames and the brew. */
const lightOf =
  ({ fx }: Frame) =>
  (x: number, y: number) => {
    if (!fx.dark) return 1;
    let light = 1 - fx.dark;
    CANDLES.forEach(([u, v], i) => {
      light +=
        fx.dark *
        fx.candles[i] *
        Math.exp(-((x - u) ** 2 + (y - v) ** 2) / 190 ** 2) *
        0.95;
    });
    light +=
      fx.dark *
      fx.brewLight *
      Math.exp(-((x - POT[0]) ** 2 + (y - POT[1]) ** 2) / 210 ** 2) *
      0.8;
    return clamp(light);
  };

/** The table, and above its picture the same boards once more, mirrored. */
function boards(pen: Pen, picture: Picture | HTMLCanvasElement, top: number) {
  if (top < 0) {
    pen.save();
    pen.scale(1, -1);
    pen.drawImage(picture, 0, 0, WIDTH, FOOT);
    pen.restore();
  }
  pen.drawImage(picture, 0, 0, WIDTH, FOOT);
}
function drawTable(pen: Pen, { fx, pictures, table }: Frame) {
  const lit = pictures.of('table-lit');
  if (!fx.dark && fx.candles.every((flame) => flame >= 1)) {
    boards(pen, lit, table.top);
    return;
  }
  boards(pen, lit, table.top);
  // The dark table lies over it, but for where light still falls.
  const [light, on] = scratch(WIDTH / 2, FOOT / 2);
  on.scale(0.5, 0.5);
  on.fillStyle = `rgba(255,255,255,${1 - fx.dark})`;
  on.fillRect(0, 0, WIDTH, FOOT);
  on.globalCompositeOperation = 'lighter';
  const spot = ([x, y]: Point, radius: number, strength: number) => {
    if (strength <= 0 || radius <= 0) return;
    const round = on.createRadialGradient(x, y, 0, x, y, radius);
    for (let i = 0; i <= 8; i++)
      round.addColorStop(
        i / 8,
        `rgba(255,255,255,${i < 8 ? clamp(strength) * (1 - i / 8) ** 1.7 : 0})`,
      );
    on.fillStyle = round;
    on.fillRect(0, 0, WIDTH, FOOT);
  };
  CANDLES.forEach((candle, i) =>
    spot(
      candle,
      330 * Math.sqrt(clamp(fx.candles[i], 0, 1.4)),
      fx.dark * fx.candles[i],
    ),
  );
  spot(POT, 300, fx.dark * fx.brewLight * 0.75);
  on.globalCompositeOperation = 'destination-out';
  CANDLES.forEach(([x, y], i) => {
    const out = 1 - fx.candles[i];
    if (out <= 0) return;
    const round = on.createRadialGradient(x, y + 12, 0, x, y + 12, 74);
    round.addColorStop(0, `rgba(0,0,0,${out})`);
    round.addColorStop(0.55, `rgba(0,0,0,${out * 0.8})`);
    round.addColorStop(1, 'rgba(0,0,0,0)');
    on.fillStyle = round;
    on.fillRect(x - 80, y - 70, 160, 170);
  });
  // Half as sharp as the screen, which the dark hides, and quick to draw.
  const [shown, over] = scratch(WIDTH, FOOT);
  over.drawImage(pictures.of('table-dark'), 0, 0, WIDTH, FOOT);
  over.globalCompositeOperation = 'destination-out';
  over.drawImage(light, 0, 0, WIDTH, FOOT);
  boards(pen, shown, table.top);
}

// ── Tiles ───────────────────────────────────────────────────────────────────
const tileShadow = () =>
  keep('tile shadow', () =>
    made(64, 64, (pen) => {
      pen.shadowColor = '#000';
      pen.shadowBlur = 12;
      pen.shadowOffsetX = 200;
      pen.fillStyle = '#000';
      pen.fillRect(-187, 13, 38, 38);
    }),
  );
const tileGlow = () =>
  keep('tile glow', () =>
    made(80, 80, (pen) => {
      pen.shadowColor = '#ff7a1a';
      pen.shadowBlur = 26;
      pen.shadowOffsetX = 300;
      pen.fillStyle = '#000';
      pen.fillRect(-278, 22, 36, 36);
      pen.fillRect(-278, 22, 36, 36);
    }),
  );
/** A tile still white hot from the pot. */
export function hotTile(pen: Pen, frame: Frame, tile: Tile, heat: number) {
  if (heat <= 0) return;
  const { unit } = frame.table;
  pen.save();
  pen.globalCompositeOperation = 'lighter';
  pen.translate(tile.x, tile.y);
  pen.scale(unit, unit);
  pen.globalAlpha = clamp(heat);
  pen.drawImage(frame.pictures.hot, -21.5, -21.5, 43, 43);
  pen.globalAlpha = clamp(heat * 0.6);
  pen.drawImage(tileGlow(), -40, -40, 80, 80);
  pen.restore();
}
const TILE: [number, number, number, number] = [-21.5, -21.5, 43, 43];
function drawTile(pen: Pen, frame: Frame, tile: Tile, light: number) {
  const { fx, pictures, show, table } = frame;
  const look: TileLook = fx.tiles.get(tile.key)!;
  const letter = frame.letterOf(tile);
  const isLit = tile.words.some(({ slot }) => frame.found(slot));
  const bone =
    !isLit && tile.words.some(({ slot }) => show.gave.has(slot))
      ? (look.bone ?? 1)
      : 0;
  const lit = letter ? (look.lit ?? (isLit ? 1 : 0)) : 0;
  const height = look.height ?? 0;
  const size = table.unit * (look.scale ?? 1) * (1 + 0.012 * height);
  const x = tile.x + (look.x ?? 0);
  const y = tile.y + (look.y ?? 0);
  pen.save();
  const alpha = pen.globalAlpha;
  pen.globalAlpha = alpha * (1 - 0.35 * clamp(height / 30)) * 0.8;
  pen.drawImage(
    tileShadow(),
    x - 32 * size + height * 0.25,
    y - 29 * size + height * 0.5,
    64 * size,
    64 * size,
  );
  const around = (look.glow ?? lit) * (look.brighter ?? 1);
  if (around > 0) {
    pen.globalAlpha = alpha * clamp(around) * 0.75;
    pen.drawImage(
      tileGlow(),
      x - 40 * size,
      y - 40 * size - height,
      80 * size,
      80 * size,
    );
  }
  pen.globalAlpha = alpha;
  pen.translate(x, y - height);
  pen.rotate(look.turn ?? 0);
  pen.scale(size, size * (look.squash ?? 1));
  const low = pictures.of(tile.given ? `given-${tile.given}` : 'tile-blank');
  const high = letter && pictures.of(`tile-${letter}`);
  if (look.mask && high) {
    lay(pen, low, TILE, light);
    look.mask(pen, high);
  } else {
    if (lit < 1) lay(pen, low, TILE, light);
    if (lit > 0 && high) {
      pen.globalAlpha = alpha * lit;
      lay(pen, high, TILE, light);
      pen.globalAlpha = alpha;
    }
  }
  if (bone > 0 && letter) {
    pen.globalAlpha = alpha * bone * 0.92;
    pen.drawImage(boneLetter(letter), -29.2, -30.2, 58.4, 58.4);
  }
  if (look.flash && look.flash > 0) {
    pen.globalCompositeOperation = 'lighter';
    if (high) {
      pen.globalAlpha = alpha * clamp(look.flash);
      pen.drawImage(high, ...TILE);
    }
    pen.globalAlpha = alpha;
    glow(pen, 0, 0, 34, YELLOW, 0.8 * look.flash);
  }
  pen.restore();
}
function drawTiles(pen: Pen, frame: Frame, over: boolean) {
  if (frame.show.empty) return;
  const light = lightOf(frame);
  for (const tile of frame.table.tiles) {
    const look = frame.tile(tile);
    if (!look.hide && !!look.over === over)
      drawTile(pen, frame, tile, light(tile.x, tile.y));
  }
}

function drawPaper(pen: Pen, frame: Frame) {
  const { fx, pictures, show, table } = frame;
  const { hide, y = 0, turn = 0, scale = 1, squash = 1, alpha } = fx.paper;
  if (hide || show.empty) return;
  const { y: middle, stretch } = table.paper;
  pen.save();
  pen.globalAlpha *= alpha ?? 1;
  pen.translate(195, middle + y);
  pen.rotate(turn);
  pen.scale(scale, scale * squash);
  pen.translate(-195, -middle);
  const light = lightOf(frame)(195, middle);
  lay(
    pen,
    pictures.of('parchment'),
    [0, middle - 83 * stretch, WIDTH, 176 * stretch],
    light,
  );
  pen.globalAlpha *= mix(0.35, 1, light);
  drawVerse(pen, frame);
  pen.restore();
}

/** A rune on the rim lights up from the picture of all twelve. */
function drawRunes(pen: Pen, { fx, pictures }: Frame) {
  const picture = pictures.of('runes');
  const scale = picture.width / 350;
  fx.runes.forEach((strength, i) => {
    if (strength <= 0) return;
    const [x, y] = RUNES[i];
    pen.save();
    pen.globalCompositeOperation = 'lighter';
    pen.globalAlpha = clamp(strength);
    pen.drawImage(
      picture,
      (x - 24 - 20) * scale,
      (y - 24 - 500) * scale,
      48 * scale,
      48 * scale,
      x - 24,
      y - 24,
      48,
      48,
    );
    glow(pen, x, y, 30 * Math.min(1.5, strength), ORANGE, 0.5 * strength);
    pen.restore();
  });
}

/** The line through the chosen stones, and on to the finger. */
function drawLine(pen: Pen, { fx, show, table }: Frame) {
  const points = show.chosen.map((i): Point => {
    const { x = 0, y = 0 } = fx.stones[i];
    return [table.stones[i][0] + x, table.stones[i][1] + y];
  });
  for (let i = 1; i < points.length; i++)
    beam(pen, leg(points[i - 1], points[i], fx.bends.get(i)));
}

const NOW = { font: `400 29px '${HEADING}'`, gap: 3.5 };
/** The places of the letters chosen so far, middle by middle. */
export function nowSpots(text: string): [letter: string, x: number][] {
  const letters = text.split('');
  const widths = letters.map((letter) => widthOf(letter, NOW.font) + NOW.gap);
  let x = 195 - widths.reduce((a, b) => a + b, 0) / 2;
  return letters.map((letter, i) => {
    const middle = x + widths[i] / 2 - 1.7;
    x += widths[i];
    return [letter, middle];
  });
}
const nowLetter = (letter: string) =>
  keep(`now ${letter}`, () =>
    made(
      72,
      72,
      (pen) => {
        pen.font = NOW.font;
        pen.textAlign = 'center';
        pen.shadowColor = '#ff7a1a';
        pen.shadowBlur = 33;
        pen.fillStyle = '#ffd9a3';
        pen.fillText(letter, 36, 46);
      },
      3,
    ),
  );
function drawNow(pen: Pen, { fx, show, table }: Frame) {
  // What a player spells now goes before a word that is still fading.
  const own = show.chosen.map((i) => show.letters[i].toUpperCase()).join('');
  const look = own ? {} : fx.now;
  const text = own || (show.solved ? 'Solved' : (look.text ?? ''));
  if (!text || look.hide) return;
  nowSpots(text).forEach(([letter, middle], i) => {
    const { x = 0, y = 0, turn = 0, alpha = 1 } = look.letter?.(i) ?? {};
    pen.save();
    pen.globalAlpha = clamp((look.alpha ?? 1) * alpha);
    pen.translate(middle + x, table.now + y);
    pen.rotate(turn);
    pen.drawImage(nowLetter(letter), -36, -36, 72, 72);
    pen.restore();
  });
}

const ICONS = {
  shuffle:
    'M3 7h3c5 0 6 10 12 10h3M18 14l3 3-3 3M3 17h3c2 0 3-1.5 4-3M14 9c1-1.3 2-2 4-2h3M18 4l3 3-3 3',
  enter: 'M9 10l-5 5 5 5M20 4v7a4 4 0 0 1-4 4H4',
};
function drawButtons(pen: Pen, frame: Frame) {
  const { fx, pictures, show } = frame;
  if (show.solved || show.empty) return;
  const light = lightOf(frame);
  const dim = 0.35 + 0.65 * (1 - fx.dark);
  const over = show.dead;
  for (const [icon, [x, y], ready, pressed] of [
    ['shuffle', SHUFFLE, !over && !show.chosen.length, fx.pressed],
    ['enter', ENTER, !over && show.chosen.length > 0, 0],
  ] as const) {
    pen.save();
    pen.globalAlpha = dim * (ready ? 1 : 0.5);
    pen.drawImage(shadow(), x - 34, y - 28, 70, 70);
    pen.translate(x, y);
    pen.rotate(pressed * 0.25);
    pen.scale(1 - 0.08 * pressed, 1 - 0.08 * pressed);
    lay(
      pen,
      pictures.of('stone-blank'),
      [-BUTTON / 2, -BUTTON / 2, BUTTON, BUTTON],
      light(x, y),
    );
    pen.translate(-13, -13);
    pen.scale(26 / 24, 26 / 24);
    pen.strokeStyle = '#1a0f0a';
    pen.lineWidth = 2.4;
    pen.lineCap = pen.lineJoin = 'round';
    pen.stroke(new Path2D(ICONS[icon]));
    pen.restore();
  }
}

/** Between moments the flames flicker and a little steam rises. */
function drawAir(pen: Pen, { fx, pictures }: Frame, time: number) {
  CANDLES.forEach(([x, y], i) => {
    const flicker =
      0.5 +
      0.28 * Math.sin(time * 7.3 + i * 2.1) +
      0.22 * Math.sin(time * 12.7 + i * 4.3);
    glow(pen, x, y - 1, 15, YELLOW, 0.4 * flicker * clamp(fx.candles[i]));
    glow(pen, x, y, 46, ORANGE, 0.12 * flicker * clamp(fx.candles[i]));
  });
  const alpha = 0.24 * clamp(1 - fx.brew.cold) * (1 - fx.brew.dark);
  for (const [x, late] of [
    [165, 0],
    [228, 0.5],
  ])
    puff(pen, pictures, 'steam', [x, 650, 120], (time / 5.2 + late) % 1, {
      alpha,
      flip: late > 0,
    });
}

/** Draws the whole scene for one moment. `time` runs on by itself for what
 * moves between moments; without it nothing does. */
export function drawScene(
  pen: Pen,
  frame: Frame,
  paintBrew: Painter,
  time: number | null,
) {
  const { fx, show, table } = frame;
  pen.save();
  if (fx.camera.y || fx.camera.scale !== 1) {
    pen.translate(195, 422 + fx.camera.y);
    pen.scale(fx.camera.scale, fx.camera.scale);
    pen.translate(-195, -422);
  }
  fx.dark = clamp(fx.dark);
  drawTable(pen, frame);
  drawTiles(pen, frame, false);
  frame.run('tiles', pen);
  drawPaper(pen, frame);
  frame.run('paper', pen);
  if (time !== null) fx.brew.turn += time * 0.06;
  paintBrew(pen, fx.brew);
  frame.run('brew', pen);
  drawRunes(pen, frame);
  frame.run('rim', pen);
  drawLine(pen, frame);
  frame.run('line', pen);
  if (!show.empty) {
    const light = lightOf(frame);
    const order = table.stones
      .map((_, i) => i)
      .toSorted(
        (a, b) => (fx.stones[a].front ?? 0) - (fx.stones[b].front ?? 0),
      );
    for (const index of order)
      drawStone(pen, frame, index, light, scratch, screen.ratio);
  }
  if (time !== null) drawAir(pen, frame, time);
  drawTiles(pen, frame, true);
  frame.run('over', pen);
  drawNow(pen, frame);
  drawButtons(pen, frame);
  pen.restore();
}
