import { made, ORDER, reveal, type Field, type Pen } from '../canvas.ts';
import {
  embers,
  glow,
  glyph,
  HOT,
  keep,
  ORANGE,
  puff,
  sparks,
  tail,
} from '../effects.ts';
import type { Frame, Placed, WordLook } from '../frame.ts';
import {
  bump,
  chance,
  clamp,
  clouds,
  curve,
  ease,
  mix,
  part,
  TAU,
  type Point,
} from '../math.ts';
import { signs, verseFont, type Table } from '../table.ts';
import {
  blank,
  ink,
  letterSpots,
  placeOf,
  placeRow,
  RED_INK,
  INK,
  shine,
  WORD_BOX,
  writeWord,
} from '../verse.ts';

// The blank of a word that was found fills in the verse.
export type Fill = { slot: number };

/** The blank opens to the width of its word in `within` seconds. */
function opening(frame: Frame, slot: number, t: number, within: number) {
  const look: WordLook = { wide: ease.both(part(t, 0, within)) };
  frame.fx.words.set(slot, look);
  return look;
}

function quill(pen: Pen, x: number, y: number, turn: number) {
  pen.save();
  pen.translate(x, y);
  pen.rotate(turn);
  pen.fillStyle = '#0006';
  pen.beginPath();
  pen.ellipse(20, -14, 30, 4, -0.7, 0, TAU);
  pen.fill();
  const vane = pen.createLinearGradient(0, -20, 26, -84);
  vane.addColorStop(0, '#e9dcc4');
  vane.addColorStop(0.55, '#b48a5c');
  vane.addColorStop(1, '#3b2014');
  pen.fillStyle = vane;
  pen.beginPath();
  pen.moveTo(6, -20);
  pen.bezierCurveTo(-4, -44, 6, -72, 34, -92);
  pen.bezierCurveTo(38, -70, 32, -42, 10, -19);
  pen.fill();
  pen.strokeStyle = '#2b140a88';
  pen.lineWidth = 0.7;
  for (let i = 0; i < 13; i++) {
    const k = i / 13;
    const barb: Point = [mix(8, 30, k * k * 0.5 + k * 0.5), mix(-24, -86, k)];
    pen.beginPath();
    pen.moveTo(...barb);
    pen.lineTo(barb[0] - 7 * (1 - 0.3 * k), barb[1] - 8);
    pen.moveTo(...barb);
    pen.lineTo(barb[0] + 5, barb[1] - 9);
    pen.stroke();
  }
  pen.strokeStyle = '#f4ead6';
  pen.lineWidth = 1.8;
  pen.beginPath();
  pen.moveTo(0, 0);
  pen.quadraticCurveTo(8, -34, 32, -88);
  pen.stroke();
  pen.fillStyle = '#1a0a05';
  pen.beginPath();
  pen.moveTo(0, 0);
  pen.lineTo(1.2, -9);
  pen.lineTo(4, -9);
  pen.fill();
  pen.restore();
}
/** A quill writes the word, and its ink dries red. */
export function writeByQuill(t: number, { slot }: Fill, frame: Frame) {
  const look = opening(frame, slot, t, 0.3);
  const k = part(t, 0.3, 1.15);
  const { width, height } = WORD_BOX;
  look.draw = (pen, piece) => {
    blank(pen, piece, 1 - part(t, 0.9, 1.2));
    if (k <= 0) return;
    const order = ORDER.across(width, height, 0.02);
    const come = (6 + piece.width * k) / width;
    writeWord(pen, frame.table, piece, '#1a0803', order, come, { soft: 0.012 });
    const dry = part(t, 0.62, 1.5);
    if (dry > 0)
      writeWord(
        pen,
        frame.table,
        piece,
        RED_INK,
        order,
        (6 + piece.width * (dry * 1.6 - 0.2)) / width,
        { soft: 0.16 },
      );
  };
  const at = placeOf(frame, slot);
  if (!at || t >= 1.55) return;
  const strokes = k * at.text.length;
  const x = at.x + at.width * k;
  const y = at.y - 5 - 5.5 * Math.sin(strokes * TAU * 1.5) * (k < 1 ? 1 : 0);
  const come = ease.out(part(t, 0.04, 0.3));
  const go = ease.soft(part(t, 1.16, 1.5));
  frame.on('paper', (pen) => {
    pen.globalAlpha = come * (1 - go);
    quill(
      pen,
      x + 120 * (1 - come) + 90 * go,
      y - 60 * (1 - come) - 70 * go,
      (k > 0 && k < 1 ? 0.1 * Math.sin(strokes * 5) : 0) + 0.15 * (1 - come),
    );
  });
}

