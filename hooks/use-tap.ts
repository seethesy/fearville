'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { MOTION, prefersReducedMotion } from '@/lib/motion';

/** How long Done shows before the screen moves on: none under Reduce motion. */
export function doneHold(reduced: boolean) {
  return reduced ? 0 : MOTION.done;
}

/**
 * Done on a button that waited for the server. `finish()` shows Done for a
 * moment and resolves when the screen may move on; under Reduce motion it
 * resolves at once and Done never shows, so nothing waits.
 */
export function useDone(): [boolean, () => Promise<void>] {
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const finish = useCallback(() => {
    const hold = doneHold(prefersReducedMotion());
    if (!hold) return Promise.resolve();
    setDone(true);
    return new Promise<void>((resolve) => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        setDone(false);
        resolve();
      }, hold);
    });
  }, []);
  return [done, finish];
}

/**
 * A confirmation shown in place for `ms` (Copy's check): `confirm()` turns it
 * on and it turns itself off again.
 */
export function useConfirmed(ms = 1500): [boolean, () => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!on) return;
    const off = setTimeout(() => setOn(false), ms);
    return () => clearTimeout(off);
  }, [on, ms]);
  const confirm = useCallback(() => setOn(true), []);
  return [on, confirm];
}

/**
 * A row's panel that opens and closes smoothly. `open` is the open row (a
 * boolean, or the id of the one open row; falsy when none). `shown` stays
 * on the row that is closing while its panel fades out, and `closing` marks
 * that fade: give the panel `.tap-expand`, plus `.is-closing` while closing.
 * Under Reduce motion the panel leaves at once.
 */
export function useExpand<T>(open: T): { shown: T; closing: boolean } {
  const [previous, setPrevious] = useState(open);
  const [leaving, setLeaving] = useState<T | null>(null);
  if (!Object.is(previous, open)) {
    setPrevious(open);
    setLeaving(!open && previous && !prefersReducedMotion() ? previous : null);
  }
  useEffect(() => {
    if (!leaving) return;
    const gone = setTimeout(() => setLeaving(null), MOTION.quick);
    return () => clearTimeout(gone);
  }, [leaving]);
  const closing = !open && !!leaving;
  return { shown: closing ? (leaving as T) : open, closing };
}
