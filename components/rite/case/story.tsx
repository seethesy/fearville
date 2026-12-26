'use client';
import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { SpriteArt } from '../art/painted';
import { KILLING } from '@/lib/rite/grid/vocabulary';

/** What has happened, before the first case and in How to play. */
export const CASE_STORY =
  'There’s been a killing in Fearville, and you’re the new town detective. Everyone on the street, even the old detective, swears they were busy somewhere else. Check each alibi against the clues, put every suspect where they really were, and see who’s left standing at the scene of the crime.';

/** localStorage: this device has shown the story. */
export const STORY_SEEN_KEY = 'fearville-case-story';

function seen() {
  try {
    return localStorage.getItem(STORY_SEEN_KEY) !== null;
  } catch {
    // Without storage it would come back with every case.
    return true;
  }
}
/**
 * Whether the story still has to be told on this device before a case, and
 * what ends it. `wanted` says that a case is about to open.
 */
export function useCaseStory(wanted: boolean) {
  const [telling, setTelling] = useState(() => wanted && !seen());
  return [
    telling,
    () => {
      setTelling(false);
      try {
        localStorage.setItem(STORY_SEEN_KEY, 'seen');
      } catch {
        /* It is told again next time. */
      }
    },
  ] as const;
}

const STILL = new Set(['Tab', 'Shift', 'Control', 'Alt', 'Meta']);

/** The story in the place of the board. A tap on it or a key ends it. */
export function CaseStory({ onStart }: { onStart: () => void }) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const story = useRef<HTMLElement>(null);
  const pressed = useEffectEvent((event: KeyboardEvent) => {
    // Not a key that is held down since before, or meant for another part.
    if (event.repeat || STILL.has(event.key)) return;
    const { target } = event;
    if (target !== document.body && !story.current?.contains(target as Node))
      return;
    event.preventDefault();
    onStart();
  });
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    const key = (event: KeyboardEvent) => pressed(event);
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  return (
    /* The button inside is for the keyboard; a tap anywhere does the same. */
    /* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */
    <section
      className="case-story"
      aria-labelledby={id}
      ref={story}
      onClick={onStart}
    >
      <SpriteArt name={`sphinx/activity-${KILLING}`} />
      <h2 id={id} ref={heading} tabIndex={-1}>
        Crack the Case
      </h2>
      <p>{CASE_STORY}</p>
      <button type="button" className="primary">
        Start the case
      </button>
    </section>
  );
}
