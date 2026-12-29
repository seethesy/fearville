'use client';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useReducedMotion } from '@/hooks/use-motion';
import { MOTION, newMoment, prefersReducedMotion } from '@/lib/motion';
import { ENDING, landingLeft } from '@/lib/rite/escape-ending';
import type { Block } from '@/lib/rite/types';
import { playSound } from '@/components/hub/sound';
import {
  drawFrameLight,
  dropCanvases,
  LAYERS,
  LIGHT_MARGIN,
} from './escape-light';
import { playEscapeEnding } from './escape-scene';

/**
 * Where an Escape board is in its ending: not solved; the block that cleared
 * the way still landing; the scene playing; or over, the frame's light gone
 * out and the result showing. `lit` is a solved board without a result over
 * it, as the Storyteller sees one: its frame stays lit.
 */
export type EndingPhase = 'idle' | 'landing' | 'playing' | 'over' | 'lit';

const place = (blocks: Block[] | undefined) =>
  (blocks ?? []).map((block) => `${block.id}:${block.x},${block.y}`).join(' ');

/**
 * Escape Fearville's own solved moment, in place of `useSolvedMoment`. `key`
 * names the solve, or is null while the puzzle is unsolved; `blocks` is the
 * board as this device shows it. The scene starts once the block that moved
 * last has landed, and plays once per key on a device: a load, a reload, a
 * reconnect and Reduce motion go straight to `over`. The solved sound starts
 * as the centre's glow goes (at once under Reduce motion). A tap or a key
 * during the scene goes to the result, and the sound rings out.
 */
export function useEscapeEnding(
  key: string | null,
  blocks: Block[] | undefined,
): {
  phase: EndingPhase;
  /** The result has not shown yet. */
  ending: boolean;
  /** The puzzle was solved while this device showed it, so its result is news. */
  live: boolean;
} {
  const reduced = useReducedMotion();
  const [stage, setStage] = useState({ key, playing: false, live: false });
  const seen = useRef<{ key: string | null } | null>(null);
  const moved = useRef(-Infinity);
  const board = place(blocks);
  const shown = useRef(board);
  useLayoutEffect(() => {
    if (shown.current === board) return;
    shown.current = board;
    moved.current = performance.now();
  }, [board]);
  /** The ending is over, and its sound has started. */
  const finish = useCallback(
    (live: boolean) => {
      if (live && key) playSound('puzzle.solved', key);
      setStage({ key, playing: false, live });
    },
    [key],
  );
  useLayoutEffect(() => {
    const live = newMoment(seen, key);
    if (!key) return;
    if (!live || prefersReducedMotion()) {
      finish(live);
      return;
    }
    const wait = landingLeft(moved.current, performance.now());
    const timers = [
      setTimeout(() => setStage({ key, playing: true, live: true }), wait),
      setTimeout(() => playSound('puzzle.solved', key), wait + ENDING.glow),
      setTimeout(() => finish(true), wait + ENDING.total),
    ];
    return () => timers.forEach(clearTimeout);
  }, [key, finish]);

  const phase = !key
    ? 'idle'
    : stage.key !== key
      ? 'landing'
      : stage.playing && !reduced
        ? 'playing'
        : 'over';
  useEffect(
    () => (phase === 'playing' ? onSkip(() => finish(true)) : undefined),
    [phase, finish],
  );
  return {
    phase,
    ending: phase === 'landing' || phase === 'playing',
    live: phase === 'over' && stage.live,
  };
}

/** How long after a skipping tap the browser can still send its click. */
const LATE_CLICK = 500;
const control = (target: EventTarget | null) =>
  target instanceof Element
    ? target.closest('a, button, input, select, textarea, summary')
    : null;

/**
 * A finger's tap sends its mouse press and click after `pointerup`, to
 * whatever is under it by then: here, a result that has just appeared. Keep
 * that press from taking focus off the result, and that click from pressing
 * a button the viewer never saw. A click on what they did tap goes through.
 */
