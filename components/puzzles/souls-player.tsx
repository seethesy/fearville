'use client';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from 'react';
import { useReducedMotion } from '@/hooks/use-motion';
import type { SoulsBoard } from '@/lib/puzzles/boards/boards';
import {
  cellUnder,
  gridOf,
  isStep,
  layoutOf,
  placeOf,
  type Cell,
} from '@/lib/puzzles/boards/mask';

import {
  across,
  endpoint,
  moveSouls,
  soulsSolved,
  soulStep,
  type SoulsPlay,
} from '@/lib/puzzles/souls/play';
import { playCue } from './board-audio';
import { SoulsArt } from './souls-stroke';

type Props = {
  board: SoulsBoard;
  state: SoulsPlay;
  send: (step: string) => void;
  disabled: boolean;
  quiet?: boolean;
  entry?: boolean;
  reset?: number;
};

type Gesture = {
  id: number;
  start: Cell;
  last: Cell;
  moved: boolean;
  stopped: boolean;
};
const warnings = {
  partner: 'Incorrect path. The marks do not match.',
  sealed: 'Incorrect path. Another soul can no longer reach its grave.',
  unsure: 'This path could not be checked. Try another route.',
};

function useVisibility() {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const changed = () => setVisible(!document.hidden);
    changed();
    document.addEventListener('visibilitychange', changed);
    return () => document.removeEventListener('visibilitychange', changed);
  }, []);
  return visible;
}

