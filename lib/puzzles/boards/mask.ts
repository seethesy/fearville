// The playable squares of a board that need not be a full square: where they
// are, which ones touch and where they stand on the screen. Dealing, checking,
// replaying and drawing a board all ask here, so they agree on every square.

/**
 * A board's outline, a row of text for each row of squares, all as long as the
 * board is wide: `#` is a playable square and `.` is none.
 */
export type Mask = readonly string[];
/**
 * A square's name, its column and its row counted from 0 at the top left
 * ("3:0"). It says nothing of the board's size, so it stays the same square
 * wherever it is stored and however large the board is drawn or grows.
 */
export type Cell = `${number}:${number}`;
export type Place = { x: number; y: number };

/** The most squares along one side. */
export const MOST_SIDE = 12;

export const cellAt = (x: number, y: number): Cell => `${x}:${y}`;
export function placeOf(cell: Cell): Place {
  const [x, y] = cell.split(':').map(Number);
  return { x, y };
}

export type Grid = {
  readonly mask: Mask;
  readonly width: number;
  readonly height: number;
  /** The playable squares, row by row. */
  readonly cells: readonly Cell[];
  has(cell: unknown): cell is Cell;
  /** The playable squares that share an edge with a square of the board. */
  neighbors(cell: Cell): readonly Cell[];
};

/** Up, right, down, left. */
const SIDES = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

/** The grid of a mask from anywhere; throws on one that is no board. */
export function gridOf(mask: unknown): Grid {
  if (
    !Array.isArray(mask) ||
    !mask.length ||
    mask.length > MOST_SIDE ||
    !mask.every((row) => typeof row === 'string' && /^[#.]+$/.test(row))
  )
    throw new Error('A board needs rows of # and . and at most 12 of them.');
  const rows = mask as string[];
  const width = rows[0].length;
  if (width > MOST_SIDE || rows.some((row) => row.length !== width))
    throw new Error('The rows of a board are one length, at most 12 squares.');
  const height = rows.length;
  const cells: Cell[] = [];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (rows[y][x] === '#') cells.push(cellAt(x, y));
  const near = new Map<unknown, readonly Cell[]>();
  for (const cell of cells) {
    const { x, y } = placeOf(cell);
    near.set(
      cell,
      SIDES.filter(([dx, dy]) => rows[y + dy]?.[x + dx] === '#').map(
        ([dx, dy]) => cellAt(x + dx, y + dy),
      ),
    );
  }
  const grid: Grid = {
    mask: Object.freeze([...rows]),
    width,
    height,
    cells,
    has: (cell): cell is Cell => near.has(cell),
    neighbors(cell) {
      const found = near.get(cell);
      if (!found) throw new Error(`The board has no square ${cell}.`);
      return found;
    },
  };
  // Every outer row and column is used, so one outline has one mask.
  const used = (row: string) => row.includes('#');
  if (
    !used(rows[0]) ||
    !used(rows[height - 1]) ||
    !used(rows.map((row) => row[0]).join('')) ||
    !used(rows.map((row) => row[width - 1]).join(''))
  )
    throw new Error('A board has no empty row or column along its edge.');
  if (!isGroup(grid, cells))
    throw new Error('The squares of a board all hang together.');
  return grid;
}

const distinct = (cells: readonly Cell[]) =>
  new Set(cells).size === cells.length;
/** Two squares of the board that share an edge: one step apart. */
export const isStep = (grid: Grid, from: Cell, to: Cell) =>
  grid.has(from) && grid.neighbors(from).includes(to);
/** Squares of the board one step apart in this order, none of them twice. */
export const isPath = (grid: Grid, cells: readonly Cell[]) =>
  cells.length > 0 &&
  grid.has(cells[0]) &&
  distinct(cells) &&
  cells.every((cell, i) => !i || isStep(grid, cells[i - 1], cell));
/** Squares of the board, none of them twice, that hang together by edges. */
export function isGroup(grid: Grid, cells: readonly Cell[]) {
  if (
    !cells.length ||
    !distinct(cells) ||
    !cells.every((cell) => grid.has(cell))
  )
    return false;
  const left = new Set(cells);
  const next = [cells[0]];
  left.delete(cells[0]);
  for (const cell of next)
    for (const neighbor of grid.neighbors(cell))
      if (left.delete(neighbor)) next.push(neighbor);
  return !left.size;
}

/** A square's side on the screen and where the board's first corner stands. */
export type Layout = { side: number; left: number; top: number };
/** Fits the whole board into a frame, its squares square and in the middle. */
export function layoutOf(
  { width, height }: Pick<Grid, 'width' | 'height'>,
  frame: { width: number; height: number },
): Layout {
  const side = Math.min(frame.width / width, frame.height / height);
  return {
    side,
    left: (frame.width - side * width) / 2,
    top: (frame.height - side * height) / 2,
  };
}
/** Where a square is drawn, `gap` clear of the next one. */
export function cellBox({ side, left, top }: Layout, cell: Cell, gap = 0) {
  const { x, y } = placeOf(cell);
  return {
    left: left + x * side + gap / 2,
    top: top + y * side + gap / 2,
    width: side - gap,
    height: side - gap,
  };
}
/** The playable square under a point of the frame; none over a hole. */
export function cellUnder(
  grid: Grid,
  { side, left, top }: Layout,
  point: Place,
): Cell | undefined {
  const cell = cellAt(
    Math.floor((point.x - left) / side),
    Math.floor((point.y - top) / side),
  );
  return grid.has(cell) ? cell : undefined;
}

/** A mask in its eight positions: turned by quarters, and mirrored. */
export function positions(mask: Mask): Mask[] {
  const turned = (rows: Mask): Mask =>
    rows[0].split('').map((_, x) =>
      [...rows]
        .reverse()
        .map((row) => row[x])
        .join(''),
    );
  const all: Mask[] = [];
  let now = mask;
  for (let i = 0; i < 4; i++) {
    all.push(
      now,
      now.map((row) => row.split('').reverse().join('')),
    );
    now = turned(now);
  }
  return all;
}
