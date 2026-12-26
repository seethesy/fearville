'use client';
import type { RitePuzzleView } from '@/lib/rite/view';
import { openStreet, validTriples } from '@/lib/rite/grid';
import { EVERYTHING } from '@/lib/rite/grid/solver';
import { CaseBoard } from '../case/board';
import { CaseStory, useCaseStory } from '../case/story';
import { useVigilNotes } from './case-notes-store';
import { type Send } from './shell.tsx';

/**
 * A vigil's case. The street and the answer go to the table, as every move of
 * a vigil does; the notes and the crossed-out clues stay on this device.
 */
export function Case({
  name,
  puzzle,
  send,
  busy,
}: {
  /** Names this player's case on this device. */
  name: string;
  puzzle: RitePuzzleView;
  send: Send;
  busy: boolean;
}) {
  const { scope } = puzzle;
  const placements = puzzle.placements?.length
    ? puzzle.placements
    : openStreet(scope);
  const [notes, setNotes] = useVigilNotes(name);
  const done = puzzle.phase === 'done';
  const [telling, start] = useCaseStory(!done);
  if (telling) return <CaseStory onStart={start} />;
  // The answer names the places in play alone.
  const answer = placements.filter(({ location }) =>
    (scope ?? EVERYTHING).places.includes(location),
  );
  return (
    <CaseBoard
      name={name}
      scope={scope}
      placements={placements}
      clues={(puzzle.clues ?? []).map((clue) => ({
        id: clue.id,
        text: clue.hidden
          ? `🔒 Revealed night ${clue.revealNight}`
          : (clue.text ?? ''),
        sealed: clue.hidden,
        forged: clue.forged,
      }))}
      notes={notes}
      onNotes={setNotes}
      locked={!['day', 'turn'].includes(puzzle.phase) || busy}
      solved={done}
      onPlace={(next) => send('riteNotes', { placements: next })}
      foot={
        <div className="case-check">
          <button
            type="button"
            className="primary"
            disabled={
              busy || puzzle.phase !== 'turn' || !validTriples(answer, scope)
            }
            onClick={() => void send('riteGridSubmit', { solution: answer })}
          >
            Submit for tonight
          </button>
        </div>
      }
      after={
        !!puzzle.submission?.length && (
          <p className="rite-notice">
            Your submission was recorded. You may replace it while the window is
            open.
          </p>
        )
      }
    />
  );
}