function settleTap(pressed: Element | null) {
  const press = (event: MouseEvent) => event.preventDefault();
  const click = (event: MouseEvent) => {
    if (control(event.target) === pressed) return;
    event.preventDefault();
    event.stopPropagation();
  };
  const once = { capture: true, once: true };
  window.addEventListener('mousedown', press, once);
  window.addEventListener('click', click, once);
  setTimeout(() => {
    window.removeEventListener('mousedown', press, once);
    window.removeEventListener('click', click, once);
  }, LATE_CLICK);
}

/** Calls `skip` at the next tap or key, or when the page is hidden. */
function onSkip(skip: () => void) {
  const tap = (event: PointerEvent) => {
    settleTap(control(event.target));
    skip();
  };
  const key = (event: KeyboardEvent) => {
    // The arrow that made the solving move may still be held down.
    if (event.repeat) return;
    // Space would scroll the page away from the result.
    if (event.key === ' ' && event.target === document.body)
      event.preventDefault();
    skip();
  };
  const hidden = () => {
    if (document.hidden) skip();
  };
  window.addEventListener('pointerup', tap, { capture: true });
  window.addEventListener('keydown', key, { capture: true });
  document.addEventListener('visibilitychange', hidden);
  return () => {
    window.removeEventListener('pointerup', tap, { capture: true });
    window.removeEventListener('keydown', key, { capture: true });
    document.removeEventListener('visibilitychange', hidden);
  };
}

/**
 * The ending of an Escape board, placed inside its `.escape-frame` after the
 * board. It draws the frame's light, plays the scene and marks the frame
 * with `data-ending` (the phase) and, where the viewer's own board shows the
 * way clear, `data-way-clear`: app/styles/motion.css hides the carriage and
 * dims the blocks from those.
 */
export function EscapeEnding({
  phase,
  clear,
}: {
  phase: EndingPhase;
  /** The viewer's own board shows the carriage's way clear. */
  clear: boolean;
}) {
  if (phase === 'idle') return null;
  return <Light phase={phase} clear={clear} />;
}

function Light({ phase, clear }: { phase: EndingPhase; clear: boolean }) {
  const light = useRef<HTMLSpanElement>(null);
  // A board that opens on its result was never lit here.
  const [out, setOut] = useState(phase === 'over');
  useEffect(() => {
    if (phase !== 'over' || out) return;
    const timer = setTimeout(
      () => {
        dropCanvases(light.current?.querySelectorAll('canvas') ?? []);
        setOut(true);
      },
      prefersReducedMotion() ? 0 : MOTION.endingLightOut,
    );
    return () => clearTimeout(timer);
  }, [phase, out]);
  // Drawn for the board's own width, and again when that changes.
  useLayoutEffect(() => {
    const element = light.current;
    const frame = element?.closest<HTMLElement>('.escape-frame');
    if (!element || !frame) return;
    let drawn = 0;
    const draw = () => {
      const width = frame.clientWidth;
      if (!width || width === drawn) return;
      drawn = width;
      element.style.setProperty(
        '--light-margin',
        `${(-100 * LIGHT_MARGIN) / width}%`,
      );
      drawFrameLight([...element.querySelectorAll('canvas')], width);
    };
    draw();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(draw);
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const element = light.current;
    const frame = element?.closest<HTMLElement>('.escape-frame');
    if (!element || !frame) return;
    frame.dataset.ending = phase;
    frame.toggleAttribute('data-way-clear', clear);
    const stop =
      phase === 'playing' && typeof frame.animate === 'function'
        ? playEscapeEnding(
            frame,
            [...element.querySelectorAll('canvas')],
            clear,
          )
        : undefined;
    return () => {
      stop?.();
      delete frame.dataset.ending;
      frame.removeAttribute('data-way-clear');
    };
  }, [phase, clear]);
  return (
    <span
      className={out ? undefined : 'escape-light'}
      aria-hidden="true"
      hidden={out}
      ref={light}
    >
      {!out && LAYERS.map((layer) => <canvas key={layer} data-layer={layer} />)}
    </span>
  );
}
