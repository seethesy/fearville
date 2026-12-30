'use client';
import {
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
import { SoulsArt, soulColor } from './souls-stroke';
import { Studs, stonePosition } from '@/components/rite/art/stone-marks';
import { useStoneEffects } from './use-stone-effects';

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

  const { layer, show } = useStoneEffects(grid, !motion);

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
        show('souls-switch');
      }
    }
    if (disabled || silent || restart) pointer.current = null;
    if (!motion)
      root.current?.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    if (silent) return;
    if (restart) {
      playCue('souls-reset');
      show('souls-reset');
    } else if (before !== state) {
      // Live moves are sounded in the input handler. Only Undo comes
      // back through props with a different position. Echoes are quiet.
      const restored = paths.routes.findIndex(
        (route, i) => route && route.join() !== before.paths.routes[i]?.join(),
      );
      if (restored >= 0) {
        playCue('souls-link');
        show('souls-link', paths.routes[restored]!);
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
        if (!drafts[i].length) {
          playCue('souls-cancel');
          show('souls-cancel', before.drafts[i], [soulColor(board, i)]);
        } else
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
    show,
    board,
    paths.routes,
    drafts,
    motion,
  ]);

  function refuse(cell?: Cell, crossed = false) {
    if (!silent) playCue(crossed ? 'souls-cross' : 'souls-gap');
    const at = cell ?? pointer.current?.last;
    if (at) show(crossed ? 'souls-cross' : 'souls-gap', [at]);
    if (pointer.current) pointer.current.stopped = true;
  }

  function edit(action: Parameters<typeof soulStep>[1], cell: Cell) {
    if (disabled || quiet) return;
    const before = current.current;
    const step = soulStep(before, action, cell);
    const next = moveSouls(board, before, step);
    if (!next)
      return refuse(
        cell,
        before.paths.routes.some((route) => route?.includes(cell)) ||
          before.drafts.some((route) => route.includes(cell)),
      );
    current.current = next;
    send(step);
    const pair = before.active;
    if (next.warning) {
      setNotice((n) => n + 1);
      refuse(cell);
    } else if (action === 'start') {
      const grave = board.pairs[next.active].grave === cell;
      if (
        !silent &&
        !before.paths.routes[next.active] &&
        !before.drafts[next.active].length
      )
        playCue(grave ? 'souls-grave' : 'souls-soul');
      show(
        grave ? 'souls-grave' : 'souls-soul',
        [cell],
        [soulColor(board, next.active)],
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
          show(
            'souls-win',
            board.pairs.map((p) => p.grave),
            board.pairs.map((_, i) => soulColor(board, i)),
          );
        } else show('souls-link', next.paths.routes[pair]!);
      }
    } else if (action !== 'resume') {
      if (!silent) playCue('souls-cancel');
      const index = endpoint(board, cell);
      show(
        'souls-cancel',
        action === 'clear'
          ? (before.paths.routes[index] ?? [cell])
          : before.drafts[index],
        [soulColor(board, index)],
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
    else refuse(cell);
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
      <div className="stone-frame">
        <Studs />
        <div
          className="souls-board stone-grid"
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
              board.pairs[
                paths.routes.findIndex((path) => path?.includes(cell))
              ];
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
                style={{
                  backgroundPosition: stonePosition(x, y, grid.width),
                  gridRow: y + 1,
                  gridColumn: x + 1,
                }}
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
            {...{ board, grid, state, motion, disabled, linked, drawing }}
          />
          <div className="stone-effects" ref={layer} aria-hidden="true" />
        </div>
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
