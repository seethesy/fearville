'use client';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { GATE } from '@/components/scene';
import { MOTION, prefersReducedMotion } from '@/lib/motion';

const swing = (way: 1 | -1): Keyframe[] => [
  { transform: 'none', easing: 'ease-out' },
  {
    transform: `rotateY(${-2.5 * way}deg)`,
    offset: 0.1,
    easing: 'cubic-bezier(.45,.05,.3,1)',
  },
  {
    transform: `rotateY(${77 * way}deg)`,
    offset: 0.47,
    easing: 'ease-in-out',
  },
  { transform: `rotateY(${74 * way}deg)`, offset: 0.54 },
  { transform: `rotateY(${75 * way}deg)`, offset: 0.8 },
  { transform: `rotateY(${75 * way}deg)` },
];
const LIGHT: Keyframe[] = [
  { opacity: 0 },
  { opacity: 1, offset: 0.08 },
  { opacity: 0.75, offset: 0.3 },
  { opacity: 0.9, offset: 0.5 },
  { opacity: 0.9 },
];
const WALK: Keyframe[] = [
  { transform: 'none' },
  { transform: 'none', offset: 0.34, easing: 'cubic-bezier(.5,0,.75,.5)' },
  { transform: 'scale(3)', offset: 0.74 },
  { transform: 'scale(3)' },
];
const PAGE: Keyframe[] = [
  { opacity: 1 },
  { opacity: 0, offset: 0.11 },
  { opacity: 0 },
];
const NIGHT: Keyframe[] = [
  { opacity: 0 },
  { opacity: 0, offset: 0.55 },
  { opacity: 1, offset: 0.73 },
  { opacity: 1 },
];

/** Starts the opening on the page that is on screen. */
function start(night: HTMLElement) {
  const scene = document.querySelector<HTMLElement>(GATE.scene);
  const page = scene?.parentElement;
  const moves: Animation[] = [];
  const run = (el: Element | null | undefined, frames: Keyframe[]) => {
    if (el)
      moves.push(
        el.animate(frames, { duration: MOTION.gate, fill: 'forwards' }),
      );
  };
  run(scene, WALK);
  run(scene?.querySelector(GATE.left), swing(1));
  run(scene?.querySelector(GATE.right), swing(-1));
  run(scene?.querySelector(GATE.light), LIGHT);
  for (const part of page?.children ?? []) if (part !== scene) run(part, PAGE);
  run(night, NIGHT);
  return moves;
}

/** Resolves once the last move, which every opening has, stops running. */
const ended = (moves: Animation[]) =>
  new Promise<void>((resolve) => {
    moves[moves.length - 1].onfinish = () => resolve();
  });

/**
 * The town gate as the way into a table. `walkIn(request)` opens it while the
 * request runs and resolves when both are through, so the caller can move on
 * to the table. A tap or a key goes straight to the end. When the request is
 * refused the gate swings shut again and the refusal is thrown. Reduce motion
 * leaves the picture alone and waits for the request only. Put `night` in the
 * page.
 */
export function useGateWalk(): {
  walkIn: (request: () => Promise<unknown>) => Promise<void>;
  /** Closed at once, with nothing playing: for a page brought back whole. */
  shut: () => void;
  night: ReactNode;
} {
  const night = useRef<HTMLDivElement>(null);
  const moves = useRef<Animation[]>([]);
  const [waiting, setWaiting] = useState(false);

  const shut = useCallback(() => {
    for (const move of moves.current) move.cancel();
    moves.current = [];
    if (night.current) night.current.hidden = true;
    delete document.documentElement.dataset.gateOpen;
    setWaiting(false);
  }, []);
  useEffect(() => shut, [shut]);

  const walkIn = useCallback(
    async (request: () => Promise<unknown>) => {
      if (prefersReducedMotion() || !night.current) {
        await request();
        return;
      }
      window.scrollTo(0, 0);
      night.current.hidden = false;
      document.documentElement.dataset.gateOpen = '';
      const now = start(night.current);
      moves.current = now;
      const through = ended(now).then(() => {
        if (moves.current === now) setWaiting(true);
      });
      try {
        await Promise.all([request(), through]);
      } catch (e) {
        if (moves.current === now) {
          setWaiting(false);
          // One that has not moved yet would run backwards from its end.
          if (now.every((move) => Number(move.currentTime) > 0)) {
            for (const move of now) {
              move.playbackRate = 4;
              move.reverse();
            }
            await ended(now);
          }
          shut();
        }
        throw e;
      }
    },
    [shut],
  );

  const skip = useCallback(() => {
    for (const move of moves.current)
      if (move.playState === 'running' && move.playbackRate > 0) move.finish();
  }, []);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (!moves.current.length) return;
      event.preventDefault();
      event.stopPropagation();
      skip();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [skip]);

  return {
    walkIn,
    shut,
    night: createPortal(
      <div ref={night} className="gate-night" hidden onPointerDown={skip}>
        <output>{waiting && <span>Opening the gates…</span>}</output>
      </div>,
      document.body,
    ),
  };
}
