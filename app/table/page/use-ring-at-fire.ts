'use client';
import { useLayoutEffect, type RefObject } from 'react';

/** How far down its picture the square's fire burns (app/styles/scenes.css). */
const FIRE = 262;
/** The picture grows to this many times its size at most. */
const MOST = 2.2;
/** The ring moves down by this much at most. */
const LOWEST = 96;

/**
 * Where the ring and the fire meet: a ring whose middle is above the fire
 * moves down to it (`drop`), and one whose middle is below it enlarges the
 * picture until the fire is there (`fire`, 0 to leave it).
 */
export function ringAtFire(middle: number, screenWidth: number) {
  const unit = Math.max(
    Math.min(screenWidth / 390, 1.5),
    (screenWidth + 240) / 1170,
  );
  const fire = FIRE * unit;
  if (middle <= fire)
    return { drop: Math.min(LOWEST, Math.round(fire - middle)), fire: 0 };
  return { drop: 0, fire: middle <= fire * MOST ? Math.round(middle) : 0 };
}

/** Keeps the lobby's ring round the fire of the scene behind it. */
export function useRingAtFire(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const place = () => {
      const ring = el.querySelector<HTMLElement>('.seat-ring');
      if (!ring) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      const { drop, fire } = ringAtFire(
        top + ring.offsetHeight / 2,
        window.innerWidth,
      );
      el.style.setProperty('--drop', `${drop}px`);
      if (fire) root.style.setProperty('--fire-y', `${fire}px`);
      else root.style.removeProperty('--fire-y');
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(document.body);
    window.addEventListener('resize', place);
    return () => {
      watch.disconnect();
      window.removeEventListener('resize', place);
      root.style.removeProperty('--fire-y');
    };
  }, [ref]);
}
