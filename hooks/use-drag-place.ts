'use client';
// Picking something up and letting it go over a place, with a finger, a pen
// or a mouse. What can be picked up takes the props of `source(item)`; a
// place is any element with `data-drop="its name"`. HTML drag and drop does
// not start from a finger on a phone, so this follows the pointer itself.
//
// A mouse lifts an item as soon as it moves. A finger lifts a grip the same
// way (give it `touch-action: none`), and anything else after a short press,
// so a swipe that starts on it still scrolls the page. A copy of the item
// follows the pointer, the page scrolls while it is held near an edge, and
// Escape puts it back. Every drag has a tap or a key that does the same.
import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent,
} from 'react';
import { haptic } from '@/lib/native/bridge';

/** How far a pointer moves before it drags, and a finger before it scrolls. */
const MOVED = 6;
/** How long a finger rests on an item before it lifts, in ms. */
const PRESS = 180;
/** The zone at each edge that scrolls the page, and its fastest speed. */
const EDGE = 72;
const SPEED = 900;

export type DragOptions<T> = {
  /** Let go over a place that accepts it. */
  onDrop: (item: T, place: string) => void;
  /** Whether the item may land there. One that may not never lights. */
  accepts?: (item: T, place: string) => boolean;
  disabled?: boolean;
  /** What covers the page's top and bottom, in px from the top. */
  edges?: () => { top: number; bottom: number };
};

/** A copy of the picked up item that follows the pointer. */
function lift(from: HTMLElement, x: number, y: number) {
  const item = from.closest<HTMLElement>('[data-drag-item]') ?? from;
  const box = item.getBoundingClientRect();
  const ghost = item.cloneNode(true) as HTMLElement;
  ghost.removeAttribute('data-drop');
  ghost.classList.add('drag-ghost');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  ghost.style.width = `${box.width}px`;
  ghost.style.height = `${box.height}px`;
  document.body.appendChild(ghost);
  const move = (toX: number, toY: number) => {
    ghost.style.translate = `${box.left + toX - x}px ${box.top + toY - y}px`;
  };
  move(x, y);
  return { move, remove: () => ghost.remove() };
}

/** The place under a point, or ''. */
const placeAt = (x: number, y: number) =>
  document
    .elementFromPoint(x, y)
    ?.closest<HTMLElement>('[data-drop]')
    ?.getAttribute('data-drop') ?? '';

/** The click a mouse or a finger still sends after a drag does nothing. */
function swallowClick() {
  const stop = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };
  const over = () => {
    window.removeEventListener('click', stop, { capture: true });
    window.removeEventListener('pointerdown', over, { capture: true });
  };
  window.addEventListener('click', stop, { capture: true, once: true });
  // A new press brings a click of its own.
  window.addEventListener('pointerdown', over, { capture: true });
  setTimeout(over, 60);
}

export function useDragPlace<T>(options: DragOptions<T>) {
  const [dragging, setDragging] = useState<T | null>(null);
  const [over, setOver] = useState('');
  // The page may change while something is held: the last options count.
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });
  const [element, area] = useState<HTMLElement | null>(null);
  const held = useRef(false);
  const drop = useRef<(() => void) | null>(null);

  // Safari on a phone only lets a listener that was there before the touch
  // stop the page from scrolling.
  useEffect(() => {
    const still = (event: TouchEvent) => {
      if (held.current && event.cancelable) event.preventDefault();
    };
    element?.addEventListener('touchmove', still, { passive: false });
    return () => {
      element?.removeEventListener('touchmove', still);
      drop.current?.();
    };
  }, [element]);

  function start(event: PointerEvent<HTMLElement>, item: T, grip: boolean) {
    if (options.disabled || event.button !== 0 || !event.isPrimary) return;
    const from = event.currentTarget;
    const id = event.pointerId;
    const finger = event.pointerType === 'touch';
    const x0 = event.clientX;
    const y0 = event.clientY;
    let [x, y] = [x0, y0];
    let ghost: ReturnType<typeof lift> | null = null;
    let place = '';
    let frame = 0;
    let time = 0;
    let press: ReturnType<typeof setTimeout> | undefined;

    const aim = () => {
      const at = placeAt(x, y);
      const next = at && (latest.current.accepts?.(item, at) ?? true) ? at : '';
      if (next !== place) setOver(next);
      place = next;
    };
    const scroll = (now: number) => {
      const { top, bottom } = latest.current.edges?.() ?? {
        top: 0,
        bottom: window.innerHeight,
      };
      // Under `bottom` lies the page's foot, which holds things to pick up.
      const near =
        y < top + EDGE
          ? (y - top) / EDGE - 1
          : y > bottom - EDGE && y <= bottom
            ? 1 - (bottom - y) / EDGE
            : 0;
      const by = Math.max(-1, Math.min(1, near)) * SPEED;
      const elapsed = time ? Math.min(40, now - time) : 0;
      time = now;
      if (by) {
        window.scrollBy(0, (by * elapsed) / 1000);
        aim();
      }
      frame = requestAnimationFrame(scroll);
    };
    const begin = () => {
      ghost = lift(from, x0, y0);
      ghost.move(x, y);
      held.current = true;
      setDragging(() => item);
      if (finger) haptic('tap');
      aim();
      frame = requestAnimationFrame(scroll);
    };
    const end = (landed: boolean) => {
      clearTimeout(press);
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', moved);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key, { capture: true });
      window.removeEventListener('contextmenu', menu);
      drop.current = null;
      if (!ghost) return;
      ghost.remove();
      held.current = false;
      setDragging(null);
      setOver('');
      swallowClick();
      if (landed && place) latest.current.onDrop(item, place);
    };
    const moved = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== id) return;
      x = e.clientX;
      y = e.clientY;
      if (ghost) {
        ghost.move(x, y);
        aim();
      } else if (Math.hypot(x - x0, y - y0) > MOVED) {
        // A finger that moves before the press is over is scrolling.
        if (finger && !grip) end(false);
        else begin();
      }
    };
    const up = (e: globalThis.PointerEvent) => {
      if (e.pointerId === id) end(true);
    };
    const cancel = (e: globalThis.PointerEvent) => {
      if (e.pointerId === id) end(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !ghost) return;
      e.preventDefault();
      e.stopPropagation();
      end(false);
    };
    // A long press on a phone would open the browser's own menu.
    const menu = (e: Event) => {
      if (finger) e.preventDefault();
    };
    drop.current?.();
    drop.current = () => end(false);
    window.addEventListener('pointermove', moved);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key, { capture: true });
    window.addEventListener('contextmenu', menu);
    if (finger && !grip) press = setTimeout(begin, PRESS);
  }

  return {
    /** What is held, or null. */
    dragging,
    /** The place under it that accepts it, or ''. */
    over,
    /** The `ref` of the element around every source: stops the page under a finger. */
    area,
    /** The props of something that can be picked up. */
    source: (item: T, { grip = false }: { grip?: boolean } = {}) => ({
      onPointerDown: (event: PointerEvent<HTMLElement>) =>
        start(event, item, grip),
      // A picture inside would start the browser's own drag.
      onDragStart: (event: DragEvent) => event.preventDefault(),
      'data-drag': grip ? 'grip' : 'press',
    }),
  };
}
