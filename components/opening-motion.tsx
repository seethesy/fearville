'use client';
import { useEffect } from 'react';
import {
  enterPage,
  focusPage,
  pageMotionLength,
  type PageMotion,
} from '@/lib/page-motion';

/**
 * Plays the page change the first-paint script (lib/first-paint.ts) marked
 * on this document, and moves focus to the new page's heading.
 */
export function OpeningMotion() {
  // A page change. The page renders once the account has
  // loaded, which can be after the first paint: the change plays on the page
  // when it appears (within two seconds), and focus moves to its heading
  // unless the viewer has already moved it.
  useEffect(() => {
    const root = document.documentElement;
    const enter = root.dataset.pageEnter as PageMotion | undefined;
    const timers: number[] = [];
    let frame = 0;
    if (enter) {
      const start = performance.now();
      const shownAtFirst = !!document.querySelector('#main-content h1');
      const find = () => {
        const main = document.getElementById('main-content');
        const heading = main?.querySelector<HTMLElement>('h1');
        if (!main || !heading) {
          if (performance.now() - start < 2000)
            frame = requestAnimationFrame(find);
          else root.removeAttribute('data-page-enter');
          return;
        }
        if (shownAtFirst) {
          // The first paint already started it (motion.css).
          timers.push(
            window.setTimeout(
              () => root.removeAttribute('data-page-enter'),
              pageMotionLength(enter) + 100,
            ),
          );
        } else {
          root.removeAttribute('data-page-enter');
          enterPage(main, enter);
        }
        if (document.activeElement === document.body) focusPage(main, heading);
      };
      find();
    }
    return () => {
      cancelAnimationFrame(frame);
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, []);
  return null;
}
