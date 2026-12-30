import {
  cellKey,
  gridSize,
  slotCells,
  squareSize,
  type SpellBoard,
} from '../../../../lib/puzzles/spell/board.ts';
import { made, VERSE } from './canvas.ts';
import { clamp, mix, TAU, type Point } from './math.ts';

/*
 * Where everything lies. The scene is 390 wide and drawn from its foot, so
 * the cauldron never moves; a taller or shorter window shows more or less of
 * the table above it, and the parchment and the crossword share that room.
 */
export const WIDTH = 390;
export const FOOT = 844;
/** The least of the scene that holds everything, and the most worth showing. */
export const HEIGHTS = { least: 776, most: 880 };

/** The middle of the ring of stones, and of the brew they float on. */
export const POT: Point = [195, 677];
export const BREW = { x: 195, y: 681, across: 134, down: 122 };
export const SHUFFLE: Point = [37, 807];
export const ENTER: Point = [353, 807];
export const BUTTON = 66;
export const CANDLES: Point[] = [
  [18, 441],
  [28, 487],
  [368, 504],
];
/** The runes on the rim, from the first one left of the foot: x, y, turn. */
export const RUNES = Array.from({ length: 12 }, (_, i) => {
  const turn = Math.PI / 2 - (i * Math.PI) / 6 - Math.PI / 12;
  return [
    195 + 153 * Math.cos(turn),
    672 - 140 * Math.sin(turn),
    turn,
  ] as const;
});

export type Tile = {
  key: string;
  x: number;
  y: number;
  given?: string;
  /** The words that cross here: their slot, and which letter of each. */
  words: { slot: number; at: number }[];
};
/** A stretch of a verse line: text, or the blank of a slot. */
export type Piece = {
  slot?: number;
  text: string;
  /** A blank that opens a sentence starts with a capital. */
  capital: boolean;
  /** The width of the text, or of the blank before its word is known. */
  wide: number;
};
export type Row = { y: number; pieces: Piece[] };
export type Table = {
  /** The first line of the scene in the window. */
  top: number;
  tiles: Tile[];
  /** The tiles of each slot, first letter first. */
  slots: Tile[][];
  /** The tiles in the order the cauldron throws them out. */
  thrown: Tile[];
  /** A tile's size against the 43 px it is drawn at. */
  unit: number;
  stones: Point[];
  angles: number[];
  /** A stone's size against the 90 px it is drawn at. */
  stone: number;
  /** How near the middle of a stone a finger takes it. */
  reach: number;
  paper: { y: number; stretch: number };
  verse: Row[];
  /** The verse's letters, in px. */
  type: number;
  /** The row of each slot's blank; a word without one has none. */
  rowOf: Map<number, number>;
  /** Where the letters chosen so far stand. */
  now: number;
};

const verseFont = (size: number) => `700 ${size}px '${VERSE}'`;
let measuring: CanvasRenderingContext2D | undefined;
const widths = new Map<string, number>();
export function widthOf(text: string, font: string) {
  const key = `${font}|${text}`;
  let width = widths.get(key);
  if (width === undefined) {
    measuring ??= made(4, 4).getContext('2d')!;
    measuring.font = font;
    width = measuring.measureText(text).width;
    widths.set(key, width);
  }
  return width;
}
export const verseWidth = (table: Table, text: string) =>
  widthOf(text, verseFont(table.type));
/** Every sign of a text with the place it starts. */
export const signs = (table: Table, text: string, x: number) =>
  text
    .split('')
    .map((sign, i) => [sign, x + verseWidth(table, text.slice(0, i))] as const);
export { verseFont };

const opens = (text: string) => /[.?!]”? *$/.test(text);
/** The verse in pieces, each blank told whether it opens a sentence. */
export function versePieces(verse: SpellBoard['verse']) {
  let open = true;
  return verse.map((line) =>
    line.map((piece) => {
      const capital = open;
      open = typeof piece === 'string' && opens(piece);
      return { piece, capital };
    }),
  );
}
export const inVerse = (word: string, capital: boolean) =>
  capital ? word[0].toUpperCase() + word.slice(1) : word;

