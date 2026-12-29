'use client';
import { useRef, useState, type RefObject } from 'react';
import { pour, type Pour } from '@/lib/rite/lab';
import {
  LOCKED_VIAL_REASON,
  lockNotice,
  pourNotice,
  REFUSED_POUR_REASON,
  sameShelves,
  tapVial,
} from '@/lib/rite/vials';
import type { Vial } from '@/lib/rite/types';
import { useSpoken } from '@/components/rite/spoken';
import { refuse, refusePour } from './use-glide';

/**
 * Picking a vial and pouring it, the same in the Night Rite and the Puzzle
 * Room. A tap that the shelves refuse shows where at once: a locked vial
 * nudges in place, a refused pour nudges the source toward the vial that
 * cannot take it, and `onRefused` gives the reason. `takePour` hands the last
 * pour to the shelves once, so only the device that made it sounds it.
 */
export function useVialTaps({
  vials,
  shelves,
  onPicked,
  onRefused,
  onPour,
}: {
  vials: Vial[];
  /** Holds the vials, each marked `data-vial`. */
  shelves: RefObject<HTMLElement | null>;
  /** A tap picked a vial or put it back, so an earlier reason is past. */
  onPicked?: () => void;
  onRefused: (reason: string) => void;
  /** `after` is the shelves after the pour. */
  onPour: (pour: Pour, after: Vial[]) => void;
}) {
  const [from, setFrom] = useState('');
  const made = useRef<Pour | null>(null);
  return {
    from,
    takePour: () => {
      const pour = made.current;
      made.current = null;
      return pour;
    },
    clear: () => setFrom(''),
    tap: (vial: Vial) => {
      const result = tapVial(vials, from, vial);
      if (result.kind === 'locked') {
        refuse({
          piece: shelves.current?.querySelector(
            `[data-vial="${CSS.escape(vial.id)}"]`,
          ),
        });
        onRefused(LOCKED_VIAL_REASON);
        return;
      }
      setFrom(result.kind === 'pick' ? vial.id : '');
      if (result.kind !== 'pour') {
        onPicked?.();
        return;
      }
      if (!result.after) {
        refusePour(shelves.current, from, vial.id);
        onRefused(REFUSED_POUR_REASON);
        return;
      }
      made.current = { from, to: vial.id };
      onPour(made.current, result.after);
    },
  };
}

/**
 * What a screen reader hears in a vigil when the shelves this device shows
 * change: this member's own pour once the server has it (`own` names it as it
 * is made), and a vial that anyone's pour locked. Vials already locked when
 * the shelves open say nothing, and the next change to the shelves clears the
 * words. While `waiting`, the shelves may show a move the server has not
 * answered yet, so nothing is said.
 */
export function useShelfNotice(vials: Vial[], waiting: boolean) {
  const [seen, setSeen] = useState(vials);
  const [mine, own] = useState<Pour | null>(null);
  const { said, say } = useSpoken();
  if (!waiting && !sameShelves(seen, vials)) {
    const after = mine && pour(seen, mine);
    setSeen(vials);
    own(null);
    say(
      after && sameShelves(after, vials)
        ? pourNotice(mine, seen, vials)
        : lockNotice(seen, vials),
    );
  }
  return { said, own };
}
