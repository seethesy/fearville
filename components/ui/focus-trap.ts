/**
 * Synchronous Tab wrapping for modal dialogs (FEAR-24).
 *
 * Base UI traps focus with focus-guard elements that redirect on the next
 * animation frame, through a pending-focus slot shared by every Base UI popup.
 * When that redirect is cancelled or arrives after the next key press, Tab
 * walks out of the dialog into the page behind it. Wrapping at the first and
 * last tabbable element on keydown keeps focus inside without relying on it.
 */
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';

const CANDIDATES = [
  'a[href]',
  'area[href]',
  'button',
  'input:not([type="hidden"])',
  'select',
  'textarea',
  'iframe',
  'summary',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]',
].join(',');

/** Index to move focus to when Tab would leave a list of `count` stops. */
export function wrapIndex(
  count: number,
  index: number,
  backwards: boolean,
): number | null {
  if (count === 0) return null;
  if (index < 0) return backwards ? count - 1 : 0;
  if (backwards) return index === 0 ? count - 1 : null;
  return index === count - 1 ? 0 : null;
}

function isTabbable(element: HTMLElement): boolean {
  if (element.tabIndex < 0) return false;
  if ((element as HTMLButtonElement).disabled) return false;
  if (element.closest('[inert],[hidden]')) return false;
  const details = element.closest('details');
  if (details && !details.open && element.tagName !== 'SUMMARY') return false;
  if (!element.getClientRects().length) return false;
  if (getComputedStyle(element).visibility === 'hidden') return false;
  if (
    element instanceof HTMLInputElement &&
    element.type === 'radio' &&
    element.name &&
    !element.checked
  ) {
    // Only one radio per group is a Tab stop: the checked one, else the first.
    const group = element.form ?? element.ownerDocument;
    const checked = group.querySelector(
      `input[type="radio"][name="${CSS.escape(element.name)}"]:checked`,
    );
    if (checked) return false;
    const first = group.querySelector(
      `input[type="radio"][name="${CSS.escape(element.name)}"]`,
    );
    return first === element;
  }
  return true;
}

export function tabbableWithin(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(CANDIDATES)).filter(
    isTabbable,
  );
}

/**
 * Keydown handler body: wraps Tab / Shift+Tab inside `container`. Returns true
 * when it moved focus (and cancelled the browser's default move).
 */
export function trapTabKey(
  event: KeyboardEvent | ReactKeyboardEvent,
  container: HTMLElement | null,
): boolean {
  if (
    !container ||
    event.key !== 'Tab' ||
    event.defaultPrevented ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey
  )
    return false;
  const active = container.ownerDocument.activeElement;
  // Leave focus in nested portals (menus, nested dialogs) to their owners.
  if (!(active instanceof HTMLElement) || !container.contains(active))
    return false;
  const stops = tabbableWithin(container);
  const index = stops.indexOf(active);
  if (index < 0 && active !== container) return false;
  const target = wrapIndex(stops.length, index, event.shiftKey);
  if (target === null) return false;
  event.preventDefault();
  stops[target]!.focus();
  return true;
}
