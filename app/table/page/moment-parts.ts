'use client';
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { playSound, type SoundHandle } from '@/components/hub/sound';
import type { SoundCall } from './sound-keys.ts';

/** Typing in a field goes on under a moment, so its keys never skip one. */
const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.matches('input, textarea, select'));

/** Any key skips a moment, and never reaches the page or a dialog under it. */
export function useSkipKey(skip: () => void) {
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      // The held-down key that started the change of phase is no skip.
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey)
        return;
      if (['Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(event.key))
        return;
      if (event.key !== 'Escape' && typing(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      skip();
    };
    window.addEventListener('keydown', press, true);
    return () => window.removeEventListener('keydown', press, true);
  }, [skip]);
}

/**
 * The sound of a moment, on the table's speaker: it starts as the moment
 * does, once for its event, and plays on under Reduce motion, where the
 * moment shows still or not at all. Returns the skip: a tap or a key stops
 * every sound the moment started (and any still to come) with a short fade.
 * Call it before the moment's own layout work, so that never holds the sound
 * back.
 */
export function useMomentSound(
  speaker: boolean,
  sounds: () => (SoundCall & { at: number })[],
) {
  const handles = useRef<SoundHandle[]>([]);
  const timers = useRef<number[]>([]);
  const list = useRef(sounds);
  useLayoutEffect(() => {
    if (!speaker) return;
    const playing = handles.current;
    for (const { event, occurrence, at } of list.current())
      if (at <= 0) playing.push(playSound(event, occurrence));
      else
        timers.current.push(
          window.setTimeout(
            () => playing.push(playSound(event, occurrence)),
            at,
          ),
        );
    const pending = timers.current;
    return () => {
      pending.forEach((t) => window.clearTimeout(t));
      pending.length = 0;
    };
  }, [speaker]);
  return useCallback(() => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current.length = 0;
    for (const handle of handles.current.splice(0)) handle.stop();
  }, []);
}
