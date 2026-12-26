'use client';
import { useEffect, useState } from 'react';
import { Pause } from 'lucide-react';
import { clockText } from '@/lib/puzzles/clock';
import type { LineView } from '@/lib/puzzles/line';

/** The time played, as this page reads it now. */
const reading = ({ active, at, running }: LineView) =>
  active + (running ? Math.max(0, Date.now() - at) : 0);

/** The running clock, which is also the button that pauses. */
export function PuzzleClock({
  view,
  disabled,
  onPause,
}: {
  view: LineView;
  disabled: boolean;
  onPause: () => void;
}) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!view.running) return;
    // Wakes just after each full second of the clock.
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      timer = setTimeout(
        () => {
          tick((n) => n + 1);
          next();
        },
        1005 - (reading(view) % 1000),
      );
    };
    next();
    return () => clearTimeout(timer);
  }, [view]);
  return (
    <button
      type="button"
      className="puzzle-clock"
      disabled={disabled}
      onClick={onPause}
    >
      <Pause size={20} aria-hidden="true" />
      <span className="sr-only">Pause </span>
      <span className="figure">{clockText(reading(view))}</span>
    </button>
  );
}
