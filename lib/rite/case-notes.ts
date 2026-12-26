import { EVERYTHING } from './grid/solver.ts';
import { KILLING, LOCATIONS } from './grid/vocabulary.ts';
import { pieceName, type Piece } from './placing.ts';
import type { CaseScope } from './types.ts';

// The notes a player keeps beside a case: three small grids drawn as one,
// places by suspects, places by activities and activities by suspects. They
// belong to the player alone. Nothing here reads the answer or changes it.

/** A line of the notes: a place, a suspect or an activity. */
export type NoteLine =
  | { kind: 'location'; value: number }
  | { kind: 'character'; value: number }
  | { kind: 'activity'; value: number };
/** Ruled out, or confirmed. */
export type Mark = 'x' | 'y';
/** What the player wrote, by square. */
export type Marks = Readonly<Record<string, Mark>>;
/**
 * What a square shows: the player's mark, one that follows from a confirmed
 * square in its row or column (`follows`) or from the crime, or the crime.
 */
export type Square = '' | Mark | 'follows' | 'scene';

const LETTER = { location: 'l', character: 'c', activity: 'a' } as const;
export const squareId = (row: NoteLine, col: NoteLine) =>
  `${LETTER[row.kind]}${row.value}${LETTER[col.kind]}${col.value}`;
/** One mark as it is stored and sent: its square, then `x` or `y`. */
export const STORED_MARK = /^[la]\d{1,2}[ca]\d{1,2}[xy]$/;
/** More than any case has squares. */
export const MOST_MARKS = 100;

export const readMarks = (stored: readonly string[]): Marks =>
  Object.fromEntries(
    stored
      .filter((mark) => STORED_MARK.test(mark))
      .map((mark) => [mark.slice(0, -1), mark.slice(-1) as Mark]),
  );
export const storeMarks = (marks: Marks) =>
  Object.entries(marks).map(([square, mark]) => square + mark);

const lines = (kind: NoteLine['kind'], values: readonly number[]) =>
  values.map((value): NoteLine => ({ kind, value }));
/** The rows and columns of a case's notes, in the order they are drawn. */
export function noteLines(scope: CaseScope = EVERYTHING) {
  const places = lines('location', scope.places);
  const suspects = lines('character', scope.suspects);
  const activities = lines('activity', [
    ...scope.activities.filter((id) => id !== KILLING),
    ...(scope.scene === undefined ? [] : [KILLING]),
  ]);
  return {
    rows: [...places, ...activities],
    cols: [...suspects, ...activities],
  };
}
/** Whether the notes have this square: activities never meet themselves. */
export const hasSquare = (row: NoteLine, col: NoteLine) =>
  row.kind === 'location' || col.kind === 'character';
export const lineName = (line: NoteLine) =>
  line.kind === 'location' ? LOCATIONS[line.value] : pieceName(line as Piece);

/** The squares that share a row or a column with this one, in its own grid. */
function inLine(scope: CaseScope | undefined, row: NoteLine, col: NoteLine) {
  const { rows, cols } = noteLines(scope);
  return [
    ...rows
      .filter((r) => r.kind === row.kind && r.value !== row.value)
      .map((r) => squareId(r, col)),
    ...cols
      .filter((c) => c.kind === col.kind && c.value !== col.value)
      .map((c) => squareId(row, c)),
  ];
}
/** Where the crime was is known from the start: these squares are filled in. */
const given = (
  scope: CaseScope | undefined,
  row: NoteLine,
  col: NoteLine,
): Square => {
  if (
    scope?.scene === undefined ||
    row.kind !== 'location' ||
    col.kind !== 'activity'
  )
    return '';
  const here = row.value === scope.scene;
  const killing = col.value === KILLING;
  if (here && killing) return 'scene';
  return here || killing ? 'follows' : '';
};
export function squareShows(
  marks: Marks,
  scope: CaseScope | undefined,
  row: NoteLine,
  col: NoteLine,
): Square {
  const known = given(scope, row, col);
  if (known) return known;
  return (
    marks[squareId(row, col)] ??
    (inLine(scope, row, col).some((id) => marks[id] === 'y') ? 'follows' : '')
  );
}
/**
 * The marks after a tap on a square: ruled out, then confirmed, then empty.
 * A line has one confirmed square, so confirming a second moves it. A square
 * the case fills in cannot be marked (null).
 */
export function tapSquare(
  marks: Marks,
  scope: CaseScope | undefined,
  row: NoteLine,
  col: NoteLine,
): Marks | null {
  if (given(scope, row, col)) return null;
  const id = squareId(row, col);
  const next = { ...marks };
  if (marks[id] === 'y') delete next[id];
  else if (marks[id] === 'x') {
    next[id] = 'y';
    for (const other of inLine(scope, row, col))
      if (next[other] === 'y') delete next[other];
  } else next[id] = 'x';
  return next;
}
/** Whether the player's notes rule a piece out at a place. */
export function ruledOut(
  marks: Marks,
  scope: CaseScope | undefined,
  piece: Piece,
  place: number,
) {
  const shows = squareShows(
    marks,
    scope,
    { kind: 'location', value: place },
    piece,
  );
  return shows === 'x' || shows === 'follows';
}
const SPOKEN: Record<Square, string> = {
  '': 'empty',
  x: 'ruled out',
  y: 'confirmed',
  follows: 'ruled out by another square',
  scene: 'confirmed, the scene of the crime',
};
/** A square in words: its row, its column and its mark. */
export const squareName = (row: NoteLine, col: NoteLine, shows: Square) =>
  `${lineName(row)}, ${lineName(col)}, ${SPOKEN[shows]}`;

/** All that a player writes beside a case: crossed-out clues and squares. */
export type CaseNotes = { marked: string[]; squares: string[] };
export const NO_NOTES: CaseNotes = { marked: [], squares: [] };
