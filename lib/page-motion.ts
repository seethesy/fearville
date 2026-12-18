// Page changes: moving between destinations of the navigation shell fades
// the new page in; going deeper slides it in from the right, and Back slides
// the shallower page in from the left. Only the entering page moves: the
// shell stays still and the page being left is gone at once, so a tap during
// the change lands on the new page. Styles: app/styles/motion.css.
import { MOTION, prefersReducedMotion } from './motion.ts';

export type PageMotion = 'fade' | 'slide-in' | 'slide-back';

/**
 * sessionStorage item a link leaves for the document it opens: the hub's
 * destinations are separate documents, so the first-paint script
 * (lib/first-paint.ts) reads it and plays the change from the first frame.
 */
export const PAGE_CHANGE_KEY = 'fearville-page-change';

/** How long a link's note stays good for the document it opens. */
export const PAGE_CHANGE_LIFE = 10_000;

export function pageMotionLength(kind: PageMotion) {
  return kind === 'fade' ? MOTION.pageFade : MOTION.pageSlide;
}

/** Leave a note that the document `href` opens with `kind`. */
export function notePageChange(kind: PageMotion, href: string) {
  try {
    const path = new URL(href, window.location.href).pathname;
    window.sessionStorage.setItem(
      PAGE_CHANGE_KEY,
      JSON.stringify({ kind, path, at: Date.now() }),
    );
  } catch {
    /* No note: the page opens without the change. */
  }
}

/** A plain click that opens the link in this tab (not a new tab or window). */
export function plainClick(event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  defaultPrevented: boolean;
}) {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey &&
    !event.defaultPrevented
  );
}

// The viewer's last tap, key or history step, and whether the browser (an
// iPhone's back swipe) already drew its own transition for the last step.
let lastInput = -Infinity;
let lastInputKind: 'pointer' | 'key' | 'history' = 'pointer';
let browserAnimated = -Infinity;
if (typeof window !== 'undefined') {
  const input = (kind: typeof lastInputKind) => () => {
    lastInput = performance.now();
    lastInputKind = kind;
  };
  window.addEventListener('pointerdown', input('pointer'), true);
  window.addEventListener('keydown', input('key'), true);
  const step = input('history');
  window.addEventListener('popstate', (event) => {
    step();
    browserAnimated = (
      event as PopStateEvent & { hasUAVisualTransition?: boolean }
    ).hasUAVisualTransition
      ? performance.now()
      : -Infinity;
  });
}

/**
 * The viewer acted a moment ago, so a page change now is theirs (not a
 * phase change or a sync moving the screen under them).
 */
export function viewerActed(within = 5000) {
  return performance.now() - lastInput < within;
}

/**
 * The viewer's last input was a tap or click. A tab chosen from the
 * keyboard keeps focus on the tab list, so arrow keys still move along it.
 */
export function viewerTapped() {
  return lastInputKind === 'pointer';
}

/** The browser already animated the last history step (a back swipe). */
export function browserAnimatedStep() {
  return performance.now() - browserAnimated < 1000;
}

const runs = new WeakMap<HTMLElement, number>();

/**
 * Plays `kind` on the page that has just appeared. Nothing under Reduce
 * motion. The mark comes off when the animation ends.
 */
export function enterPage(el: HTMLElement | null, kind: PageMotion) {
  if (!el || prefersReducedMotion()) return;
  const run = (runs.get(el) ?? 0) + 1;
  runs.set(el, run);
  // Restart the animation when the same element enters again.
  delete el.dataset.pageMotion;
  void el.offsetWidth;
  el.dataset.pageMotion = kind;
  const done = (event?: Event) => {
    if (event && event.target !== el) return;
    el.removeEventListener('animationend', done);
    el.removeEventListener('animationcancel', done);
    window.clearTimeout(timer);
    if (runs.get(el) === run) delete el.dataset.pageMotion;
  };
  el.addEventListener('animationend', done);
  el.addEventListener('animationcancel', done);
  const timer = window.setTimeout(done, pageMotionLength(kind) + 200);
}

function focusable(el: HTMLElement) {
  return el.tabIndex >= 0 || el.hasAttribute('tabindex');
}

/**
 * Moves focus into the page that has just appeared: to `target`, or the
 * page's first heading, or the page itself, so a screen reader reads its
 * title. Leaves focus alone while a dialog holds it.
 */
export function focusPage(el: HTMLElement | null, target?: HTMLElement | null) {
  if (!el) return;
  if (document.activeElement?.closest('[role="dialog"], [role="alertdialog"]'))
    return;
  const into =
    target ??
    (focusable(el) ? el : el.querySelector<HTMLElement>('h1, h2')) ??
    el;
  if (!focusable(into)) into.tabIndex = -1;
  into.focus({ preventScroll: true });
}
