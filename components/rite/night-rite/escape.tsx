'use client';
import type { ReactNode } from 'react';
import type { RitePuzzleView } from '@/lib/rite/view';
import { boardSize } from '@/lib/rite/board';
import { EscapeBoard } from '../escape-board.tsx';
import { type Send } from './shell.tsx';
/** A vigil's Escape board. One accepted move ends the member's turn. */
export function Escape({
  puzzle,
  send,
  busy,
  watching = false,
  onBlocked,
  ending,
}: {
  puzzle: RitePuzzleView;
  send: Send;
  busy: boolean;
  /** Shows the board and takes no part in it (the Storyteller's view). */
  watching?: boolean;
  /** The player pushed a block that the board does not let move. */
  onBlocked?: () => void;
  /** The win scene, drawn over the board. */
  ending?: ReactNode;
}) {
  const active = puzzle.phase === 'turn' && !busy;
  return (
    <div className="escape-puzzle">
      <EscapeBoard
        gather
        blocks={puzzle.blocks ?? []}
        size={boardSize(puzzle)}
        disabled={watching}
        solved={puzzle.phase === 'done'}
        turn={active ? 'play' : busy ? 'busy' : 'wait'}
        onMove={(block, x, y) =>
          send('riteBoardMove', { block, x, y, turn: puzzle.turn })
        }
        onBlocked={onBlocked}
        ending={ending}
      />
      {!watching && (
        <p className="hint">
          Swipe a block along its line. Clear the way and the red carriage
          leaves by itself.
        </p>
      )}
      {active && (
        <button
          className="secondary"
          disabled={busy}
          onClick={() => void send('ritePass', { turn: puzzle.turn })}
        >
          Pass
        </button>
      )}
    </div>
  );
}
