import test from 'node:test';
import assert from 'node:assert/strict';
import {
  noteLines,
  hasSquare,
  readMarks,
  ruledOut,
  squareName,
  squareShows,
  storeMarks,
  tapSquare,
  type Marks,
  type NoteLine,
} from '../lib/rite/case-notes.ts';
import { openStreet, validPlacements } from '../lib/rite/grid/answers.ts';
import { KILLING } from '../lib/rite/grid/vocabulary.ts';
import { culpritLine, culpritOf, placeOf, put } from '../lib/rite/placing.ts';
import type { CaseScope } from '../lib/rite/types.ts';

const CASE: CaseScope = {
  suspects: [1, 2, 4],
  places: [1, 2, 3],
  activities: [0, 11, KILLING],
  scene: 2,
};
const at = (value: number): NoteLine => ({ kind: 'location', value });
const who = (value: number) => ({ kind: 'character', value }) as const;
const doing = (value: number) => ({ kind: 'activity', value }) as const;

void test('a piece stands at one place at a time, whatever is dropped where', () => {
  let rows = openStreet(CASE);
  rows = put(rows, who(1), 1);
  rows = put(rows, who(2), 3);
  // From the street onto a filled slot: the two change places.
  rows = put(rows, who(1), 3);
  assert.deepEqual([placeOf(rows, who(1)), placeOf(rows, who(2))], [3, 1]);
  // From the row onto a filled slot: the other goes back to its row.
  rows = put(rows, who(4), 3);
  assert.deepEqual([placeOf(rows, who(4)), placeOf(rows, who(1))], [3, -1]);
  // Off the street, and dropped where it stood.
  assert.equal(put(rows, who(2), 1), rows);
  assert.equal(put(rows, who(1), -1), rows);
  rows = put(rows, who(2), -1);
  assert.equal(placeOf(rows, who(2)), -1);
  assert.ok(validPlacements(rows, CASE));
});

void test('the answer names the killer and the place, once someone stands there', () => {
  const rows = openStreet(CASE);
  assert.equal(culpritOf(rows), undefined);
  assert.equal(culpritOf(openStreet()), undefined);
  const found = culpritOf(put(rows, who(4), 2));
  assert.deepEqual(
    culpritLine(found!),
    'The Mortician was the killer, at the House.',
  );
});

void test('the notes hold the pieces of the case and the crime, already filled in', () => {
  const { rows, cols } = noteLines(CASE);
  const squares = rows.flatMap((row) =>
    cols.filter((col) => hasSquare(row, col)).map((col) => [row, col] as const),
  );
  // Three by three, three times.
  assert.equal(squares.length, 27);
  const filled = squares.filter(([row, col]) =>
    squareShows({}, CASE, row, col),
  );
  assert.equal(filled.length, 5);
  assert.equal(
    squareName(
      at(2),
      doing(KILLING),
      squareShows({}, CASE, at(2), doing(KILLING)),
    ),
    'House, Killing, confirmed, the scene of the crime',
  );
  assert.equal(tapSquare({}, CASE, at(2), doing(KILLING)), null);
  assert.equal(tapSquare({}, CASE, at(1), doing(KILLING)), null);
  // A case saved without a crime has five of everything and nothing filled.
  const old = noteLines();
  assert.deepEqual([old.rows.length, old.cols.length], [10, 10]);
  assert.equal(squareShows({}, undefined, at(2), doing(0)), '');
});

void test('taps rule out, confirm and empty a square; its line follows and hand-written marks stay', () => {
  const tap = (marks: Marks, row: NoteLine, col: NoteLine) =>
    tapSquare(marks, CASE, row, col)!;
  const shows = (marks: Marks, row: NoteLine, col: NoteLine) =>
    squareShows(marks, CASE, row, col);
  // Ruled out by hand, in the row that is confirmed next.
  let marks = tap({}, at(1), who(2));
  marks = tap(tap(marks, at(1), who(1)), at(1), who(1));
  assert.equal(shows(marks, at(1), who(1)), 'y');
  assert.equal(shows(marks, at(1), who(2)), 'x');
  assert.equal(shows(marks, at(1), who(4)), 'follows');
  assert.equal(shows(marks, at(3), who(1)), 'follows');
  assert.equal(shows(marks, at(3), who(2)), '');
  // The other two grids do not follow.
  assert.equal(shows(marks, at(1), doing(0)), '');
  assert.equal(shows(marks, doing(0), who(1)), '');
  assert.ok(ruledOut(marks, CASE, who(1), 3));
  assert.ok(!ruledOut(marks, CASE, who(1), 1));
  // Confirming another square of the row moves the confirmation.
  marks = tap(marks, at(1), who(2));
  assert.equal(shows(marks, at(1), who(2)), 'y');
  assert.equal(shows(marks, at(1), who(1)), 'follows');
  // Emptied, only what the player ruled out is left.
  marks = tap(marks, at(1), who(2));
  assert.deepEqual(marks, {});
});

void test('stored marks read back the same, and anything else is dropped', () => {
  const marks: Marks = { l1c2: 'x', a11c4: 'y' };
  assert.deepEqual(readMarks(storeMarks(marks)), marks);
  assert.deepEqual(readMarks(['l1c2z', 'c1l2x', 'l1c2x ', '']), {});
});
