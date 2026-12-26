'use client';
import type { ReactNode } from 'react';
import { validTriples } from '@/lib/rite/grid/answers';
import { EVERYTHING } from '@/lib/rite/grid/solver';
import type { CaseNotes } from '@/lib/rite/case-notes';
import type { Triple } from '@/lib/rite/types';
import type { OpenPuzzle } from '@/lib/puzzles/run';
import { CaseBoard } from '@/components/rite/case/board';

/** Crack the Case in the Puzzle Room, with the button that checks it. */
export function CasePuzzle({
  puzzle,
  placements,
  notes,
  checks,
  wrong,
  asking,
  solved,
  reset,
  notice,
  onPlace,
  onNotes,
  onCheck,
}: {
  puzzle: NonNullable<OpenPuzzle['grid']>;
  placements: Triple[];
  notes: CaseNotes;
  checks: number;
  /** The wrong checks since the page opened. */
  wrong: number;
  /** A check is on its way. */
  asking: boolean;
  solved: boolean;
  /** The Reset button. */
  reset: ReactNode;
  /** What the player should know, under the button. */
  notice: ReactNode;
  onPlace: (next: Triple[]) => void;
  onNotes: (next: CaseNotes) => void;
  onCheck: () => void;
}) {
  const { scope } = puzzle;
  const { places } = scope ?? EVERYTHING;
  const full = validTriples(
    placements.filter(({ location }) => places.includes(location)),
    scope,
  );
  return (
    <CaseBoard
      // The clues make the case: a new one has others.
      name={puzzle.clues.map(({ text }) => text).join()}
      scope={scope}
      placements={placements}
      clues={puzzle.clues}
      notes={notes}
      locked={asking}
      solved={solved}
      wrong={wrong}
      onPlace={onPlace}
      onNotes={onNotes}
      foot={
        <div className="case-check">
          {reset}
          <button
            type="button"
            className="primary"
            disabled={!full || asking}
            onClick={onCheck}
          >
            Check solution
            {checks > 0 && <small>{checks} used</small>}
          </button>
        </div>
      }
      after={notice}
    />
  );
}
