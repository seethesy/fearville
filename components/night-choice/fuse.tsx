'use client';
import { useEffect, useRef } from 'react';
import { useReducedMotion } from '@/hooks/use-motion';

export type ChoiceClock = {
  /** Whole seconds left. */
  seconds: number;
  /** The share of the time still left, from 1 down to 0. */
  share: number;
  /** The last 20 seconds. */
  urgent: boolean;
  /** The time the share is of, in ms. */
  total: number;
};

/** The moving parts and how far each travels, as a share of the fuse. The
 * rope is uncovered from the right without sliding, and the spark rides its
 * end. */
const PARTS = [
  ['.fuse-burnt', -100],
  ['.fuse-rope', 100],
  ['.fuse-spark', -100],
] as const;

/** How far the page's clock and the fuse may differ before it is set right. */
const SLACK = 700;

/**
 * The night choice's timer, drawn as a fuse that burns down in one steady
 * movement over the whole time. Where it stands comes from the server's time,
 * so a reload or a late arrival finds it burnt just as far. With less motion
 * it shortens once a second and rests in between. The time in figures is
 * always beside it.
 */
export function Fuse({ clock }: { clock: ChoiceClock }) {
  const fuse = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const { share, total } = clock;
  useEffect(() => {
    const parts = PARTS.map(([name, to]) => {
      const el = fuse.current!.querySelector<HTMLElement>(name)!;
      return el.animate(
        [{ transform: 'none' }, { transform: `translateX(${to}%)` }],
        { duration: total, fill: 'both' },
      );
    });
    for (const part of parts) {
      part.id = 'fuse';
      part.pause();
    }
    return () => {
      for (const part of parts) part.cancel();
    };
  }, [total]);
  useEffect(() => {
    const burnt = (1 - share) * total;
    for (const [name] of PARTS) {
      const el = fuse.current!.querySelector<HTMLElement>(name)!;
      const part = el.getAnimations().find((a) => a.id === 'fuse');
      if (!part) continue;
      const at = Number(part.currentTime ?? 0);
      const paused = part.playState === 'paused';
      if (reduced || paused || Math.abs(at - burnt) > SLACK)
        part.currentTime = burnt;
      if (reduced) part.pause();
      else if (paused) part.play();
    }
  }, [share, total, reduced]);
  return (
    <div
      ref={fuse}
      className="fuse"
      data-urgent={clock.urgent || undefined}
      aria-hidden="true"
    >
      <span className="fuse-tube">
        <span className="fuse-burnt">
          <span className="fuse-rope" />
        </span>
      </span>
      <span className="fuse-spark" />
    </div>
  );
}
