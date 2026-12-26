'use client';
import { useState, type RefObject } from 'react';
import { ArrowLeft, ArrowRight, Check, Link2 } from 'lucide-react';
import { useConfirmed } from '@/hooks/use-tap';
import { ActionLabel } from '@/components/action-label';
import { HubShell } from '@/components/hub/shell';
import { PATTERNS } from '@/lib/rite/types';
import type { StandalonePuzzle } from '@/lib/rite/puzzle';
import { identity, puzzleUrl, type PuzzleAddress } from './address';
import { PuzzlePlayer, type PuzzleResult } from './player';
import { HowToPlayButton } from './how-to-play';

/** The playing screen: Back, the board and its tools. */
export function PlayingScreen({
  address,
  puzzle,
  busy,
  next,
  error,
  saveNote,
  solvedId,
  screen,
  title,
  onBack,
  onNext,
  onSolved,
  onRestart,
}: {
  address: PuzzleAddress;
  /** The puzzle, or null while it loads or when it could not be opened. */
  puzzle: StandalonePuzzle | null;
  busy: boolean;
  /** Where the Next puzzle button stands. */
  next: 'idle' | 'sending' | 'done';
  error: string;
  saveNote: string;
  /** The puzzle solved in this visit: its Solved card carries Copy replay
      link instead of the top row. */
  solvedId: string;
  screen: RefObject<HTMLDivElement | null>;
  title: RefObject<HTMLHeadingElement | null>;
  onBack: () => void;
  onNext: (puzzle: StandalonePuzzle) => void;
  onSolved: (puzzle: StandalonePuzzle, result: PuzzleResult) => void;
  onRestart: () => void;
}) {
  return (
    <HubShell active="Puzzles" className="puzzle-room-playing">
      <div className="puzzle-arcade puzzle-play-screen" ref={screen}>
        <header className="puzzle-play-top">
          <button
            type="button"
            className="secondary puzzle-icon-button puzzle-back"
            aria-label="Back to Puzzle Room"
            onClick={onBack}
          >
            <ArrowLeft size={20} aria-hidden="true" />
            <span className="puzzle-back-label">Puzzle Room</span>
          </button>
          <div className="puzzle-play-title">
            <h1 ref={title} tabIndex={-1}>
              {PATTERNS[address.pattern]}
            </h1>
            <p className="puzzle-level">Level {address.level}</p>
          </div>
          <HowToPlayButton pattern={address.pattern} />
          {puzzle && solvedId !== identity(puzzle) && (
            <CopyReplayLink puzzle={puzzle} className="puzzle-top-copy" />
          )}
        </header>
        <section
          className="night-rite puzzle-play"
          aria-label="Current puzzle"
          aria-busy={busy}
        >
          {puzzle ? (
            <PuzzlePlayer
              puzzle={puzzle}
              onComplete={(result) => onSolved(puzzle, result)}
              solvedActions={(restart) => (
                <>
                  <div className="puzzle-solved-actions">
                    <button
                      type="button"
                      className={`primary ${next === 'idle' ? '' : 'action-pending'}`}
                      disabled={busy || next !== 'idle'}
                      onClick={() => onNext(puzzle)}
                    >
                      <ActionLabel state={next} sending="Next puzzle">
                        Next puzzle
                        <ArrowRight size={18} aria-hidden="true" />
                      </ActionLabel>
                    </button>
                    <CopyReplayLink puzzle={puzzle} />
                    <button
                      type="button"
                      className="quiet-link"
                      onClick={() => {
                        onRestart();
                        restart();
                      }}
                    >
                      Play again
                    </button>
                    <button
                      type="button"
                      className="quiet-link"
                      onClick={onBack}
                    >
                      Choose another puzzle
                    </button>
                  </div>
                  <div aria-live="polite">
                    {error && <p className="error">{error}</p>}
                    {saveNote && <p className="puzzle-save-note">{saveNote}</p>}
                  </div>
                </>
              )}
            />
          ) : (
            <div className="puzzle-unopened">
              <div aria-live="polite">
                {error ? (
                  <p className="error" role="alert">
                    {error}
                  </p>
                ) : (
                  <p className="puzzle-loading">
                    Finding a solvable puzzle for your chosen difficulty…
                  </p>
                )}
              </div>
              {error && (
                <button type="button" className="primary" onClick={onBack}>
                  Go to the Puzzle Room
                </button>
              )}
            </div>
          )}
        </section>
      </div>
    </HubShell>
  );
}

/** Copies the puzzle's replay link and says so beside the button. */
function CopyReplayLink({
  puzzle,
  className = '',
}: {
  puzzle: StandalonePuzzle;
  className?: string;
}) {
  const [note, setNote] = useState('');
  const [copied, confirmCopied] = useConfirmed();
  return (
    <span className={`puzzle-copy ${className}`}>
      <button
        type="button"
        className="secondary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(puzzleUrl(puzzle).toString());
            setNote('Replay link copied.');
            confirmCopied();
          } catch {
            setNote('Copy this page’s address to share the puzzle.');
          }
        }}
      >
        {copied ? (
          <Check size={18} aria-hidden="true" className="tap-copied" />
        ) : (
          <Link2 size={18} aria-hidden="true" />
        )}
        Copy replay link
      </button>
      <output className="puzzle-copy-note">
        <span key={note} className="tap-note">
          {note}
        </span>
      </output>
    </span>
  );
}
