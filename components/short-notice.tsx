'use client';
/**
 * The short notice: one line in a quiet frame above the bottom bar, for
 * something with no other visible result, such as a copied code. Call
 * `showNotice('Table code copied.')` from anywhere in the browser.
 *
 * One shows at a time, for 3 seconds: a new one replaces it. Screen readers
 * read it out. It never takes a tap, and it opens where no control is under
 * it. Never use it for an error or anything a person has to act on: say that
 * beside the control (`.error`).
 */
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';

/** How long a notice stays, in milliseconds. */
export const NOTICE_MS = 3000;

type Notice = { id: number; text: string };
let current: Notice | null = null;
let shown = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(next: Notice | null) {
  current = next;
  for (const listener of listeners) listener();
}

export function showNotice(text: string) {
  clearTimeout(timer);
  shown += 1;
  set({ id: shown, text });
  timer = setTimeout(() => set(null), NOTICE_MS);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

type Box = { top: number; bottom: number; left: number; right: number };
const GAP = 6;

/**
 * How many pixels a notice moves up to clear every control it would cover.
 * 0 when it covers none, or when the screen has no free place.
 */
export function noticeLift(notice: Box, controls: readonly Box[]) {
  const height = notice.bottom - notice.top;
  const beside = controls.filter(
    (c) => c.right > notice.left && c.left < notice.right,
  );
  let top = notice.top;
  while (top >= GAP) {
    const under = beside.find(
      (c) => c.bottom > top - GAP && c.top < top + height + GAP,
    );
    if (!under) return notice.top - top;
    top = under.top - GAP - height;
  }
  return 0;
}

const CONTROLS =
  'a[href], button, input, textarea, select, summary, [role="button"], [tabindex="0"]';

function visibleControls() {
  return [...document.querySelectorAll<HTMLElement>(CONTROLS)]
    .filter((control) => !control.closest('[inert], [aria-hidden="true"]'))
    .map((control) => control.getBoundingClientRect())
    .filter((box) => box.width > 0 && box.height > 0);
}

/** Mounted once, in app/layout.tsx. The live region is always in the page. */
export function ShortNotice() {
  const notice = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  const region = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = region.current;
    if (!element || !notice) return;
    element.style.translate = '-50% 0';
    const lift = noticeLift(element.getBoundingClientRect(), visibleControls());
    element.style.translate = `-50% ${-lift}px`;
  }, [notice]);
  return (
    <div ref={region} className="short-notice" aria-live="polite">
      {notice && <p key={notice.id}>{notice.text}</p>}
    </div>
  );
}
