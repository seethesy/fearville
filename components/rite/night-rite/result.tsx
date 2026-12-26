'use client';
import { useEffect, useId, useRef, useState } from 'react';
import type { Vial } from '@/lib/rite/types';
import { culpritLine } from '@/lib/rite/placing';
import { sameShelves } from '@/lib/rite/vials';
import type { RitePuzzleView } from '@/lib/rite/view';
import { InlineFeedback } from '@/components/feedback/inline';
import { useSolvedMoment } from '@/components/rite/solved-moment';
import { useEscapeEnding } from '@/components/rite/escape-ending';

/**
 * How a vigil's solved puzzle is playing out on this device. `rite` names
 * the vigil (its table, Rite and squad), or is empty where the viewer is in
 * none. Every device that shows the puzzle plays the moment once when it is
 * solved; a load or reconnect into a solved puzzle does not. Escape Fearville
 * has its own ending in place of the shared solved moment. The laboratory's
 * last pour plays to its end first: `onRest` takes its vials as they come to
 * rest, and `done` says that the puzzle shows as solved.
 */
export function useVigilSolve(own: RitePuzzleView | null, rite: string) {
  const [rested, onRest] = useState<Vial[]>();
  const settled =
    own?.type !== 'lab' || (!!rested && sameShelves(rested, own.vials ?? []));
  const done = own?.phase === 'done' && settled;
  const key = done && rite ? `rite-solved:${rite}` : null;
  const escape = own?.type === 'board';
  const solving = useSolvedMoment(escape ? null : key, settled);
  const ending = useEscapeEnding(escape ? key : null, own?.blocks);
  return { done, onRest, solving, ...ending };
}

/** A solved vigil's result: the Solved card and the rating. */
export function VigilResult({
  own,
  rite,
  solving,
  live,
}: {
  own: RitePuzzleView;
  /** Names the solved puzzle for its rating. */
  rite: string;
  solving: boolean;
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
    <div className="rite-result" data-rising={live || undefined}>
      <section
        className="rite-solved"
        aria-labelledby={heading}
        data-solving={solving || undefined}
        ref={card}
      >
        <h3 id={heading} tabIndex={-1}>
          Solved
        </h3>
        {own.culprit && <p>{culpritLine(own.culprit)}</p>}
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
