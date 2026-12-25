'use client';
import { useEffect } from 'react';
import { useMoment, useReducedMotion } from '@/hooks/use-motion';
import { MOTION } from '@/lib/motion';
import { playSound } from '@/components/hub/sound';

/**
 * Whether a puzzle's solved moment is playing: the board dims, two rings
 * burst from its centre, its controls fade out and the Solved card rises in
 * (app/styles/motion.css). `key` names the solve, or is null while the
 * puzzle is unsolved; it plays once per key on a device, never on a load,
 * reload or reconnect into a solved puzzle, and never under Reduce motion.
 * Pass `ready` false while the move that solved it still plays.
 * Its sound plays as it starts, once per solve, under Reduce motion too.
 */
export function useSolvedMoment(key: string | null, ready = true) {
  const reduced = useReducedMotion();
  const [playing, end] = useMoment(key, ready);
  const solving = !!playing && playing === key && !reduced;
  useEffect(() => {
    if (playing && playing === key) playSound('puzzle.solved', playing);
  }, [playing, key]);
  useEffect(() => {
    if (!playing) return;
    if (playing !== key || reduced) {
      end();
      return;
    }
    const timer = setTimeout(end, MOTION.solved);
    return () => clearTimeout(timer);
  }, [playing, key, reduced, end]);
  return solving;
}

/** The two rings of a solved moment, drawn over the board's centre. */
export function SolvedBurst() {
  return (
    <span className="solved-burst" aria-hidden="true">
      <i />
      <i />
    </span>
  );
}
