'use client';

import {
  useLayoutEffect,
  useCallback,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { useReducedMotion } from '@/hooks/use-motion';
import type { SealBoard } from '@/lib/puzzles/boards/boards';
import {
  cellAt,
  cellUnder,
  layoutOf,
  placeOf,
  type Cell,
} from '@/lib/puzzles/boards/mask';
import {
  barrierProgress,
  focusedGroup,
  groupAt,
  mayForm,
  moveSeal,
  sealSolved,
  wardList,
  type SealPlay,
} from '@/lib/puzzles/seal/play';
import { Barrier } from '@/components/rite/art/ward-frame';
import { Studs } from '@/components/rite/art/stone-marks';
import { useStoneEffects } from './use-stone-effects';
import { playCue } from './board-audio';
import { SealLegend, SealTray, Stone, wardColors } from './seal-stones';
export { SealRules } from './seal-stones';

type Pulse = (
  effect:
    | 'stone'
    | 'step'
    | 'back'
    | 'cancel'
    | 'gap'
    | 'lift'
    | 'link'
    | 'win'
    | 'reset'
    | 'switch',
  cells?: Cell[],
) => void;
type Props = {
  board: SealBoard;
  state: SealPlay;
  send: (step: string) => void;
  disabled: boolean;
  quiet?: boolean;
  entry?: boolean;
  reset?: number;
};

type Stroke = {
  pointer: number;
  cell: Cell;
  steps: string[];
  base: SealPlay;
  current: SealPlay;
  blocked: boolean;
};

// A committed transition has one cause, including when Undo goes the other
// way. Selection and additions during a drag already played under the finger.
function announce(
  pulse: Pulse,
  before: SealPlay,
  after: SealPlay,
  previewed: boolean,
) {
  const removed = before.groups.find(
    (g) => !after.groups.some((other) => other.id === g.id),
  );
  if (removed) {
    pulse(
      removed.formed ? 'lift' : previewed ? 'cancel' : 'back',
      removed.cells,
    );
    return;
  }
  const group = after.groups.find((g) => {
    const earlier = before.groups.find((other) => other.id === g.id);
    return (
      !earlier ||
      earlier.formed !== g.formed ||
      earlier.cells.join() !== g.cells.join()
    );
  });
  if (!group) return;
  const old = before.groups.find((g) => g.id === group.id);
  if (group.formed && !old?.formed) pulse('link', group.cells);
  else if (old?.formed && !group.formed) pulse('lift', old.cells);
  else if (!previewed) {
    const lost = old?.cells.filter((cell) => !group.cells.includes(cell));
    if (lost?.length) pulse('back', lost);
    else pulse('step', group.cells);
  }
}

export function SealPlayer({
  board,
  state,
  send,
  disabled,
  quiet = false,
  entry = false,
  reset = 0,
}: Props) {
  const { seal } = wardList(board);
  const { grid } = seal;
  const root = useRef<HTMLDivElement>(null);
  const stroke = useRef<Stroke | null>(null);
  const [preview, setPreview] = useState<SealPlay>();
  const [extend, setExtend] = useState(false);
  const reduced = useReducedMotion();
  const edited = useRef(false);
  const previous = useRef<{ board: SealBoard; state: SealPlay; reset: number }>(
    null,
  );
  const shown = preview ?? state;
  const group = focusedGroup(shown);
  const colors = wardColors(seal, shown);
  const progress = barrierProgress(board, state);
  const locked = disabled || quiet;
  const { layer, show } = useStoneEffects(grid, reduced || quiet);
  const pulse = useCallback<Pulse>(
    (effect, cells) => {
      if (document.hidden || quiet) return;
      playCue(`seal-${effect}`);
      show(`seal-${effect}`, cells);
    },
    [show, quiet],
  );
  useLayoutEffect(() => {
    const old = previous.current;
    previous.current = { board, state, reset };
    const local = edited.current;
    edited.current = false;
    if (locked || stroke.current?.base !== state) {
      stroke.current = null;
      setPreview(undefined);
    }
    if (
      locked ||
      old?.state.focus !== state.focus ||
      focusedGroup(state)?.formed
    )
      setExtend(false);
    if (!root.current || quiet) return;
    if (!old) {
      if (entry && !state.groups.length) pulse('switch');
      return;
    }
    if (old.board !== board) return;
    if (old.reset !== reset) {
      pulse('reset');
    } else if (old.state !== state) {
      announce(pulse, old.state, state, local);
      if (sealSolved(board, state) && !sealSolved(board, old.state))
        pulse('win');
    }
  }, [state, board, entry, reset, quiet, locked, pulse]);
  function commit(steps: string[]) {
    if (!steps.length) return;
    edited.current = true;
    steps.forEach((step) => send(step));
  }
  function select(cell: Cell, pointer: number) {
    if (locked || stroke.current) return;
    const owner = groupAt(state, cell);
    let step = 'w' + cell;
    if (pointer < 0 && extend && group && !owner) {
      const from = grid
        .neighbors(cell)
        .find((near) => group.cells.includes(near));
      if (!from) {
        pulse('gap', [cell]);
        return;
      }
      step = 'w' + from + '>' + cell;
    }
    const next = moveSeal(board, state, step);
    if (!next && !owner) {
      pulse('gap', [cell]);
      return;
    }
    pulse(step.includes('>') ? 'step' : 'stone', [cell]);
    const steps = next ? [step] : [];
    if (pointer < 0) {
      commit(steps);
      return;
    }
    stroke.current = {
      pointer,
      cell,
      steps,
      base: state,
      current: next ?? state,
      blocked: false,
    };
    setPreview(next ?? state);
  }
  function navigate(event: KeyboardEvent<HTMLButtonElement>) {
    const cell = (event.target as HTMLElement).dataset.cell;
    if (!grid.has(cell)) return;
    const { x, y } = placeOf(cell);
    const target: Record<string, Cell> = {
      ArrowUp: cellAt(x, y - 1),
      ArrowDown: cellAt(x, y + 1),
      ArrowLeft: cellAt(x - 1, y),
      ArrowRight: cellAt(x + 1, y),
    };
    if (event.key === 'Escape') setExtend(false);
    if (!Object.hasOwn(target, event.key)) return;
    event.preventDefault();
    root.current
      ?.querySelector<HTMLElement>('[data-cell="' + target[event.key] + '"]')
      ?.focus();
  }
  function down(event: PointerEvent<HTMLFieldSetElement>) {
    if (locked || event.button !== 0 || stroke.current) return;
    const cell = (event.target as Element).closest<HTMLElement>('[data-cell]')
      ?.dataset.cell;
    if (!grid.has(cell)) return;
    setExtend(false);
    event.currentTarget.setPointerCapture(event.pointerId);
    select(cell, event.pointerId);
  }
  function between(drag: Stroke, to?: Cell) {
    if (drag.cell === to || drag.blocked || focusedGroup(drag.current)?.formed)
      return;
    const reject = () => {
      drag.blocked = true;
      pulse('gap', [drag.cell]);
    };
    if (!to) return reject();
    const { x, y } = placeOf(drag.cell);
    const end = placeOf(to);
    const dx = end.x - x,
      dy = end.y - y;
    if (dx && dy) return reject();
    for (let i = 1; i <= Math.abs(dx || dy); i++) {
      const next = cellAt(x + i * Math.sign(dx), y + i * Math.sign(dy));
      if (!focusedGroup(drag.current)?.cells.includes(next)) {
        const step = 'w' + drag.cell + '>' + next;
        const moved = moveSeal(board, drag.current, step);
        if (!moved) return reject();
        drag.current = moved;
        drag.steps.push(step);
        pulse('step', [next]);
        setPreview(moved);
        if (focusedGroup(moved)?.formed) break;
      }
      drag.cell = next;
    }
  }
  function move(event: PointerEvent<HTMLFieldSetElement>) {
    const drag = stroke.current;
    if (!drag || drag.pointer !== event.pointerId || locked) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const layout = layoutOf(grid, bounds);
    const samples = event.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const point of [...samples, event.nativeEvent]) {
      between(
        drag,
        cellUnder(grid, layout, {
          x: point.clientX - bounds.left,
          y: point.clientY - bounds.top,
        }),
      );
    }
  }
  function release(event: PointerEvent<HTMLFieldSetElement>, keep: boolean) {
    const drag = stroke.current;
    if (!drag || drag.pointer !== event.pointerId) return;
    if (keep && !locked) {
      move(event);
      commit(drag.steps);
    }
    stroke.current = null;
    setPreview(undefined);
  }
  return (
    <div className="seal-play" ref={root}>
      <SealLegend board={board} />
      <SealTray seal={seal} state={state} />
      <div
        className="seal-case stone-frame"
        style={{ maxWidth: Math.min(500, (500 * grid.width) / grid.height) }}
      >
        <Studs />
        <Barrier
          shares={
            board.sigils?.[0]?.cells.length ??
            (board.shapes?.from === 'set'
              ? board.shapes.list.length
              : board.size
                ? grid.cells.length / board.size
                : 0)
          }
          aspect={grid.width / grid.height}
          progress={progress}
          still={reduced || quiet}
          reset={!state.groups.length}
        />
        <fieldset
          className="seal-grid stone-grid"
          aria-label="Ward stones"
          style={{
            aspectRatio: grid.width + '/' + grid.height,
            gridTemplateColumns: 'repeat(' + grid.width + ',1fr)',
            gridTemplateRows: 'repeat(' + grid.height + ',1fr)',
          }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={(event) => release(event, true)}
          onPointerCancel={(event) => release(event, false)}
          onLostPointerCapture={(event) => release(event, false)}
        >
          {grid.cells.map((cell) => {
            const owner = groupAt(shown, cell);
            return (
              <Stone
                key={cell}
                cell={cell}
                group={owner}
                tint={owner ? colors[shown.groups.indexOf(owner)] : ''}
                focused={!!owner && owner === group}
                seal={seal}
                disabled={locked}
                activate={() => select(cell, -1)}
                navigate={navigate}
              />
            );
          })}
          <div aria-hidden="true" ref={layer} className="stone-effects" />
        </fieldset>
      </div>
      <output>
        {progress === 1
          ? 'The barrier holds'
          : 'Barrier · ' + Math.round(100 * progress) + '%'}
      </output>
      {!quiet && (
        <div className="seal-actions">
          {group && !group.formed && (
            <button
              title="Extend with the keyboard"
              type="button"
              className="secondary"
              disabled={locked || !!preview}
              aria-pressed={extend}
              onClick={() => setExtend(!extend)}
            >
              Extend
            </button>
          )}
          {mayForm(board, shown) && (
            <button
              type="button"
              className="secondary"
              disabled={locked || !!preview}
              onClick={() => commit(['wf'])}
            >
              Form ward
            </button>
          )}
          {group && (
            <button
              type="button"
              className="secondary"
              disabled={locked || !!preview}
              onClick={() => commit([group.formed ? 'wl' : 'we'])}
            >
              {group.formed ? 'Lift ward' : 'Erase draft'}
            </button>
          )}
        </div>
      )}
      {extend && (
        <p className="hint">
          Move with the arrow keys. Press Enter to add a stone or Escape to
          stop.
        </p>
      )}
    </div>
  );
}