const TYPE = 19.5;
const blankWidth = (length: number, type: number) => length * 0.52 * type + 2;
function layVerse(board: SpellBoard) {
  const pieces = versePieces(board.verse);
  const wide = (type: number) =>
    pieces.map((line) =>
      line.map(({ piece }) =>
        typeof piece === 'string'
          ? widthOf(piece, verseFont(type))
          : blankWidth(board.slots[piece].length, type),
      ),
    );
  const widest = Math.max(
    ...wide(TYPE).map((line) => line.reduce((a, b) => a + b, 0)),
  );
  const type = Math.min(TYPE, (TYPE * 322) / widest);
  const lines = pieces.length;
  const gap = lines > 5 ? 19.2 : lines > 4 ? 23.5 : 27;
  // The parchment is 149 of its picture's 176 px high.
  const tall = Math.max(140, (lines - 1) * gap + 48);
  const widthsAt = wide(type);
  return {
    type,
    tall,
    stretch: tall / 149,
    rows: pieces.map((line, n) => ({
      y: 4.5 - (gap * (lines - 1)) / 2 + n * gap,
      pieces: line.map(({ piece, capital }, i) => ({
        ...(typeof piece === 'number' ? { slot: piece } : {}),
        text: typeof piece === 'string' ? piece : '',
        capital,
        wide: widthsAt[n][i],
      })),
    })),
  };
}

function ringOf(count: number) {
  const [across, down, stone] =
    count <= 6 ? [91, 82, 1] : count === 7 ? [97, 88, 0.92] : [100, 91, 0.82];
  const angles = Array.from(
    { length: count },
    (_, i) => (i * TAU) / count - Math.PI / 2,
  );
  const stones = angles.map((angle): Point => [
    POT[0] + across * Math.cos(angle),
    POT[1] + down * Math.sin(angle),
  ]);
  const apart = Math.min(
    ...stones.map(([x, y], i) => {
      const [u, v] = stones[(i + 1) % count];
      return Math.hypot(u - x, v - y);
    }),
  );
  return { angles, stones, stone, reach: Math.min(39, apart / 2) };
}

/** Lays the table for a window that shows `height` of the scene. */
export function layTable(board: SpellBoard, height: number): Table {
  const top = FOOT - height;
  const { type, tall, stretch, rows } = layVerse(board);
  // What the window has over the least goes to the gaps.
  const spare = clamp((height - HEIGHTS.least) / 68);
  const paper = top + mix(1, 26, spare) + tall / 2;
  const from = paper + tall / 2 + mix(2, 12, spare);
  const until = mix(494, 486, spare);
  const { columns, rows: down } = gridSize(board.slots);
  const square = Math.min(squareSize(columns, down), (until - from) / down);
  const unit = square / 40;
  const left = POT[0] - (columns * square) / 2;
  const first = (from + until - down * square) / 2;
  const tiles = new Map<string, Tile>();
  const slots = board.slots.map((slot, n) =>
    slotCells(slot).map((cell, at) => {
      const key = cellKey(cell);
      let tile = tiles.get(key);
      if (!tile) {
        tile = {
          key,
          x: left + (cell.x + 0.5) * square,
          y: first + (cell.y + 0.5) * square,
          given: board.given.find((given) => cellKey(given) === key)?.letter,
          words: [],
        };
        tiles.set(key, tile);
      }
      tile.words.push({ slot: n, at });
      return tile;
    }),
  );
  const all = [...tiles.values()];
  return {
    top,
    tiles: all,
    slots,
    thrown: all.toSorted((a, b) => (a.y - b.y) * 1.2 + (a.x - b.x) * 0.5),
    unit,
    ...ringOf(board.letters.length),
    paper: { y: paper, stretch },
    verse: rows.map(({ y, pieces }) => ({ y: y + paper, pieces })),
    type,
    rowOf: new Map(
      rows.flatMap(({ pieces }, row) =>
        pieces.flatMap(({ slot }) =>
          slot === undefined ? [] : [[slot, row] as const],
        ),
      ),
    ),
    now: mix(512, 504, spare),
  };
}

/** The stone a finger at this point is on, or -1. */
export function stoneAt({ stones, reach }: Table, [x, y]: Point) {
  const away = stones.map(([u, v]) => Math.hypot(u - x, v - y));
  const nearest = Math.min(...away);
  return nearest <= reach ? away.indexOf(nearest) : -1;
}
/** Within the iron rim, where a word can be let go. */
export const inPot = ([x, y]: Point) =>
  Math.hypot((x - POT[0]) / 172, (y - POT[1]) / 162) <= 1;
