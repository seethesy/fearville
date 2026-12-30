import type { KeyboardEventHandler } from 'react';
import { Repeat } from 'lucide-react';
import type { SealBoard } from '@/lib/puzzles/boards/boards';
import { cellAt, placeOf, type Cell } from '@/lib/puzzles/boards/mask';
import {
  formedWards,
  wardList,
  type SealPlay,
  type StoneGroup,
} from '@/lib/puzzles/seal/play';
import { rulesOf, type Seal } from '@/lib/puzzles/seal/rules';
import { Sigil, stonePosition } from '@/components/rite/art/stone-marks';
import { SEAL_SIGILS, SOUL_MARKS } from '@/lib/puzzles/boards/marks';

function Mark({ name }: { name: string }) {
  const mark = SEAL_SIGILS.find((m) => m.sigil === name);
  return mark ? (
    <Sigil mark={name} color={mark.color} />
  ) : (
    <span>{name.slice(0, 1)}</span>
  );
}

const wardColor = (index: number) =>
  'var(--sigil-' + SOUL_MARKS[index % SOUL_MARKS.length].color + ')';

// A unique shape keeps its tray color even if an earlier ward is lifted.
// Reusable shapes need separate colors for different groups of stones.
export function wardColors(seal: Seal, state: SealPlay) {
  const shapes = seal.copies ? [...seal.copies.keys()] : [];
  return state.groups.map((group, i) => {
    if (group.formed && shapes.length) {
      const shape = seal.shapeOf(group.cells);
      if (seal.copies?.get(shape) === 1)
        return wardColor(shapes.indexOf(shape));
    }
    return wardColor(i);
  });
}

function Zone({
  x,
  y,
  group,
  tint,
  focused,
}: {
  x: number;
  y: number;
  group: StoneGroup;
  tint: string;
  focused: boolean;
}) {
  const has = (x: number, y: number) => group.cells.includes(cellAt(x, y));
  const edges = [
    has(x - 1, y) ? '' : 'M4 0v100',
    has(x + 1, y) ? '' : 'M96 0v100',
    has(x, y - 1) ? '' : 'M0 4h100',
    has(x, y + 1) ? '' : 'M0 96h100',
  ].join(' ');
  const color = group.formed
    ? tint
    : focused
      ? 'var(--gold-top)'
      : 'var(--soft)';
  return (
    <svg
      className="seal-zone"
      viewBox="0 0 100 100"
      aria-hidden="true"
      color={color}
    >
      <rect
        width="100"
        height="100"
        fill="currentColor"
        opacity={focused ? 0.32 : 0.22}
      />
      <path
        d={edges}
        fill="none"
        stroke="currentColor"
        strokeWidth={focused ? 6 : 4.5}
        strokeDasharray={group.formed ? undefined : '11 7'}
      />
    </svg>
  );
}

function Outline({ shape }: { shape: string }) {
  const rows = shape.split('/');
  return (
    <svg
      className="seal-outline"
      viewBox={'0 0 ' + rows[0].length * 10 + ' ' + rows.length * 10}
      aria-hidden
    >
      {rows.map((row, y) =>
        row
          .split('')
          .map(
            (stone, x) =>
              stone === '#' && (
                <rect
                  key={x}
                  x={x * 10 + 0.8}
                  y={y * 10 + 0.8}
                  rx={1}
                  width={8.4}
                  height={8.4}
                  fill="currentColor"
                />
              ),
          ),
      )}
    </svg>
  );
}

function outlineName(shape: string) {
  return shape
    .split('/')
    .map((row) =>
      row
        .split('')
        .map((cell) => (cell === '#' ? 'filled' : 'empty'))
        .join(' '),
    )
    .join(', ');
}

function Legend({ board }: { board: SealBoard }) {
  return (
    board.sigils && (
      <span className="seal-legend">
        {board.sigils.map(({ sigil }) => (
          <span key={sigil}>
            <Mark name={sigil} />
            {sigil}
          </span>
        ))}
      </span>
    )
  );
}

