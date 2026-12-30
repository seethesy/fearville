import { made, reveal, type Edge, type Field, type Pen } from './canvas.ts';
import { keep } from './effects.ts';
import { mix, type Point } from './math.ts';
import type { Frame, Placed } from './frame.ts';
import { inVerse, signs, verseFont, verseWidth, type Table } from './table.ts';

// The verse on the parchment: ink, blanks, and what fills them.
export const INK = '#2b1207';
export const RED_INK = '#861203';

export function ink(
  pen: Pen,
  table: Table,
  text: string,
  x: number,
  y: number,
  color = INK,
  alpha = 1,
) {
  if (alpha <= 0) return;
  const before = pen.globalAlpha;
  pen.font = verseFont(table.type);
  pen.textBaseline = 'alphabetic';
  pen.textAlign = 'left';
  pen.globalAlpha = before * alpha * 0.27;
  pen.fillStyle = '#ffeac0';
  pen.fillText(text, x, y + 1);
  pen.globalAlpha = before * alpha;
  pen.fillStyle = color;
  pen.fillText(text, x, y);
  pen.globalAlpha = before;
}
/** Text that shines, drawn once for each text and kept: a blur is slow. */
function shining(
  table: Table,
  text: string,
  kind: 'gold' | 'warm' | 'bone',
): [HTMLCanvasElement, number] {
  const width = verseWidth(table, text) + 48;
  const picture = keep(`${kind} ${table.type} ${text}`, () =>
    made(
      width,
      68,
      (pen) => {
        pen.font = verseFont(table.type);
        const write = (
          color: string,
          glow: string,
          blur: number,
          times = 1,
        ) => {
          pen.fillStyle = color;
          pen.shadowColor = glow;
          pen.shadowBlur = blur * 3;
          for (let i = 0; i < times; i++) pen.fillText(text, 24, 44);
        };
        if (kind === 'bone') write('#fff4e2', '#1a0b04', 3, 2);
        else if (kind === 'gold') write('#fff0c0', '#ff9a2e', 7, 2);
        else {
          write('#ff8a1e', '#ff9a2e', 9, 2);
          write('#fff2c8', '#ff9a2e', 2);
        }
      },
      3,
    ),
  );
  return [picture as HTMLCanvasElement, width];
}
export function shine(
  pen: Pen,
  table: Table,
  text: string,
  x: number,
  y: number,
  alpha: number,
  kind: 'gold' | 'warm' | 'bone' = 'gold',
) {
  if (alpha <= 0.01 || !text.trim()) return;
  const [picture, width] = shining(table, text, kind);
  const before = pen.globalAlpha;
  pen.globalAlpha = before * Math.min(1, alpha);
  pen.drawImage(picture, x - 24, y - 44, width, 68);
  pen.globalAlpha = before;
}
export function blank(pen: Pen, { x, y, width }: Placed, alpha = 1) {
  if (alpha <= 0) return;
  const before = pen.globalAlpha;
  pen.globalAlpha = before * alpha;
  pen.fillStyle = '#4a2410';
  pen.fillRect(x + 1, y + 3.4, width - 2, 2);
  pen.globalAlpha = before;
}

/** A row with every piece in its place. `written` says how far each blank has
 * opened from its own width to the width of its word. */
export function placeRow(
  frame: Frame,
  index: number,
  written: (slot: number) => number,
): Placed[] {
  const { table, show } = frame;
  const { y, pieces } = table.verse[index];
  const placed = pieces.map((piece) => {
    const word = piece.slot === undefined ? null : show.words[piece.slot];
    const text = word ? inVerse(word, piece.capital) : piece.text;
    const width =
      piece.slot === undefined || !word
        ? piece.wide
        : mix(piece.wide, verseWidth(table, text), written(piece.slot));
    return { ...piece, text, width, x: 0, y };
  });
  let x = 195 - placed.reduce((sum, { width }) => sum + width, 0) / 2;
  for (const piece of placed) {
    piece.x = x;
    x += piece.width;
  }
  return placed;
}
const isWritten = ({ show }: Frame, slot: number) =>
  !!show.words[slot] && !show.unwritten.has(slot);
/** Where a word will stand in its line once it is written. */
export function placeOf(frame: Frame, slot: number): Placed | undefined {
  const index = frame.table.rowOf.get(slot);
  if (index === undefined) return;
  return placeRow(frame, index, (other) =>
    other === slot || isWritten(frame, other) ? 1 : 0,
  ).find((piece) => piece.slot === slot);
}

export function drawVerse(pen: Pen, frame: Frame) {
  const { fx, show, table } = frame;
  table.verse.forEach((_, index) => {
    const look = fx.rows.get(index);
    const row = placeRow(
      frame,
      index,
      (slot) => fx.words.get(slot)?.wide ?? (isWritten(frame, slot) ? 1 : 0),
    );
    for (const piece of row) {
      const own = piece.slot === undefined ? null : fx.words.get(piece.slot);
      if (own?.draw) own.draw(pen, piece);
      else if (look?.each) look.each(pen, piece, row);
      else if (piece.slot === undefined)
        ink(pen, table, piece.text, piece.x, piece.y);
      else if (!isWritten(frame, piece.slot)) blank(pen, piece);
      else if (show.gave.has(piece.slot))
        shine(pen, table, piece.text, piece.x, piece.y, 1, 'bone');
      else ink(pen, table, piece.text, piece.x, piece.y, RED_INK);
    }
    look?.over?.(pen, row);
  });
}

const WORD = { width: 130, height: 34 };
/** A word on its own, to be shown bit by bit. */
const inkedWord = (table: Table, text: string, color: string) =>
  keep(`ink ${table.type} ${color} ${text}`, () =>
    made(
      WORD.width,
      WORD.height,
      (pen) => ink(pen, table, text, 6, 24, color),
      3,
    ),
  );
/** Shows the piece's word in this color as far as the field has come. */
export function writeWord(
  pen: Pen,
  table: Table,
  piece: Placed,
  color: string,
  order: Field,
  come: number,
  edge?: Edge,
) {
  reveal(
    pen,
    inkedWord(table, piece.text, color),
    [piece.x - 6, piece.y - 24, WORD.width, WORD.height],
    order,
    come,
    edge,
  );
}
export const WORD_BOX = WORD;

/** The letters of a piece, each with the point its middle stands on. */
export const letterSpots = (table: Table, piece: Placed): Point[] =>
  signs(table, piece.text, piece.x).map(([, x]) => [x + 5, piece.y - 6]);
