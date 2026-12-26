'use client';
import {
  useEffect,
  useEffectEvent,
  useRef,
  type PointerEvent as Press,
  type RefObject,
} from 'react';
import { prefersReducedMotion } from '@/lib/motion';

const MOST = 1.7;
const LEAST = 0.3;
/** A finger that moves less than this has tapped. */
const DRAG_FROM = 7;
/** The two buttons, and how long one takes. */
const STEP = 1.25;
const ZOOM_MS = 180;
type Point = { x: number; y: number };
const between = (low: number, value: number, high: number) =>
  Math.min(high, Math.max(low, value));

/**
 * A sheet seen through a window: it moves under a finger in every direction
 * and zooms by a pinch, the wheel or `zoom`. The window gets the sheet's
 * place as `--x`, `--y` and `--z`, which its layers read, so that the names
 * along two edges can stay while the squares move. What floats over the
 * bottom of the window (`coverRef`) only means that the sheet can be pulled
 * further up, clear of it.
 */
export function useSheet({
  boxRef,
  coverRef,
  width,
  height,
  home,
}: {
  boxRef: RefObject<HTMLElement | null>;
  coverRef: RefObject<HTMLElement | null>;
  width: number;
  height: number;
  /** The zoom it opens at. */
  home: number;
}) {
  const at = useRef({ x: 0, y: 0, z: home });
  const running = useRef(0);
  const fingers = useRef(new Map<number, Point>());
  const drag = useRef({ far: 0, spread: 0, vx: 0, vy: 0, time: 0 });
  // The click that ends a drag marks nothing.
  const dragged = useRef(false);

  const covered = () => {
    const window = boxRef.current?.getBoundingClientRect();
    const over = coverRef.current?.getBoundingClientRect();
    if (!window || !over || over.left >= window.right) return 0;
    return between(0, window.bottom - over.top, window.height - 40);
  };
  const place = () => {
    const window = boxRef.current;
    if (!window) return;
    const { z } = at.current;
    const room = (all: number, seen: number) => Math.min(0, seen - all * z - 6);
    at.current.x = between(room(width, window.clientWidth), at.current.x, 0);
    at.current.y = between(
      room(height, window.clientHeight - covered()),
      at.current.y,
      0,
    );
    window.style.setProperty('--x', `${at.current.x}px`);
    window.style.setProperty('--y', `${at.current.y}px`);
    window.style.setProperty('--z', String(z));
  };
  /** The zoom that shows the whole sheet. */
  const whole = () => {
    const window = boxRef.current;
    if (!window) return 1;
    return between(
      LEAST,
      Math.min(
        (window.clientWidth - 6) / width,
        (window.clientHeight - 6) / height,
      ),
      1,
    );
  };
  const zoomTo = (to: number, about?: Point) => {
    const window = boxRef.current;
    if (!window) return;
    const { x, y, z } = at.current;
    const next = between(Math.min(whole(), home), to, MOST);
    const { x: cx, y: cy } = about ?? {
      x: window.clientWidth / 2,
      y: window.clientHeight / 3,
    };
    at.current = {
      x: cx - ((cx - x) * next) / z,
      y: cy - ((cy - y) * next) / z,
      z: next,
    };
    place();
  };
  /** Calls `step` with 0 to 1 over ZOOM_MS, or once with 1. */
  const glide = (step: (part: number) => void) => {
    cancelAnimationFrame(running.current);
    if (prefersReducedMotion()) return step(1);
    let start: number | undefined;
    const frame = (now: number) => {
      start ??= now;
      const part = Math.min(1, (now - start) / ZOOM_MS);
      step(1 - (1 - part) ** 3);
      if (part < 1) running.current = requestAnimationFrame(frame);
    };
    running.current = requestAnimationFrame(frame);
  };
  const glideTo = (to: number, about?: Point) => {
    const from = at.current.z;
    glide((part) => zoomTo(from + (to - from) * part, about));
  };
  /** Goes on for a moment after a quick drag. */
  const fling = () => {
    let { vx, vy } = drag.current;
    if (prefersReducedMotion() || Math.hypot(vx, vy) < 0.15) return;
    let before: number | undefined;
    const frame = (now: number) => {
      const passed = Math.min(40, now - (before ?? now));
      before = now;
      at.current.x += vx * passed;
      at.current.y += vy * passed;
      vx *= 0.994 ** passed;
      vy *= 0.994 ** passed;
      place();
      if (Math.hypot(vx, vy) > 0.03)
        running.current = requestAnimationFrame(frame);
    };
    running.current = requestAnimationFrame(frame);
  };

  const press = (event: Press<HTMLElement>) => {
    cancelAnimationFrame(running.current);
    const { current: down } = fingers;
    down.set(event.pointerId, { x: event.clientX, y: event.clientY });
    dragged.current = down.size > 1;
    drag.current = {
      far: down.size > 1 ? DRAG_FROM : 0,
      spread: spread(),
      vx: 0,
      vy: 0,
      time: event.timeStamp,
    };
  };
  const spread = () => {
    const [a, b] = fingers.current.values();
    return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const move = (event: Press<HTMLElement>) => {
    const { current: down } = fingers;
    const before = down.get(event.pointerId);
    const window = boxRef.current;
    if (!before || !window) return;
    const now = drag.current;
    const dx = event.clientX - before.x;
    const dy = event.clientY - before.y;
    if (now.far < DRAG_FROM) {
      now.far = Math.hypot(dx, dy);
      if (now.far < DRAG_FROM) return;
      dragged.current = true;
      window.dataset.dragging = '';
      window.setPointerCapture?.(event.pointerId);
    }
    down.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (down.size > 1) {
      const [a, b] = down.values();
      const edge = window.getBoundingClientRect();
      const wide = spread();
      at.current.x += dx / 2;
      at.current.y += dy / 2;
      zoomTo((at.current.z * wide) / (now.spread || wide), {
        x: (a.x + b.x) / 2 - edge.left,
        y: (a.y + b.y) / 2 - edge.top,
      });
      now.spread = wide;
      return;
    }
    const passed = Math.max(1, event.timeStamp - now.time);
    now.vx = 0.6 * now.vx + (0.4 * dx) / passed;
    now.vy = 0.6 * now.vy + (0.4 * dy) / passed;
    now.time = event.timeStamp;
    at.current.x += dx;
    at.current.y += dy;
    place();
  };
  const lift = (event: Press<HTMLElement>) => {
    const { current: down } = fingers;
    if (!down.delete(event.pointerId)) return;
    if (down.size) {
      drag.current.spread = spread();
      return;
    }
    if (boxRef.current) delete boxRef.current.dataset.dragging;
    if (dragged.current && event.timeStamp - drag.current.time < 60) fling();
  };

  const onWheel = useEffectEvent((event: WheelEvent) => {
    event.preventDefault();
    cancelAnimationFrame(running.current);
    const edge = boxRef.current!.getBoundingClientRect();
    // A wheel that counts lines or pages, a wheel, and a pinch on a trackpad.
    const amount = event.deltaY * [1, 16, 160][event.deltaMode];
    zoomTo(at.current.z * Math.exp(-amount * (event.ctrlKey ? 0.01 : 0.0015)), {
      x: event.clientX - edge.left,
      y: event.clientY - edge.top,
    });
  });
  const onSize = useEffectEvent(place);
  useEffect(() => {
    const window = boxRef.current;
    if (!window) return;
    const wheel = (event: WheelEvent) => onWheel(event);
    window.addEventListener('wheel', wheel, { passive: false });
    const sizes = new ResizeObserver(() => onSize());
    sizes.observe(window);
    if (coverRef.current) sizes.observe(coverRef.current);
    const frame = running;
    return () => {
      window.removeEventListener('wheel', wheel);
      sizes.disconnect();
      cancelAnimationFrame(frame.current);
    };
  }, [boxRef, coverRef, width, height]);

  return {
    zoom: (way: 1 | -1) => glideTo(at.current.z * STEP ** way),
    showWhole: () => {
      const { x, y } = at.current;
      const from = at.current.z;
      const to = whole();
      glide((part) => {
        at.current = {
          x: x * (1 - part),
          y: y * (1 - part),
          z: from + (to - from) * part,
        };
        place();
      });
    },
    /**
     * Moves the sheet until a part of it is in the window, clear of the
     * names (`left` and `top` wide) and of what floats over the bottom.
     */
    reveal: (
      part: { x: number; y: number; width: number; height: number },
      left: number,
      top: number,
    ) => {
      const window = boxRef.current;
      if (!window) return;
      window.scrollTo(0, 0);
      const { z } = at.current;
      const into = (now: number, from: number, long: number, room: number) =>
        Math.max(Math.min(now, room - (from + long) * z - 4), -from * z);
      at.current.x = into(
        at.current.x,
        part.x,
        part.width,
        window.clientWidth - left * z,
      );
      at.current.y = into(
        at.current.y,
        part.y,
        part.height,
        window.clientHeight - covered() - top * z,
      );
      place();
    },
    endsDrag: (event: { detail: number }) =>
      event.detail > 0 && dragged.current,
    handlers: {
      onPointerDown: press,
      onPointerMove: move,
      onPointerUp: lift,
      onPointerCancel: lift,
    },
  };
}