export function SealRules({ board }: { board: SealBoard }) {
  return (
    <>
      <p>
        Seal every stone to protect Fearville. Tap a free stone to start a
        draft. Drag from any stone in it to add neighbors along an edge. Cross
        back through your draft to branch out. Release to leave it in place.
      </p>
      <p>
        A finished ward seals itself. If it can grow, choose Form ward or keep
        drawing. Select a group to erase a draft or lift a ward. For keyboard
        play, choose Extend and use Enter on an adjoining stone. Escape ends
        Extend.
      </p>
      {rulesOf(board).map(({ name, text }) => (
        <p key={name}>
          <strong>{name}</strong> · {text}
        </p>
      ))}
      {board.sigils && (
        <p>
          Gather these marks once in each ward <Legend board={board} />
        </p>
      )}
      {board.size && (
        <p>
          Count the starting stone. Add {board.size - 1} more to complete its
          ward.
        </p>
      )}
      {board.shapes && (
        <SealTray seal={wardList(board).seal} state={{ groups: [] }} />
      )}
      {board.shapes && (
        <p>
          {board.shapes.from === 'bank'
            ? 'The repeat symbol means you can draw the same shape again.'
            : 'Each ward uses one copy. Lift it to return that copy to the set.'}
        </p>
      )}
      {board.echo && (
        <p>
          For example, if the first ward is an L, repeat the L throughout the
          barrier.
        </p>
      )}
      {board.numbers && (
        <p>
          A stone marked {board.numbers[0].size} counts itself among its{' '}
          {board.numbers[0].size} stones.
        </p>
      )}
      {board.outlines && (
        <p>
          Match the carving{' '}
          <Outline shape={board.outlines[0].shape.join('/')} /> anywhere within
          its ward.
        </p>
      )}
    </>
  );
}

export function SealTray({ seal, state }: { seal: Seal; state: SealPlay }) {
  if (!seal.copies) return null;
  const used = formedWards(state).map((cells) => seal.shapeOf(cells));
  return (
    <div className="seal-tray">
      {seal.board.shapes?.from === 'bank' ? 'Shape bank' : 'Ritual set'}
      {[...seal.copies].map(([shape, count], index) => {
        const left = count - used.filter((s) => s === shape).length;
        return (
          <span
            key={shape}
            data-spent={!left}
            style={
              !left && count === 1
                ? { color: wardColor(index), borderColor: 'currentColor' }
                : undefined
            }
          >
            <span className="sr-only">
              {outlineName(shape) +
                (left === Infinity ? ', unlimited' : ', ' + left + ' left')}
            </span>
            <Outline shape={shape} />
            {left === Infinity ? (
              <Repeat aria-hidden size={16} />
            ) : (
              <b className="figure">×{left}</b>
            )}
          </span>
        );
      })}
    </div>
  );
}

export function SealLegend({ board }: { board: SealBoard }) {
  return (
    <div className="seal-legend">
      {board.size && <span>{board.size} per ward</span>}
      {board.echo && <span>Echo wards</span>}
      {board.sigils && (
        <>
          One each <Legend board={board} />
        </>
      )}
    </div>
  );
}

export function Stone({
  cell,
  seal,
  group,
  tint,
  focused,
  disabled,
  activate,
  navigate,
}: {
  cell: Cell;
  seal: Seal;
  group?: StoneGroup;
  tint: string;
  focused: boolean;
  disabled: boolean;
  activate: () => void;
  navigate: KeyboardEventHandler<HTMLButtonElement>;
}) {
  const { x, y } = placeOf(cell);
  const sigil = seal.board.sigils?.[seal.sigilAt.get(cell) ?? -1]?.sigil;
  const number = seal.sizeAt.get(cell);
  const shape = seal.shapeAt.get(cell);
  const status = group?.formed ? 'Ward' : group ? 'Draft' : 'Free';
  return (
    <button
      type="button"
      disabled={disabled}
      data-cell={cell}
      onKeyDown={navigate}
      data-status={status}
      aria-pressed={focused}
      aria-label={[
        'Stone ' + (x + 1) + ', ' + (y + 1),
        sigil,
        number,
        shape && outlineName(shape),
        status,
        group && group.id,
      ]
        .filter(Boolean)
        .join(' · ')}
      className="seal-stone"
      style={{
        gridColumn: x + 1,
        gridRow: y + 1,
        backgroundPosition: stonePosition(x, y, seal.grid.width),
      }}
      onClick={(event) => {
        if (event.detail === 0) activate();
      }}
    >
      {group && <Zone {...{ x, y, group, tint, focused }} />}
      {sigil && <Mark name={sigil} />}
      {number && <b className="figure">{number}</b>}
      {shape && <Outline shape={shape} />}
    </button>
  );
}
