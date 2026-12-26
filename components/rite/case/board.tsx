'use client';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { EASE, MOTION, prefersReducedMotion } from '@/lib/motion';
import {
  readMarks,
  ruledOut,
  storeMarks,
  type CaseNotes,
} from '@/lib/rite/case-notes';
import { KILLING, LOCATIONS } from '@/lib/rite/grid/vocabulary';
import { EVERYTHING } from '@/lib/rite/grid/solver';
import { pieceName, put, samePiece, type Piece } from '@/lib/rite/placing';
import type { CaseScope, Triple } from '@/lib/rite/types';
import { refuse, useGlide, type LetGo } from '@/hooks/use-glide';
import { playSound } from '@/components/hub/sound';
import { CaseClues, type CaseClue } from './clues';
import { CaseNotesSheet } from './notes';
import { PieceArt, pieceId } from './piece-art';
import { CaseRows, CaseStreet } from './street';
import { useCarry } from './use-carry';

/** How long a line about the board stays. */
const SAY_MS = 4500;
const WRONG = 'Someone’s alibi doesn’t hold up. Look at the clues again.';
const STAYS = 'The killing stays where it happened.';
const KNOWN = 'The killing is the one thing you already know.';

/** Shakes the street once, and says why, for each new wrong check. */
function useShake(wrong: number, say: (text: string) => void) {
  const street = useRef<HTMLDivElement>(null);
  const shaken = useRef(wrong);
  useEffect(() => {
    if (wrong === shaken.current) return;
    shaken.current = wrong;
    if (!wrong) return;
    say(WRONG);
    if (prefersReducedMotion()) return;
    street.current?.animate(
      [0, -7, 6, -4, 3, 0].map((x) => ({ transform: `translateX(${x}px)` })),
      { duration: MOTION.shake, easing: EASE.out },
    );
  }, [wrong, say]);
  return street;
}

/** A line over the board that goes by itself. */
function useSaying() {
  const [said, setSaid] = useState({ text: '', count: 0 });
  useEffect(() => {
    if (!said.text) return;
    const timer = setTimeout(() => setSaid({ ...said, text: '' }), SAY_MS);
    return () => clearTimeout(timer);
  }, [said]);
  const say = useCallback(
    (text: string) => setSaid(({ count }) => ({ text, count: count + 1 })),
    [],
  );
  return [said.text, say] as const;
}

/**
 * Crack the Case, for the Puzzle Room and the Night Rite: the street, the
 * pieces still to be placed, the notes and the clues. Pieces are dragged or
 * tapped into place. The notes and the crossed-out clues are the player's own
 * and reach nobody else.
 */
export function CaseBoard({
  name,
  scope = EVERYTHING,
  placements,
  clues,
  notes,
  locked,
  solved = false,
  wrong = 0,
  foot,
  after,
  onPlace,
  onNotes,
}: {
  /** Names the case, so that a new one starts with a fresh board. */
  name: string;
  /** What the case is about; none for one saved without it. */
  scope?: CaseScope;
  placements: Triple[];
  clues: CaseClue[];
  notes: CaseNotes;
  /** Nothing can be picked up or placed. */
  locked: boolean;
  /** Only the street stays. */
  solved?: boolean;
  /** The wrong checks so far. */
  wrong?: number;
  /** The button that checks or submits the answer. */
  foot: ReactNode;
  /** What stands under it. */
  after?: ReactNode;
  /** The street after a move. Resolves false when it was refused. */
  onPlace: (next: Triple[]) => void | Promise<boolean>;
  onNotes: (next: CaseNotes) => void;
}) {
  const board = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const letGoRef = useRef<LetGo | null>(null);
  useGlide(board, { letGoRef });
  const [picked, setPicked] = useState<Piece | null>(null);
  // What a tap did, for a screen reader; and what the board will not do.
  const [heard, setHeard] = useState('');
  const [said, say] = useSaying();
  const street = useShake(wrong, say);
  const marks = readMarks(notes.squares);

  const move = (piece: Piece, place: number) => {
    setPicked(null);
    if (locked) return;
    if (piece.kind === 'activity' && place === scope.scene) return say(STAYS);
    const next = put(placements, piece, place);
    if (next === placements) return;
    setHeard(
      place < 0
        ? `${pieceName(piece)} is back in the row.`
        : `${pieceName(piece)} is at the ${LOCATIONS[place]}.`,
    );
    void onPlace(next)?.then((ok) => {
      if (!ok)
        refuse({
          piece: board.current?.querySelector(
            `[data-glide="${pieceId(piece)}"]`,
          ),
        });
    });
  };
  const {
    carried: lifted,
    over,
    ghostRef,
    hold,
    endsDrag,
  } = useCarry({
    letGoRef,
    onLift: () => setPicked(null),
    onDrop: (piece, place) => move(piece, place ?? -1),
    onStuck: () => {
      say(STAYS);
      refuse({ piece: board.current?.querySelector('[data-scene] > span') });
    },
  });
  const carried = lifted?.piece ?? null;
  const held = carried ?? picked;
  const seen = solved || locked ? null : held;

  const pick = (piece: Piece) => {
    if (locked) return;
    const off = samePiece(piece, picked);
    setPicked(off ? null : piece);
    setHeard(off ? '' : `${pieceName(piece)} picked up. Choose a place.`);
  };
  const tapPlace = (place: number, piece: Piece | null) => {
    if (locked) return;
    if (picked) return move(picked, place);
    if (!piece) return;
    if (piece.value === KILLING && piece.kind === 'activity') say(STAYS);
    else move(piece, -1);
  };
  const shared = { scope, placements, carried, locked: locked || solved };
  return (
    /* Only stops the click that ends a drag, and Escape puts a piece down. */
    /* eslint-disable-next-line jsx-a11y/no-static-element-interactions */
    <div
      className="case"
      ref={board}
      onClickCapture={(event) => {
        if (endsDrag(event)) event.stopPropagation();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && picked) setPicked(null);
      }}
    >
      <div className="case-board">
        <div className="case-scene" ref={street}>
          <CaseStreet
            {...shared}
            held={seen}
            over={over}
            isRuledOut={(piece, place) => ruledOut(marks, scope, piece, place)}
            onHold={hold}
            onTap={tapPlace}
          />
          {!solved && (
            <CaseRows {...shared} picked={picked} onHold={hold} onPick={pick} />
          )}
        </div>
        {!solved && (
          <>
            <div className="case-desk">
              <CaseNotesSheet
                scope={scope}
                marks={marks}
                coverRef={panel}
                onGiven={() => say(KNOWN)}
                onMark={(next) => {
                  playSound('case.note');
                  onNotes({ ...notes, squares: storeMarks(next) });
                }}
              />
              <CaseClues
                key={name}
                name={name}
                clues={clues}
                marked={notes.marked}
                panelRef={panel}
                onMark={(id) =>
                  onNotes({
                    ...notes,
                    marked: notes.marked.includes(id)
                      ? notes.marked.filter((other) => other !== id)
                      : [...notes.marked, id],
                  })
                }
              />
            </div>
            <div className="case-foot">
              <output className="case-say">
                {said && <span>{said}</span>}
              </output>
              {foot}
              {after}
            </div>
          </>
        )}
      </div>
      <output className="sr-only">{heard}</output>
      {lifted &&
        createPortal(
          <div
            className="case-carried"
            ref={ghostRef}
            aria-hidden="true"
            style={{
              transform: `translate(${lifted.x}px, ${lifted.y}px)`,
            }}
          >
            <PieceArt piece={lifted.piece} />
          </div>,
          document.body,
        )}
    </div>
  );
}
