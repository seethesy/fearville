'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { Play } from 'lucide-react';
import { SoundControls } from '@/components/sound-controls';
import { clockText } from '@/lib/puzzles/clock';
import type { LineView } from '@/lib/puzzles/line';

/** One plate in the place of the puzzle, the moon over it. */
function Cover({ title, children }: { title: string; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="puzzle-cover">
      <div className="puzzle-cover-plate">
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
        {children}
      </div>
    </div>
  );
}

/** The pause screen: nothing of the puzzle is on the page while it shows. */
export function PauseScreen({
  active,
  onResume,
  onLeave,
  saver,
  concede,
}: {
  /** The time played, in milliseconds. */
  active: number;
  onResume: () => void;
  onLeave: () => void;
  /** Keeps the puzzle among the saved ones. */
  saver?: ReactNode;
  /** Gives the puzzle up, once the player has said so again. */
  concede?: ReactNode;
}) {
  return (
    <Cover title="Paused">
      <p className="puzzle-cover-time figure">{clockText(active)}</p>
      <div className="puzzle-cover-sound">
        <SoundControls />
      </div>
      <button type="button" className="primary" onClick={onResume}>
        <Play size={20} aria-hidden="true" />
        Resume
      </button>
      {saver}
      <button type="button" className="secondary" onClick={onLeave}>
        Save and leave
      </button>
      {concede}
    </Cover>
  );
}

const OVER = {
  elsewhere: {
    title: 'Open somewhere else',
    text: 'You opened this puzzle on another page or device, and it goes on there.',
    again: 'Play it here',
  },
  gone: {
    title: 'Puzzle gone',
    text: 'This puzzle is no longer kept.',
    again: 'Start it again',
  },
  differs: {
    title: 'Out of step',
    text: 'This puzzle goes on from the last move the server has.',
    again: 'Go on',
  },
} as const;
/** In place of a puzzle that this page cannot go on with. */
export function PuzzleOver({
  why,
  busy,
  error,
  onAgain,
  onLeave,
}: {
  why: NonNullable<LineView['over']>;
  busy: boolean;
  error: string;
  onAgain: () => void;
  onLeave: () => void;
}) {
  const { title, text, again } = OVER[why];
  return (
    <Cover title={title}>
      <p>{text}</p>
      <button
        type="button"
        className="primary"
        disabled={busy}
        onClick={onAgain}
      >
        {again}
      </button>
      <button type="button" className="secondary" onClick={onLeave}>
        Go to the Puzzle Room
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </Cover>
  );
}
