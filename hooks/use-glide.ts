'use client';
import { useLayoutEffect, useRef, type RefObject } from 'react';
import { catchingUp, EASE, MOTION, prefersReducedMotion } from '@/lib/motion';
import { glideLeft, glideStart } from '@/lib/rite/motion';

type Rest = { x: number; y: number; at: string };
/** Where a piece that a finger carried was let go: its centre, on the screen. */
export type LetGo = { id: string; x: number; y: number };
type GlideOptions = {
  /** An Escape block: a short glide that stops hard, with no lift. */
  slide?: boolean;
  /** A piece moved from one `data-glide-at` to another, with motion on. */
  onGlide?: (id: string, from: string, to: string) => void;
  /** Set as a carried piece is let go, and cleared once its glide has begun. */
  letGoRef?: RefObject<LetGo | null>;
};
type Flight = {
  animation: Animation;
  start: { x: number; y: number };
  element: HTMLElement;
};

/**
 * Glides puzzle pieces from where they were to where they are now (a FLIP:
 * the piece is drawn at its new place, then moved back by a transform that
 * runs out in `MOTION.glide`).
 *
 * Inside `root`, mark each piece with `data-glide` (its identity, which
 * survives a remount, for example `character-2`) and `data-glide-at` (where
 * it stands, for example a cell or a place). A piece glides only when its
 * `data-glide-at` changes, so a re-render, a resize or the server's echo of
 * a move the player already sees never plays it again. A piece that first
 * appears flies in from the element marked `data-glide-from` with the same
 * identity (a picker's icon). A piece let go by a finger (`letGoRef`) glides
 * on from there, also when it goes back to where it was. A piece still gliding
 * when it moves again goes on from where it is. Under Reduce motion, and while the page catches up after
 * being away (`catchingUp()`), pieces change place at once.
 *
 * The glide lifts the piece slightly while it travels, except an Escape block
 * (`slide`), which takes `MOTION.slide` and stops hard; a piece marked
 * `data-glide-ring` pulses a ring out once as it lands. Only transform and opacity
 * move, added to any transform the piece already has (a drag, a lift).
 */
export function useGlide(
  root: RefObject<HTMLElement | null>,
  { slide = false, onGlide, letGoRef }: GlideOptions = {},
) {
  const rests = useRef(new Map<string, Rest>());
  const flights = useRef(new Map<string, Flight>());
  useLayoutEffect(() => {
    const box = root.current;
    if (!box) return;
    const origin = box.getBoundingClientRect();
    const play =
      typeof Element !== 'undefined' &&
      typeof Element.prototype.animate === 'function' &&
      !prefersReducedMotion() &&
      !catchingUp();
    const running = (id: string) => {
      const flight = flights.current.get(id);
      if (!flight || flight.animation.playState !== 'running')
        return { flight: undefined, left: { x: 0, y: 0 } };
      return {
        flight,
        left: glideLeft(
          flight.start,
          flight.animation.effect?.getComputedTiming().progress,
        ),
      };
    };
    const next = new Map<string, Rest>();
    for (const element of box.querySelectorAll<HTMLElement>('[data-glide]')) {
      const id = element.dataset.glide!;
      const at = element.dataset.glideAt ?? '';
      const { flight, left } = running(id);
      const rect = element.getBoundingClientRect();
      // Where it rests, without what is left of its own running glide.
      const own = flight?.element === element ? left : { x: 0, y: 0 };
      const rest = {
        x: rect.left - origin.left - own.x,
        y: rect.top - origin.top - own.y,
        at,
      };
      next.set(id, rest);
      const dropped =
        letGoRef?.current?.id === id ? letGoRef.current : undefined;
      const before = dropped
        ? {
            x: dropped.x - origin.left - rect.width / 2,
            y: dropped.y - origin.top - rect.height / 2,
            at: '',
          }
        : (rests.current.get(id) ?? rests.current.get('from:' + id));
      if (!before || before.at === at || !play) continue;
      if (before.at) onGlide?.(id, before.at, at);
      const start = glideStart(before, rest, dropped ? undefined : left);
      if (Math.abs(start.x) < 1 && Math.abs(start.y) < 1) continue;
      flight?.animation.cancel();
      const options = {
        duration: slide ? MOTION.slide : MOTION.glide,
        easing: slide ? EASE.stop : EASE.inOut,
        composite: 'add' as const,
      };
      const animation = element.animate(
        [
          { transform: `translate(${start.x}px, ${start.y}px)` },
          { transform: 'translate(0px, 0px)' },
        ],
        options,
      );
      if (!slide)
        element.animate(
          [
            { transform: 'scale(1)' },
            { transform: 'scale(1.05)', offset: 0.25 },
            { transform: 'scale(1.05)', offset: 0.75 },
            { transform: 'scale(1)' },
          ],
          { ...options, easing: 'linear' },
        );
      element.dataset.gliding = '';
      flights.current.set(id, { animation, start, element });
      const settle = () => {
        if (flights.current.get(id)?.animation !== animation) return;
        flights.current.delete(id);
        delete element.dataset.gliding;
      };
      animation.oncancel = settle;
      animation.onfinish = () => {
        settle();
        if (!('glideRing' in element.dataset)) return;
        // A ring pulses out from the slot the piece landed in.
        const ring = document.createElement('i');
        ring.className = 'glide-ring';
        ring.setAttribute('aria-hidden', 'true');
        element.appendChild(ring);
        ring.animate(
          [
            { opacity: 0.9, transform: 'scale(0.85)' },
            { opacity: 0, transform: 'scale(1.45)' },
          ],
          { duration: MOTION.glideRing, easing: EASE.out },
        ).onfinish = () => ring.remove();
      };
    }
    for (const element of box.querySelectorAll<HTMLElement>(
      '[data-glide-from]',
    )) {
      const rect = element.getBoundingClientRect();
      next.set('from:' + element.dataset.glideFrom, {
        x: rect.left - origin.left,
        y: rect.top - origin.top,
        at: '',
      });
    }
    rests.current = next;
    if (letGoRef?.current && next.has(letGoRef.current.id))
      letGoRef.current = null;
  });
}