/** A glowing front burns the word into the parchment. */
export function burnIn(t: number, { slot }: Fill, frame: Frame) {
  const look = opening(frame, slot, t, 0.25);
  const k = part(t, 0.2, 1);
  const { width, height } = WORD_BOX;
  look.draw = (pen, piece) => {
    blank(pen, piece, 1 - part(t, 0.4, 0.9));
    if (k <= 0) return;
    const order = ORDER.across(width, height, 0.12);
    const end = (piece.width + 16) / width;
    const come = k * end;
    const red = part(t, 0.6, 1.4);
    if (k < 1 || red < 1)
      glow(
        pen,
        piece.x + piece.width * k,
        piece.y - 6,
        26,
        ORANGE,
        0.55 * (1 - part(t, 0.95, 1.15)),
        'source-over',
      );
    const write = (
      color: string,
      to: number,
      edge: Parameters<typeof writeWord>[6],
    ) => writeWord(pen, frame.table, piece, color, order, to, edge);
    write('#160703', come, { soft: 0.02, edge: k < 1 ? 0.085 : 0 });
    write(RED_INK, red * (end + 0.1) - 0.05, { soft: 0.2 });
    if (k < 1)
      write('#ff7a1a', come - 0.03, {
        soft: 0.03,
        edge: 0.14,
        color: '#ff6a10',
      });
  };
  const at = placeOf(frame, slot);
  if (!at) return;
  const x = at.x + at.width * k;
  frame.on('paper', (pen) => {
    if (k > 0 && k < 1) {
      glow(pen, x, at.y - 6, 15, HOT, 0.8);
      const n = Math.floor(t * 9);
      for (let j = 0; j < 4; j++)
        sparks(pen, {
          count: 3,
          seed: n - j,
          t: (t * 9 - n + j) / 9,
          life: 0.4,
          x,
          y: at.y - 6,
          speed: 70,
          gravity: 60,
          width: 1.1,
        });
    }
    for (let j = 0; j < 4; j++)
      puff(
        pen,
        frame.pictures,
        'smoke',
        [at.x + (at.width * (j + 0.6)) / 4, at.y - 2, 40],
        part(t, 0.3 + j * 0.18, 1.1 + j * 0.13),
        { alpha: 0.8, flip: j % 2 === 0 },
      );
  });
}

/** Ink spreads from the shape of the word: near its strokes first. */
const soaks = new Map<string, { flat: HTMLCanvasElement; order: Field }>();
function soak(table: Table, text: string) {
  const key = `${table.type} ${text}`;
  let known = soaks.get(key);
  if (!known) {
    const { width, height } = WORD_BOX;
    const blurred = made(
      width,
      height,
      (pen) => {
        pen.font = verseFont(table.type);
        pen.shadowColor = '#000';
        pen.shadowBlur = 7;
        for (let i = 0; i < 3; i++) pen.fillText(text, 6, 24);
      },
      1,
    );
    const { data } = blurred
      .getContext('2d')!
      .getImageData(0, 0, width, height);
    const grain = clouds();
    known = {
      flat: keep('red', () =>
        made(
          width,
          height,
          (pen) => {
            pen.fillStyle = RED_INK;
            pen.fillRect(0, 0, width, height);
          },
          1,
        ),
      ) as HTMLCanvasElement,
      order: {
        width,
        height,
        at: Float32Array.from({ length: width * height }, (_, i) =>
          clamp(
            1 -
              (data[i * 4 + 3] / 255) * 0.95 +
              0.22 * (grain[(i * 3) % grain.length] - 0.5),
          ),
        ),
      },
    };
    soaks.set(key, known);
  }
  return known;
}
/** The word seeps up through the parchment and draws together. */
export function seepUp(t: number, { slot }: Fill, frame: Frame) {
  const look = opening(frame, slot, t, 0.3);
  const k = ease.sine(part(t, 0.12, 0.72));
  const clear = ease.both(part(t, 0.62, 1.2));
  look.draw = (pen, piece) => {
    blank(pen, piece, 1 - part(t, 0.3, 0.7));
    const { flat, order } = soak(frame.table, piece.text);
    if (clear < 1) {
      pen.save();
      pen.globalAlpha *= 0.92 * (1 - ease.soft(clear));
      reveal(
        pen,
        flat,
        [piece.x - 6, piece.y - 24, WORD_BOX.width, WORD_BOX.height],
        order,
        0.4 * k * (1 - 0.5 * clear),
        { soft: 0.2 },
      );
      pen.restore();
    }
    ink(pen, frame.table, piece.text, piece.x, piece.y, RED_INK, clear);
  };
}

