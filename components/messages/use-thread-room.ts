'use client';
import { useLayoutEffect, useRef, type RefObject } from 'react';

/** Below this much visible height a focused field means an open keyboard. */
const KEYBOARD_VIEW = 480;
/** A conversation that starts lower than this is scrolled to the top. */
const HIGH_ENOUGH = 0.4;

/**
 * Gives an open conversation the height left on the screen, so its messages
 * scroll inside it and its field rests above the navigation bar. While a
 * phone's keyboard is open the conversation fills what the keyboard leaves
 * visible, and the bar steps aside (`data-writing` on the document).
 * `resized` runs after each change of height.
 */
export function useThreadRoom(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  resized: () => void,
) {
  const after = useRef(resized);
  useLayoutEffect(() => {
    after.current = resized;
  });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!active || !el) return;
    const view = window.visualViewport;
    const root = document.documentElement;
    let frame = 0;
    const fit = (reveal: boolean) => {
      const visible = view?.height ?? window.innerHeight;
      const covered = window.innerHeight - visible > 120;
      const writing =
        el.contains(document.activeElement) &&
        document.activeElement instanceof HTMLTextAreaElement &&
        (view?.scale ?? 1) === 1 &&
        window.matchMedia('(pointer: coarse)').matches &&
        (covered || visible < KEYBOARD_VIEW);
      const stopped = root.hasAttribute('data-writing') && !writing;
      root.toggleAttribute('data-writing', writing);
      if (writing) {
        el.style.setProperty('--thread-room', `${Math.floor(visible)}px`);
        // The visible part of the page can itself be moved down inside it.
        window.scrollTo(
          0,
          el.getBoundingClientRect().top +
            window.scrollY -
            (view?.offsetTop ?? 0),
        );
      } else {
        const top = el.getBoundingClientRect().top + window.scrollY;
        const high = top <= window.innerHeight * HIGH_ENOUGH;
        el.style.setProperty(
          '--thread-room',
          `calc(100dvh - ${high ? Math.ceil(top) : 12}px - var(--shell-bar-top))`,
        );
        if (reveal || stopped) {
          if (high) window.scrollTo(0, 0);
          else el.scrollIntoView({ block: 'start' });
        }
      }
      after.current();
    };
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => fit(false));
    };
    fit(true);
    // The page's tab before this one can still stand above for a frame.
    frame = requestAnimationFrame(() => fit(true));
    view?.addEventListener('resize', later);
    window.addEventListener('resize', later);
    el.addEventListener('focusin', later);
    el.addEventListener('focusout', later);
    return () => {
      cancelAnimationFrame(frame);
      view?.removeEventListener('resize', later);
      window.removeEventListener('resize', later);
      el.removeEventListener('focusin', later);
      el.removeEventListener('focusout', later);
      root.removeAttribute('data-writing');
    };
  }, [ref, active]);
}
