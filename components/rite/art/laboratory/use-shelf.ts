'use client';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { shelfLayout, type ShelfLayout } from '@/lib/rite/vial-layout';
import { useReducedMotion } from '@/hooks/use-motion';
import { createShelf, type Shelf, type ShelfVial } from './shelf';

/** The field before it is measured: a phone's. CSS alone gives it its size. */
const UNMEASURED = { width: 340, height: 480 };

/** The board laid out for the size the field really has, and again on resize. */
export function useShelfLayout(
  field: RefObject<HTMLElement | null>,
  count: number,
  units: number,
): ShelfLayout & { measured: boolean } {
  const [size, setSize] = useState<typeof UNMEASURED | null>(null);
  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = element;
      // A field that is not shown keeps the size it had.
      if (!width || !height) return;
      setSize((old) =>
        old?.width === width && old.height === height ? old : { width, height },
      );
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [field]);
  return useMemo(
    () => ({
      ...shelfLayout({ count, units, ...(size ?? UNMEASURED) }),
      measured: !!size,
    }),
    [count, units, size],
  );
}

/**
 * Draws a board on `canvas`, over the buttons in `field`, whenever the board
 * changes, and frame by frame while a vial moves or a full one swirls. Frames
 * stop while the page is hidden or the board is off screen; under Reduce
 * motion and without cosmetic motion the light rests. Returns the shelf's
 * picture, for playing a movement on it (`Shelf.play`, `Shelf.filled`).
 */
export function useShelf(
  field: RefObject<HTMLElement | null>,
  canvas: RefObject<HTMLCanvasElement | null>,
  layout: ShelfLayout & { measured: boolean },
  vials: readonly ShelfVial[],
): RefObject<Shelf | null> {
  const shelf = useRef<Shelf | null>(null);
  const reduced = useReducedMotion();
  // Runs after every render: showing the same board again costs one frame.
  useLayoutEffect(() => {
    if (!field.current || !canvas.current || !layout.measured) return;
    shelf.current ??= createShelf(canvas.current, field.current);
    shelf.current.show({
      layout,
      vials,
      still: reduced || !!field.current.closest('.cosmetic-motion-off'),
    });
  });
  const wake = useCallback(() => shelf.current?.wake(), []);
  useEffect(() => {
    const element = field.current;
    if (!element) return;
    let near = true;
    const update = () => shelf.current?.setVisible(near && !document.hidden);
    const observer =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver((entries) => {
            near = entries.at(-1)!.isIntersecting;
            update();
          });
    observer?.observe(element);
    document.addEventListener('visibilitychange', update);
    // A refusal nudges the button on its own, with no change to the board.
    element.addEventListener('piece-nudge', wake);
    // Zooming, or another screen, can change the pixel density alone.
    window.addEventListener('resize', wake);
    return () => {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', update);
      element.removeEventListener('piece-nudge', wake);
      window.removeEventListener('resize', wake);
      shelf.current?.destroy();
      shelf.current = null;
    };
  }, [field, wake]);
  return shelf;
}
