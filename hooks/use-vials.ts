'use client';
import { useState, type RefObject } from 'react';
import {
  LOCKED_VIAL_REASON,
  lockNotice,
  sameShelves,
  tapVial,
} from '@/lib/rite/vials';
import type { Vial } from '@/lib/rite/types';
import { refuse, refusePour } from './use-glide';

/**
 * Picking a vial and pouring it, the same in the Night Rite and the Puzzle
 * Room. A tap that the shelves refuse shows where at once: a locked vial
 * nudges in place and `onLocked` gives the reason, and a refused pour nudges
 * the source toward the vial that cannot take it.
 */
export function useVialTaps({
  vials,
  shelves,
  onLocked,
  onPour,
}: {
  vials: Vial[];
  /** Holds the vials, each marked `data-vial`. */
  shelves: RefObject<HTMLElement | null>;
  onLocked: (reason: string) => void;
  /** `after` is the shelves after the pour, or null when they refuse it. */
  onPour: (from: string, to: string, after: Vial[] | null) => void;
}) {
  const [from, setFrom] = useState('');
  return {
    from,
    clear: () => setFrom(''),
    tap: (vial: Vial) => {
      const result = tapVial(vials, from, vial);
      if (result.kind === 'locked') {
        refuse({
          piece: shelves.current?.querySelector(
            `[data-vial="${CSS.escape(vial.id)}"]`,
          ),
        });
        onLocked(LOCKED_VIAL_REASON);
        return;
      }
      setFrom(result.kind === 'pick' ? vial.id : '');
      if (result.kind !== 'pour') return;
      if (!result.after) refusePour(shelves.current, from, vial.id);
      onPour(from, vial.id, result.after);
    },
  };
}

/**
 * The words for a polite live region when the shelves this device shows gain
 * a locked vial. Vials already locked when the shelves open say nothing, and
 * the next change to the shelves clears the words. While `waiting`, the
 * shelves may show a move the server has not answered yet, so nothing is said.
 */
export function useLockNotice(vials: Vial[], waiting: boolean) {
  const [seen, setSeen] = useState(vials);
  const [notice, setNotice] = useState('');
  if (!waiting && !sameShelves(seen, vials)) {
    setSeen(vials);
    setNotice(lockNotice(seen, vials));
  }
  return notice;
}
