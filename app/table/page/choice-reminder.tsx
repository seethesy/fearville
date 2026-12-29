'use client';
import { useEffect, useRef } from 'react';
import { catchingUp } from '@/lib/motion';
import { haptic } from '@/lib/native/bridge';
import {
  CHOICE_QUESTION,
  TONIGHT_CARD,
  onScreen,
  watchChoice,
  type ChoiceWatch,
} from './choice-buzz.ts';

/** How often the page is looked at while a choice waits. */
const LOOK_MS = 500;

/**
 * Buzzes the player's phone while their night choice waits off their screen
 * (`watchChoice`). `choice` names the waiting choice, null while none waits.
 * It sits at the root of the table, so it goes on behind any tab or overlay.
 */
export function ChoiceReminder({ choice }: { choice: string | null }) {
  const watch = useRef<ChoiceWatch | null>(null);
  const loaded = useRef(false);
  useEffect(() => {
    const opened = loaded.current && !catchingUp();
    const look = () => {
      const next = watchChoice(watch.current, {
        choice,
        seen: [TONIGHT_CARD, CHOICE_QUESTION].some((part) =>
          onScreen(document.querySelector(part)),
        ),
        opened,
        at: performance.now(),
      });
      watch.current = next.watch;
      if (next.buzz) haptic(next.buzz);
    };
    look();
    loaded.current = true;
    if (choice === null) return;
    const timer = setInterval(look, LOOK_MS);
    return () => clearInterval(timer);
  }, [choice]);
  return null;
}