/** The letters come over from their tiles, one by one. */
export function carry(t: number, { slot }: Fill, frame: Frame) {
  const look = opening(frame, slot, t, 0.35);
  const { table, show } = frame;
  const at = placeOf(frame, slot);
  if (!at) return;
  const word = show.words[slot]!;
  look.draw = (pen, piece) => {
    blank(pen, piece, 1 - part(t, 0.9, 1.3));
    signs(table, at.text, at.x).forEach(([sign, x], j) => {
      const since = t - 0.86 - j * 0.09;
      if (since <= 0) return;
      const place = x + (piece.x - at.x);
      ink(pen, table, sign, place, piece.y, RED_INK, part(since, 0, 0.1));
      shine(pen, table, sign, place, piece.y, 1 - part(since, 0.02, 0.5));
    });
  };
  letterSpots(table, at).forEach((to, j) => {
    const from = table.slots[slot][j];
    const high: Point = [
      mix(from.x, to[0], 0.3) + (j % 2 ? 40 : -40),
      mix(from.y, to[1], 0.5) - 24,
    ];
    const way = (k: number) => curve([from.x, from.y], high, to, k);
    const since = t - 0.1 - j * 0.09;
    const k = part(since, 0, 0.76);
    const tile = frame.tile(from);
    tile.flash = Math.max(tile.flash ?? 0, 0.9 * bump(part(since, -0.1, 0.25)));
    frame.on('over', (pen) => {
      if (k > 0 && k < 1) {
        const along = ease.both(k);
        const [x, y] = way(along);
        tail(pen, way, along, {
          radius: 8,
          length: 0.2,
          count: 14,
          alpha: 0.7,
        });
        glyph(pen, word[j], x, y, mix(34 * table.unit, 17, along), {
          hot: 1 - 0.3 * along,
          alpha: 0.95,
        });
      }
      sparks(pen, {
        count: 5,
        seed: j,
        t: since - 0.76,
        life: 0.26,
        x: to[0],
        y: to[1],
        speed: 62,
        gravity: 90,
        width: 1,
      });
    });
  });
}

const colorOf = (piece: Placed) => (piece.slot === undefined ? INK : RED_INK);
/** A warm light runs along a line that is whole. */
export function warmSweep(t: number, { row }: { row: number }, frame: Frame) {
  const { table } = frame;
  frame.row(row).each = (pen, piece, pieces) => {
    const from = pieces[0].x;
    const last = pieces.at(-1)!;
    const width = last.x + last.width - from;
    for (const [sign, x] of signs(table, piece.text, piece.x)) {
      const late = ((x - from) / width) * 0.5;
      const alpha =
        ease.out(part(t, late, 0.2 + late)) *
        (1 - ease.both(part(t, 0.18 + late, 0.6 + late)));
      ink(pen, table, sign, x, piece.y, colorOf(piece));
      shine(pen, table, sign, x, piece.y, alpha, 'warm');
    }
  };
  const y = table.verse[row].y - 6;
  const k = part(t, 0, 0.7);
  frame.on('paper', (pen) => {
    const x = mix(40, 350, k);
    const alpha = bump(part(t, -0.05, 0.8));
    glow(pen, x, y, 46, '255,190,90', 0.75 * alpha, 'source-over');
    glow(pen, x, y, 20, HOT, 0.7 * alpha);
    embers(pen, {
      count: 12,
      seed: row + 2,
      t,
      life: 0.6,
      x: 195,
      y,
      wide: 260,
      rise: 30,
      spread: 0.6,
      width: 1.2,
    });
  });
}

/** The verse leaves the parchment sign by sign and pours into the pot. */
export function pourVerse(t: number, frame: Frame) {
  const { table } = frame;
  const rows = table.verse.length;
  let arrived = 0;
  table.verse.forEach(({ y }, n) => {
    const start = 0.05 + (n * 1.08) / Math.max(1, rows - 1);
    frame.row(n).each = (pen, piece) => {
      const gone = part(t, start, start + 0.4) * (1 - part(t, 2.9, 3.6));
      ink(
        pen,
        table,
        piece.text,
        piece.x,
        piece.y,
        colorOf(piece),
        1 - 0.72 * gone,
      );
    };
    const all = placeRow(frame, n, () => 1)
      .flatMap((piece) => signs(table, piece.text, piece.x))
      .filter(([sign]) => sign.trim());
    all.forEach(([sign, x], j) => {
      const leaves = start + j * 0.011 + 0.1 * chance(j + n * 9);
      const k = part(t, leaves, leaves + 1.02);
      if (k >= 1) arrived += 1 / all.length / rows;
      if (k <= 0 || k >= 1) return;
      const along = ease.soft(k) * 0.55 + k * 0.45;
      const into = 195 + 26 * Math.cos((j / all.length - 0.5) * 3.2 + n);
      const way = (v: number): Point => {
        const [px, py] = curve(
          [x, y],
          [x + (x - 195) * 0.55, mix(y, 677, 0.35) - 20],
          [into, 672],
          v,
        );
        return [px + Math.sin(Math.PI * v) * 12 * Math.sin(v * 9 + j), py];
      };
      frame.on('over', (pen) => {
        pen.save();
        pen.translate(...way(along));
        pen.rotate(Math.sin(k * 5 + j) * 0.6 * k);
        const size = 1 + 0.35 * bump(k) - 0.35 * ease.in(k);
        pen.scale(size, size);
        shine(pen, table, sign, 0, 0, Math.min(1, k * 7));
        pen.restore();
        if (j % 3 === 0)
          tail(pen, way, along, {
            radius: 6,
            length: 0.14,
            count: 8,
            alpha: 0.55,
          });
      });
    });
  });
  return arrived;
}
