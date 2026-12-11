import { useCallback, useEffect, useState } from 'react';

/** Which sides of a horizontal scroll region hold content out of view. */
export type ScrollEdges = { start: boolean; end: boolean };

/** Sub-pixel slack so fractional scroll positions don't leave a cue showing. */
const SLACK = 2;

export function scrollEdges(metrics: {
  scrollLeft: number;
  clientWidth: number;
  scrollWidth: number;
}): ScrollEdges {
  const { scrollLeft, clientWidth, scrollWidth } = metrics;
  if (scrollWidth - clientWidth <= SLACK) return { start: false, end: false };
  return {
    start: scrollLeft > SLACK,
    end: scrollLeft + clientWidth < scrollWidth - SLACK,
  };
}

/**
 * Tracks whether a horizontally scrolling element has more content before or
 * after the visible part. Pass the returned callback as the element's `ref`.
 */
export function useScrollEdges<T extends HTMLElement>() {
  const [element, setElement] = useState<T | null>(null);
  const [edges, setEdges] = useState<ScrollEdges>({ start: false, end: false });
  useEffect(() => {
    if (!element) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const next = scrollEdges(element);
        setEdges((prev) =>
          prev.start === next.start && prev.end === next.end ? prev : next,
        );
      });
    };
    update();
    element.addEventListener('scroll', update, { passive: true });
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(element);
    for (const child of Array.from(element.children)) observer?.observe(child);
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(frame);
      element.removeEventListener('scroll', update);
      observer?.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [element]);
  const ref = useCallback((node: T | null) => setElement(node), []);
  return [ref, edges] as const;
}
