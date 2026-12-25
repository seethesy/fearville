'use client';
import { useEffect, useId, useRef } from 'react';
import type { RitePuzzleView } from '@/lib/rite/view';
import { InlineFeedback } from '@/components/feedback/inline';
import { useSolvedMoment } from '@/components/rite/solved-moment';
import { useEscapeEnding } from '@/components/rite/escape-ending';

/**
 * How a vigil's solved puzzle is playing out on this device. `rite` names
 * the vigil (its table, Rite and squad), or is empty where the viewer is in
 * none. Every device that shows the puzzle plays the moment once when it is
 * solved; a load or reconnect into a solved puzzle does not. Escape Fearville
 * has its own ending in place of the shared solved moment.
 */
export function useVigilSolve(own: RitePuzzleView | null, rite: string) {
  const key = own?.phase === 'done' && rite ? `rite-solved:${rite}` : null;
  const escape = own?.type === 'board';
  const solving = useSolvedMoment(escape ? null : key);
  const ending = useEscapeEnding(escape ? key : null, own?.blocks);
  return { solving, ...ending };
}

/** A solved vigil's result, above its board: the Solved card and the rating. */
export function VigilResult({
  own,
  rite,
  solving,
  ending,
  live,
}: {
  own: RitePuzzleView;
  /** Names the solved puzzle for its rating. */
  rite: string;
  solving: boolean;
  /** Escape Fearville's ending is still playing: the result waits, unseen. */
  ending: boolean;
  /** An ending has just played here. */
  live: boolean;
}) {
  const heading = useId();
  const card = useRef<HTMLElement>(null);
  // The board went still under the player's hands: focus moves to the result,
  // so it is read out, unless the player is busy elsewhere on the page.
  useEffect(() => {
    const section = card.current;
    const focused = document.activeElement;
    if (!live || !section) return;
    if (
      focused &&
      focused !== document.body &&
      !section.closest('.night-rite')?.contains(focused)
    )
      return;
    section.scrollIntoView?.({ block: 'nearest' });
    section.querySelector<HTMLElement>('h3')?.focus({ preventScroll: true });
  }, [live]);
  return (
    <div
      className="rite-result"
      data-waiting={ending || undefined}
      data-rising={live || undefined}
    >
      <section
        className="rite-solved"
        aria-labelledby={heading}
        data-solving={solving || undefined}
        ref={card}
      >
        <h3 id={heading} tabIndex={-1}>
          Solved
        </h3>
        <p>Your vigil’s puzzle is complete.</p>
      </section>
      {/* Rate this puzzle (sampled, dismissible). */}
      <InlineFeedback
        context="puzzle"
        subject={own.type}
        occasion={`rite:${rite}:${own.type}`}
      />
    </div>
  );
}
