'use client';
/* oxlint-disable next/no-img-element -- Local drawn art. */
import { useState, type RefObject } from 'react';
import { Bookmark } from 'lucide-react';
import type { SavedPuzzle } from '@/lib/puzzles/types';
import { GAME_NAMES } from '@/lib/puzzles/games';

const stateOf = ({ available, solved }: SavedPuzzle) =>
  !available ? 'Unavailable' : solved ? 'Solved' : 'Unsolved';

/** The Saved tab: the puzzles the player keeps, newest first. */
export function SavedTab({
  saved,
  busy,
  error,
  left,
  back,
  onPlay,
  onRemove,
}: {
  /** Undefined until the server has answered. */
  saved: SavedPuzzle[] | undefined;
  busy: boolean;
  error: string;
  /** The saved puzzle just left; `back` is its button. */
  left?: string;
  back: RefObject<HTMLButtonElement | null>;
  onPlay: (save: string) => void;
  /** Whether it is gone. */
  onRemove: (save: string) => Promise<boolean>;
}) {
  const [removing, setRemoving] = useState('');
  return (
    <div className="puzzle-saved">
      <div aria-live="polite">
        {error && <p className="error">{error}</p>}
        {saved?.length === 0 && (
          <p className="puzzle-saved-none">Puzzles you save appear here.</p>
        )}
      </div>
      {!!saved?.length && (
        <ul>
          {saved.map((puzzle) => {
            const { id, pattern, level, available } = puzzle;
            return (
              <li key={id} className="panel" data-off={!available || undefined}>
                <button
                  type="button"
                  className="puzzle-saved-open"
                  aria-label={`${GAME_NAMES[pattern]}, level ${level}, ${stateOf(puzzle).toLowerCase()}`}
                  ref={id === left ? back : undefined}
                  disabled={busy || !available}
                  onClick={() => onPlay(id)}
                >
                  <img
                    src={`/puzzle-room/${pattern}-small.webp`}
                    alt=""
                    width={330}
                    height={220}
                    draggable={false}
                  />
                  <span>
                    <b>{GAME_NAMES[pattern]}</b>
                    <small>
                      Level {level} · {stateOf(puzzle)}
                    </small>
                  </span>
                </button>
                <button
                  type="button"
                  className="puzzle-saved-remove"
                  aria-label={`Remove ${GAME_NAMES[pattern]}, level ${level}`}
                  disabled={removing === id}
                  onClick={async (event) => {
                    // Its row goes: the focus stays in the list.
                    const row = event.currentTarget.closest('li');
                    const near =
                      row?.nextElementSibling ?? row?.previousElementSibling;
                    setRemoving(id);
                    const gone = await onRemove(id);
                    setRemoving('');
                    if (gone)
                      near
                        ?.querySelector<HTMLElement>('.puzzle-saved-remove')
                        ?.focus();
                  }}
                >
                  <Bookmark size={24} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
