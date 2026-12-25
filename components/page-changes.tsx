'use client';
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAccount } from '@/components/hub/account-context';
import { playSound } from '@/components/hub/sound';
import { forgetTable } from '@/lib/crash-reports/client';
import { installPageChanges, pageShown, type Arrival } from '@/lib/page-change';
import {
  enterPage,
  focusPage,
  pageOpened,
  takePageChange,
  whenPageShows,
} from '@/lib/page-motion';

/** How long a page may still grow to the place its reader had scrolled to. */
const SCROLL_WAIT = 3000;

/**
 * Holds the page at the place it was left at while its content arrives. The
 * router tries for a second; a page that asks the server first can take
 * longer. The reader's own input ends it.
 */
function returnToScroll() {
  const state = window.history.state as Record<string, unknown> | null;
  const top = Number(state?.__vinext_scrollY);
  if (!(top > 0)) return () => {};
  const inputs = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
  const until = performance.now() + SCROLL_WAIT;
  let frame = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    for (const type of inputs) window.removeEventListener(type, stop, true);
  };
  const go = () => {
    window.scrollTo(0, top);
    if (Math.abs(window.scrollY - top) <= 1 || performance.now() > until)
      stop();
    else frame = requestAnimationFrame(go);
  };
  for (const type of inputs) window.addEventListener(type, stop, true);
  go();
  return stop;
}

/** What a page that opened in place does, as a new document would. */
function arrive(path: string, how: Arrival) {
  pageOpened();
  // Not as the table's page unmounts: its own crash still names the table.
  if (path !== '/table') forgetTable();
  const motion = takePageChange(path);
  // A step through history has no change of its own: the browser may have
  // drawn one (an iPhone's back swipe).
  const back = how === 'history';
  // The page that arrives knocks, once.
  if (motion && !back) playSound('page.change');
  const { hash } = window.location;
  if (!back && !hash) window.scrollTo(0, 0);
  const stopScroll = back ? returnToScroll() : () => {};
  const stopWait = whenPageShows((main, heading) => {
    if (motion && !back) enterPage(main, motion);
    // The link that was pressed left with its page. A screen that has
    // already placed focus keeps it, and so does a link to a section.
    if (document.activeElement === document.body && !hash)
      focusPage(main, heading);
  });
  return () => {
    stopScroll();
    stopWait();
  };
}

/**
 * Wraps the page in the root layout and changes it in place
 * (lib/page-change.ts). The layout and its providers stay; the page starts
 * fresh each time, also when it opens again at another address.
 */
export function PageChanges({ children }: { children: ReactNode }) {
  const path = usePathname() ?? '/';
  const router = useRouter();
  const { refresh } = useAccount();
  const [opening, setOpening] = useState(0);
  const shown = useRef({ path, opening });

  useEffect(
    () =>
      installPageChanges({
        open: (href) => router.push(href),
        again: () => setOpening((n) => n + 1),
      }),
    [router],
  );

  useLayoutEffect(() => {
    if (shown.current.path === path && shown.current.opening === opening)
      return;
    shown.current = { path, opening };
    return arrive(path, pageShown(path));
  }, [path, opening]);

  // The account's tables and waiting invitations, which a new document reads.
  const loaded = useRef(true);
  useEffect(() => {
    // The document's own first read is the account provider's.
    if (loaded.current) loaded.current = false;
    else void refresh();
  }, [path, opening, refresh]);

  return <Fragment key={opening}>{children}</Fragment>;
}
