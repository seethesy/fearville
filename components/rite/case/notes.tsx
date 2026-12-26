'use client';
import {
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { Check, Maximize, Minus, Plus, X } from 'lucide-react';
import {
  hasSquare,
  lineName,
  noteLines,
  squareId,
  squareName,
  squareShows,
  tapSquare,
  type Marks,
  type NoteLine,
} from '@/lib/rite/case-notes';
import { shortName, type Piece } from '@/lib/rite/placing';
import type { CaseScope } from '@/lib/rite/types';
import { PlaceArt } from '../art';
import { PieceArt } from './piece-art';
import { useSheet } from './use-sheet';

// The sheet at its own size, in pixels: a square, the names along two edges,
// and the gap between the small grids. At the zoom it opens at, a square is
// 44px high.
const SQUARE = { width: 68, height: 48 };
const NAMES = { width: 104, height: 64 };
const GAP = 10;
const HOME = 0.92;

/** Where each line starts: a gap comes before the second kind. */
const offsets = (lines: NoteLine[], size: number) =>
  lines.map((line, i) => i * size + (line.kind === lines[0].kind ? 0 : GAP));
const label = (line: NoteLine) =>
  line.kind === 'location' ? lineName(line) : shortName(line as Piece);
const LineArt = ({ line }: { line: NoteLine }) =>
  line.kind === 'location' ? (
    <PlaceArt place={line.value} />
  ) : (
    <PieceArt piece={line as Piece} />
  );

const ARROWS: Record<string, [number, number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
};

/**
 * The notes: what each square rules out or confirms, on a sheet that is
 * dragged and zoomed under its names. The arrow keys go from square to
 * square; Enter or a tap changes one.
 */
export function CaseNotesSheet({
  scope,
  marks,
  coverRef,
  onMark,
  onGiven,
}: {
  scope: CaseScope;
  marks: Marks;
  /** What floats over the bottom of the notes. */
  coverRef: RefObject<HTMLElement | null>;
  onMark: (marks: Marks) => void;
  /** A tap on a square that the case itself fills in. */
  onGiven: () => void;
}) {
  const { rows, cols } = noteLines(scope);
  const lefts = offsets(cols, SQUARE.width);
  const tops = offsets(rows, SQUARE.height);
  const wide = lefts.at(-1)! + SQUARE.width;
  const high = tops.at(-1)! + SQUARE.height;
  const box = useRef<HTMLFieldSetElement>(null);
  const sheet = useSheet({
    boxRef: box,
    coverRef,
    width: NAMES.width + wide,
    height: NAMES.height + high,
    home: HOME,
  });
  // One square at a time takes the Tab key.
  const [current, setCurrent] = useState(squareId(rows[0], cols[0]));

  const go = (event: KeyboardEvent, r: number, c: number) => {
    const way = ARROWS[event.key];
    if (!way) return;
    event.preventDefault();
    const row = rows[r + way[0]];
    const col = cols[c + way[1]];
    if (row && col && hasSquare(row, col))
      box.current
        ?.querySelector<HTMLElement>(`[data-square="${squareId(row, col)}"]`)
        ?.focus({ preventScroll: true });
  };
  return (
    <section className="case-notes" aria-label="Notes">
      <header className="case-bar">
        <h3>Notes</h3>
        <button
          type="button"
          className="icon-button"
          aria-label="Zoom out"
          onClick={() => sheet.zoom(-1)}
        >
          <Minus aria-hidden="true" />
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="Zoom in"
          onClick={() => sheet.zoom(1)}
        >
          <Plus aria-hidden="true" />
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="Show the whole grid"
          onClick={sheet.showWhole}
        >
          <Maximize aria-hidden="true" />
        </button>
      </header>
      <fieldset
        className="case-sheet"
        ref={box}
        style={
          {
            '--names-wide': `${NAMES.width}px`,
            '--names-high': `${NAMES.height}px`,
            '--square-wide': `${SQUARE.width}px`,
            '--square-high': `${SQUARE.height}px`,
          } as CSSProperties
        }
        {...sheet.handlers}
        // Focus must not scroll the window: `reveal` moves the sheet.
        onScroll={(event) => event.currentTarget.scrollTo(0, 0)}
      >
        <legend className="sr-only">
          Notes grid. Arrow keys move between the squares. Press a square to
          rule it out, again to confirm it, and again to empty it.
        </legend>
        <div className="case-squares" style={{ width: wide, height: high }}>
          {rows.map((row, r) =>
            cols.map((col, c) => {
              if (!hasSquare(row, col)) return null;
              const id = squareId(row, col);
              const shows = squareShows(marks, scope, row, col);
              return (
                <button
                  type="button"
                  key={id}
                  className="case-square"
                  data-square={id}
                  data-shows={shows || undefined}
                  style={{ left: lefts[c], top: tops[r] }}
                  tabIndex={current === id ? 0 : -1}
                  aria-label={squareName(row, col, shows)}
                  onKeyDown={(event) => go(event, r, c)}
                  onFocus={(event) => {
                    setCurrent(id);
                    if (event.currentTarget.matches(':focus-visible'))
                      sheet.reveal(
                        { x: lefts[c], y: tops[r], ...SQUARE },
                        NAMES.width,
                        NAMES.height,
                      );
                  }}
                  onClick={(event) => {
                    if (sheet.endsDrag(event)) return;
                    const next = tapSquare(marks, scope, row, col);
                    if (next) onMark(next);
                    else onGiven();
                  }}
                >
                  {shows && (
                    <span>
                      {shows === 'y' || shows === 'scene' ? (
                        <Check aria-hidden="true" />
                      ) : (
                        <X aria-hidden="true" />
                      )}
                    </span>
                  )}
                </button>
              );
            }),
          )}
        </div>
        <div className="case-names" data-edge="top" aria-hidden="true">
          {cols.map((line, c) => (
            <span key={squareId(line, line)} style={{ left: lefts[c] }}>
              <LineArt line={line} />
              {label(line)}
            </span>
          ))}
        </div>
        <div className="case-names" data-edge="side" aria-hidden="true">
          {rows.map((line, r) => (
            <span key={squareId(line, line)} style={{ top: tops[r] }}>
              <LineArt line={line} />
              {label(line)}
            </span>
          ))}
        </div>
        <div className="case-names" data-edge="corner" aria-hidden="true" />
      </fieldset>
    </section>
  );
}