const outlined = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();

/**
 * Feedback for a refused move, the same whether the app or the server
 * refused it: the pressed piece nudges a few pixels toward what blocked it
 * and back in `MOTION.nudge` (toward `direction` when only the board's edge
 * or the piece's axis stopped it, in place when nothing on the board did),
 * and the blocker is outlined for `MOTION.blockerOutline`
 * (`[data-refused-by]`). Under Reduce motion only the outline shows. Pass
 * only a blocker the player's own board shows.
 */
export function refuse({
  piece,
  blocker,
  direction,
}: {
  piece?: Element | null;
  blocker?: Element | null;
  direction?: { dx: number; dy: number };
}) {
  if (blocker instanceof HTMLElement) {
    clearTimeout(outlined.get(blocker));
    delete blocker.dataset.refusedBy;
    void blocker.offsetWidth;
    blocker.dataset.refusedBy = '';
    outlined.set(
      blocker,
      setTimeout(() => {
        delete blocker.dataset.refusedBy;
        outlined.delete(blocker);
      }, MOTION.blockerOutline),
    );
  }
  if (
    !(piece instanceof HTMLElement) ||
    typeof piece.animate !== 'function' ||
    prefersReducedMotion()
  )
    return;
  let dx = direction?.dx ?? 0,
    dy = direction?.dy ?? 0;
  if (blocker) {
    const a = piece.getBoundingClientRect(),
      b = blocker.getBoundingClientRect();
    dx = b.left + b.width / 2 - (a.left + a.width / 2);
    dy = b.top + b.height / 2 - (a.top + a.height / 2);
  }
  const length = Math.hypot(dx, dy);
  const timing = {
    duration: MOTION.nudge,
    easing: EASE.out,
    composite: 'add' as const,
  };
  // For a piece whose picture is drawn apart from it and follows it.
  piece.dispatchEvent(new CustomEvent('piece-nudge', { bubbles: true }));
  if (!length) {
    // Nothing on the board is in the way: a small shake in place.
    piece.animate(
      [
        { transform: 'translateX(0px)' },
        { transform: 'translateX(-3px)', offset: 0.25 },
        { transform: 'translateX(3px)', offset: 0.75 },
        { transform: 'translateX(0px)' },
      ],
      timing,
    );
    return;
  }
  const x = (dx / length) * 6,
    y = (dy / length) * 6;
  piece.animate(
    [
      { transform: 'translate(0px, 0px)' },
      { transform: `translate(${x}px, ${y}px)`, offset: 0.4 },
      { transform: 'translate(0px, 0px)' },
    ],
    timing,
  );
}

/**
 * A refused pour inside `root`: the source vial nudges toward the vial that
 * cannot take it, and that vial is outlined.
 */
export function refusePour(root: Element | null, from: string, to: string) {
  const vial = (id: string) =>
    root?.querySelector(`[data-vial="${CSS.escape(id)}"]`);
  refuse({ piece: vial(from), blocker: vial(to) });
}
