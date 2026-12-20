'use client';
import { useLayoutEffect, useRef } from 'react';
import {
  browserAnimatedStep,
  enterPage,
  focusPage,
  viewerActed,
  viewerTapped,
} from '@/lib/page-motion';
import { playSound } from '@/components/hub/sound';

/**
 * Fades in the tab the viewer has just chosen, with the page-change knock,
 * and, when they tapped it, moves focus into it, so a screen reader reads its name. `panels` lists the tab panels on screen;
 * the tab being left can still show for a moment, so the new tab is the one
 * that was not showing before. A tab that changes without the viewer (a new
 * phase) just shows.
 */
export function useTabChange(tab: string, panels: () => HTMLElement[]) {
  const was = useRef(tab);
  const shown = useRef<HTMLElement | null>(null);
  const find = useRef(panels);
  useLayoutEffect(() => {
    find.current = panels;
  });
  useLayoutEffect(() => {
    if (was.current === tab) {
      shown.current ??= find.current()[0] ?? null;
      return;
    }
    was.current = tab;
    const list = find.current();
    const el = list.find((panel) => panel !== shown.current) ?? list[0];
    shown.current = el ?? null;
    if (!el || !viewerActed(1000)) return;
    // One knock per change, under Reduce motion too.
    playSound('page.change');
    enterPage(el, 'fade');
    // A tab chosen from the keyboard keeps focus on its tab list, as the
    // tabs pattern expects; a tapped one hands focus to its panel.
    if (!viewerTapped()) return;
    // After the tab list's own focus handling, which keeps focus on the tab;
    // not if the viewer has moved focus into the page meanwhile.
    const from = document.activeElement;
    requestAnimationFrame(() => {
      const now = document.activeElement;
      const left =
        !now ||
        now === from ||
        now === document.body ||
        !!now.closest('.shell-side');
      if (left && el.isConnected && !el.hidden) focusPage(el);
    });
  }, [tab]);
}

/**
 * Slides a deeper page in when `deeper` turns true, and the shallower page
 * back in from the other side when it turns false, with the page-change
 * knock. `page` finds the element
 * now showing. Focus moves to the new page's first heading, or on the way
 * back to `returnTo` (the control that opened the deeper page); pass
 * `focus: false` where the screen moves focus itself. A deeper page whose top
 * is above the screen is scrolled to its top (`scroll: false` to leave
 * scrolling to the screen). Nothing moves when the browser already drew the
 * step (an iPhone's back swipe) or the change was not the viewer's.
 */
export function useDeeperPage(
  deeper: boolean,
  page: () => HTMLElement | null,
  {
    returnTo,
    focus = true,
    scroll = true,
  }: {
    returnTo?: () => HTMLElement | null | undefined;
    focus?: boolean;
    scroll?: boolean;
  } = {},
) {
  const was = useRef(deeper);
  const latest = useRef({ page, returnTo, focus, scroll });
  useLayoutEffect(() => {
    latest.current = { page, returnTo, focus, scroll };
  });
  useLayoutEffect(() => {
    if (was.current === deeper) return;
    was.current = deeper;
    if (!viewerActed()) return;
    const { page, returnTo, focus, scroll } = latest.current;
    const el = page();
    if (!el) return;
    playSound('page.change');
    if (!browserAnimatedStep())
      enterPage(el, deeper ? 'slide-in' : 'slide-back');
    if (scroll && deeper && el.getBoundingClientRect().top < 0)
      el.scrollIntoView({ block: 'start' });
    if (focus) focusPage(el, deeper ? null : returnTo?.());
  }, [deeper]);
}
