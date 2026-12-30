import { useCallback, useLayoutEffect, useRef } from 'react';
import {
  durations,
  paintEffect,
  type Effect,
} from '@/components/rite/art/stone-effects';
import type { Cell, Grid } from '@/lib/puzzles/boards/mask';
import { prefersReducedMotion } from '@/lib/motion';

// A board owns its overlays. The web animation supplies both the fade
// and the clock so a cancelled cue cannot keep painting under a new board.
export function useStoneEffects(grid: Grid, still: boolean) {
  const layer = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const host = layer.current;
    function stop() {
      if (!host) return;
      host.getAnimations({ subtree: true }).forEach((a) => a.cancel());
      host.replaceChildren();
    }
    const hide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      stop();
    };
  }, [grid, still]);
  const { width, height } = grid;
  const show = useCallback(
    (id: Effect, cells: readonly Cell[] = [], palette: string[] = []) => {
      const host = layer.current;
      if (!host || still || document.hidden || prefersReducedMotion()) return;
      animateEffect(host, id, cells, palette, width, height);
    },
    [width, height, still],
  );
  return { layer, show };
}

function animateEffect(
  host: HTMLDivElement,
  id: Effect,
  cells: readonly Cell[],
  palette: string[],
  width: number,
  height: number,
) {
  const reveal = id.endsWith('-switch');
  // Stop the reveal at first input. A finale or reset owns the whole board.
  for (const previous of Array.from(host.children)) {
    if (
      id.endsWith('-win') ||
      id.endsWith('-reset') ||
      previous.getAttribute('data-effect')?.endsWith('switch') ||
      previous.getAttribute('data-target') === cells[0]
    ) {
      previous.getAnimations().forEach((a) => a.cancel());
      previous.remove();
    }
  }
  // A fast drag can visit many stones in a single pointer event.
  // Bound the number of backing buffers on phones.
  if (host.childElementCount >= 4) {
    host.firstElementChild?.getAnimations().forEach((a) => a.cancel());
    host.firstElementChild?.remove();
  }
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  if (!g) return;
  canvas.dataset.effect = id;
  if (cells.length) canvas.dataset.target = cells[0];
  const w = width * 100,
    h = height * 100;
  const scale = Math.min(4, 850 / Math.max(w, h));
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  g.scale(canvas.width / w, canvas.height / h);
  host.appendChild(canvas);
  const style = getComputedStyle(host);
  const colors = palette.map(
    (name) => style.getPropertyValue('--sigil-' + name).trim() || style.color,
  );
  const ms = durations[id];
  const animation = canvas.animate(
    reveal
      ? [{ opacity: 1 }, { opacity: 1, offset: 0.97 }, { opacity: 0 }]
      : [
          { opacity: 0 },
          { opacity: 1, offset: id === 'seal-win' ? 1 / 7 : 1 / 12 },
          { opacity: 1, offset: 0.8 },
          { opacity: 0 },
        ],
    { duration: ms, fill: 'both' },
  );
  let frame = 0;
  function draw() {
    if (!canvas.isConnected || animation.playState === 'idle') return;
    const t = Math.max(0, Math.min(1, Number(animation.currentTime) / ms));
    g!.clearRect(0, 0, w, h);
    paintEffect(g!, id, t, w, h, cells, colors);
    if (t < 1) frame = requestAnimationFrame(draw);
  }
  animation.onfinish = animation.oncancel = () => {
    cancelAnimationFrame(frame);
    canvas.remove();
  };
  draw();
}