export function SoulsPlayer({
  board,
  state,
  disabled,
  send,
  quiet = false,
  entry = false,
  reset = 0,
}: Props) {
  const grid = useMemo(() => gridOf(board.mask), [board]);
  const reduced = useReducedMotion();
  const visible = useVisibility();
  const current = useRef(state);
  const root = useRef<HTMLDivElement>(null);
  const pointer = useRef<Gesture | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [linked, setLinked] = useState<number>();
  const [notice, setNotice] = useState(0);
  const previousReset = useRef(reset);
  const entered = useRef(false);
  const silent = quiet || !visible;
  const motion = !silent && !reduced;
  const { paths, drafts, active, warning } = state;
  const selected = drafts[active]?.[0];

  const [finale, setFinale] = useState(false);

  const animate = useCallback(
    (frames: Keyframe[], duration: number, selector?: string) => {
      if (!motion) return;
      const element = selector
        ? root.current?.querySelector(selector)
        : root.current;
      element?.animate(frames, { duration, easing: 'ease-out' });
    },
    [motion],
  );
  function stop() {
    pointer.current = null;
    setDrawing(false);
  }

  useLayoutEffect(() => {
    const before = current.current;
    current.current = state;
    const restart = previousReset.current !== reset;
    previousReset.current = reset;
    if (!entered.current) {
      entered.current = true;
      if (entry && !silent && !document.hidden) {
        playCue('souls-switch');
        if (motion) {
          // Duskfall uncovers each column from the top, right to left.
          const shades = root.current?.querySelectorAll('.souls-shade');
          shades?.forEach((shade, column) => {
            const delay =
              shades.length === 1
                ? 0
                : 0.42 * (1 - column / (shades.length - 1));
            shade.animate(
              [
                { opacity: 1, transform: 'translateY(0)', offset: 0 },
                {
                  opacity: 1,
                  transform: 'translateY(0)',
                  offset: delay,
                  easing: 'ease-in-out',
                },
                { opacity: 1, transform: 'translateY(100%)', offset: 1 },
              ],
              { duration: 710 },
            );
          });
        }
      }
    }
    if (disabled || silent || restart) pointer.current = null;
    if (!motion)
      root.current?.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    if (silent) return;
    if (restart) {
      playCue('souls-reset');
      animate(
        [
          { transform: 'none' },
          { transform: 'rotate(-12deg) scale(.68)', opacity: 0.2 },
          { transform: 'none', opacity: 1 },
        ],
        540,
        'svg',
      );
    } else if (before !== state) {
      // Live moves are sounded in the input handler. Only Undo comes
      // back through props with a different position. Echoes are quiet.
      const restored = paths.routes.findIndex(
        (route, i) => route && route.join() !== before.paths.routes[i]?.join(),
      );
      if (restored >= 0) {
        playCue('souls-link');
        animate(
          [{ opacity: 0.3 }, { opacity: 1 }],
          1060,
          '[data-route="' + restored + '"]',
        );
      } else {
        const i = drafts.findIndex(
          (path, j) => path.join() !== before.drafts[j].join(),
        );
        if (i < 0) return;
        const delta =
          drafts[i].length -
          (before.paths.routes[i] && !paths.routes[i]
            ? before.paths.routes[i]!.length
            : before.drafts[i].length);
        if (!drafts[i].length) playCue('souls-cancel');
        else
          for (let n = 0; n < Math.abs(delta); n++)
            playCue(delta > 0 ? 'souls-step' : 'souls-back');
      }
    }
  }, [
    state,
    disabled,
    silent,
    reset,
    entry,
    animate,
    paths.routes,
    drafts,
    motion,
  ]);

  function refuse(crossed = false) {
    if (!silent) playCue(crossed ? 'souls-cross' : 'souls-gap');
    animate(
      [0, -4, 4, -3, 2, 0].map((x) => ({
        transform: 'translateX(' + x + 'px)',
      })),
      380,
    );
    if (pointer.current) pointer.current.stopped = true;
  }

  function edit(action: Parameters<typeof soulStep>[1], cell: Cell) {
    if (disabled || quiet) return;
    const before = current.current;
    const step = soulStep(before, action, cell);
    const next = moveSouls(board, before, step);
    if (!next)
      return refuse(
        before.paths.routes.some((route) => route?.includes(cell)) ||
          before.drafts.some((route) => route.includes(cell)),
      );
    current.current = next;
    send(step);
    const pair = before.active;
    if (next.warning) {
      setNotice((n) => n + 1);
      refuse();
    } else if (action === 'start') {
      const grave = board.pairs[next.active].grave === cell;
      if (
        !silent &&
        !before.paths.routes[next.active] &&
        !before.drafts[next.active].length
      )
        playCue(grave ? 'souls-grave' : 'souls-soul');
      animate(
        [
          { opacity: 1, transform: 'rotate(0deg)' },
          { opacity: 0, transform: 'rotate(300deg)' },
        ],
        grave ? 530 : 480,
        '[data-orbit="' + cell + '"]',
      );
    } else if (action === 'draw') {
      const done = next.active === -1;
      if (!silent)
        playCue(
          done || next.drafts[pair].length > before.drafts[pair].length
            ? 'souls-step'
            : 'souls-back',
        );
      if (done) {
        if (pointer.current) pointer.current.stopped = true;
        setLinked(pair);
        if (!silent) playCue('souls-link');
        if (soulsSolved(next)) {
          if (!silent) playCue('souls-win');
          setFinale(true);
        }
      }
    } else if (action !== 'resume') {
      if (!silent) playCue('souls-cancel');
      animate(
        [
          { opacity: 1, transform: 'scale(1)' },
          { opacity: 0, transform: 'scale(.12)' },
        ],
        420,
        '[data-mark="' + cell + '"]',
      );
    }
  }

  function choose(cell: Cell, drag = false) {
    const now = current.current;
    const tip = now.drafts[now.active]?.at(-1);
    const resume = now.drafts.findIndex((route) => route.at(-1) === cell);
    const end = endpoint(board, cell);
    if (resume >= 0) {
      if (resume !== now.active) edit('resume', cell);
    } else if (
      end >= 0 &&
      (drag ||
        !tip ||
        !isStep(grid, tip, cell) ||
        (end !== now.active &&
          (now.drafts[end][0] === cell || now.paths.routes[end])))
    ) {
      edit('start', cell);
    } else if (tip) edit('draw', cell);
    else refuse();
  }

  function travel(event: PointerEvent<HTMLDivElement>) {
    const drag = pointer.current;
    if (disabled || !drag || drag.id !== event.pointerId || drag.stopped)
      return;
    const rect = event.currentTarget.getBoundingClientRect();
    const layout = layoutOf(grid, rect);
    for (const sample of [
      ...(event.nativeEvent.getCoalescedEvents?.() ?? []),
      event.nativeEvent,
    ]) {
      if (drag.stopped) break;
      const to = cellUnder(grid, layout, {
        x: sample.clientX - rect.left,
        y: sample.clientY - rect.top,
      });
      if (!to) return refuse();
      if (drag.last === to) continue;
      if (!drag.moved) {
        drag.moved = true;
        setDrawing(true);
        choose(drag.start, true);
      }
      const cells = across(drag.last, to);
      if (!cells.length) return refuse();
      for (const cell of cells) {
        if (drag.stopped) break;
        edit('draw', cell);
        drag.last = cell;
      }
    }
  }
  return (
    <div className="souls-player" data-motion={motion}>
      <output className="souls-guided">
        {paths.routes.filter(Boolean).length} / {board.pairs.length} souls
        guided
      </output>
      <div
        className="souls-board"
        ref={root}
        style={{
          aspectRatio: grid.width + '/' + grid.height,
          gridTemplateColumns: 'repeat(' + grid.width + ',1fr)',
          gridTemplateRows: 'repeat(' + grid.height + ',1fr)',
        }}
        onPointerMove={travel}
        onPointerUp={(e) => {
          const drag = pointer.current;
          if (!drag || e.pointerId !== drag.id) return;
          travel(e);
          if (!drag.moved && !drag.stopped) choose(drag.start);
          stop();
        }}
        onPointerCancel={stop}
        onLostPointerCapture={stop}
      >
        {grid.cells.map((cell) => {
          const { x, y } = placeOf(cell);
          const pair = board.pairs[endpoint(board, cell)];
          const owner =
            board.pairs[drafts.findIndex((path) => path.includes(cell))] ??
            board.pairs[paths.routes.findIndex((path) => path?.includes(cell))];
          const label = pair
            ? pair.mark + (pair.soul === cell ? ' soul' : ' grave')
            : owner
              ? owner.mark + ' path'
              : 'empty';
          return (
            <button
              key={cell}
              type="button"
              aria-label={label + ', column ' + (x + 1) + ', row ' + (y + 1)}
              disabled={disabled || quiet}
              style={{ gridRow: y + 1, gridColumn: x + 1 }}
              onPointerDown={(e) => {
                if (pointer.current || e.button !== 0 || disabled || quiet)
                  return;
                pointer.current = {
                  id: e.pointerId,
                  start: cell,
                  last: cell,
                  moved: false,
                  stopped: false,
                };
                e.currentTarget.parentElement!.setPointerCapture(e.pointerId);
              }}
              onClick={(e) => {
                if (e.detail === 0) {
                  setDrawing(true);
                  choose(cell);
                }
              }}
            />
          );
        })}
        <SoulsArt
          {...{ board, grid, state, motion, disabled, linked, drawing, finale }}
        />
      </div>
      {warning && (
        <p className="error" role="alert" key={notice}>
          {warnings[warning]}
        </p>
      )}
      {selected && !disabled && !quiet && (
        <div className="souls-actions">
          <button
            type="button"
            className="secondary"
            onClick={() => edit('cancel', selected)}
          >
            Cancel draft
          </button>
          {paths.routes[active] && (
            <button
              type="button"
              className="danger"
              onClick={() => edit('clear', selected)}
            >
              Clear path
            </button>
          )}
        </div>
      )}
    </div>
  );
}
