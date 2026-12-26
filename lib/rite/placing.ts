import {
  ACTIVITIES,
  CHARACTERS,
  KILLING,
  LOCATIONS,
} from './grid/vocabulary.ts';
import type { Triple } from './types.ts';

/** Crack the Case: a suspect or an activity, to be put on the street. */
export type Piece = { kind: 'character' | 'activity'; value: number };

export const pieceName = ({ kind, value }: Piece) =>
  (kind === 'character' ? CHARACTERS : ACTIVITIES)[value];
/** The names too long for a small label. */
const SHORT: Record<string, string> = {
  'Playing chess': 'Chess',
  'Drinking tea': 'Tea',
};
export const shortName = (piece: Piece) =>
  SHORT[pieceName(piece)] ?? pieceName(piece);

export const samePiece = (a: Piece | null, b: Piece | null) =>
  a?.kind === b?.kind && a?.value === b?.value;

/** The place a piece stands at, or -1 while it waits in its row. */
export const placeOf = (rows: Triple[], { kind, value }: Piece) =>
  rows.find((row) => row[kind] === value)?.location ?? -1;

/**
 * The street with `piece` at `place`, or back in its row (-1). A piece that
 * already stood there goes to where this one came from. The same rows when
 * nothing changes.
 */
export function put(rows: Triple[], piece: Piece, place: number): Triple[] {
  const { kind, value } = piece;
  const from = placeOf(rows, piece);
  if (from === place) return rows;
  const there = rows.find((row) => row.location === place)?.[kind] ?? -1;
  return rows.map((row) => {
    if (row.location === place) return { ...row, [kind]: value };
    if (row.location === from) return { ...row, [kind]: there };
    return row;
  });
}

type Culprit = Pick<Triple, 'character' | 'location'>;
/** Who stands at the scene of the crime. A case saved without one has none. */
export const culpritOf = (rows: Triple[]): Culprit | undefined =>
  rows.find(
    ({ activity, character }) => activity === KILLING && character >= 0,
  );
export const culpritLine = ({ character, location }: Culprit) =>
  `The ${CHARACTERS[character]} was the killer, at the ${LOCATIONS[location]}.`;
