import { useLayoutEffect, useRef } from 'react';
import type { SoulsBoard } from '@/lib/puzzles/boards/boards';
import { SOUL_MARKS } from '@/lib/puzzles/boards/marks';
import { soulsSolved, type SoulsPlay } from '@/lib/puzzles/souls/play';
import { placeOf, type Cell, type Grid } from '@/lib/puzzles/boards/mask';

function center(cell: Cell) {
  const { x, y } = placeOf(cell);
  return { x: x * 100 + 50, y: y * 100 + 50 };
}
const coordinates = (cell: Cell) => {
  const { x, y } = center(cell);
  return x + ',' + y;
};

type Flow = { path: readonly Cell[]; head: number };

/** Keep the same fractional head through direction changes, retaining the
 * disappearing end until the head has actually travelled back over it. */
function SoulsStroke({
  path,
  moving,
  active,
  completed,
}: {
  path: readonly Cell[];
  moving: boolean;
  active: boolean;
  completed: boolean;
}) {
  const stroke = useRef<SVGPolylineElement>(null);
  const tip = useRef<SVGGElement>(null);
  const flow = useRef<Flow>({ path, head: path.length - 1 });
  useLayoutEffect(() => {
    const line = stroke.current;
    const pearl = tip.current;
    if (!line || !pearl || !path.length) {
      flow.current = { path, head: 0 };
      return;
    }
    const group = line.parentElement!;
    const pair = group.parentElement!;
    const old = flow.current;
    const goal = path.length - 1;
    const route = path.every((at, i) => old.path[i] === at) ? old.path : path;
    let head = !moving
      ? goal
      : old.path[0] === path[0]
        ? Math.min(old.head, route.length - 1)
        : 0;
    let frame = 0;
    let last = performance.now();
    function draw(now: number) {
      const left = goal - head;
      const speed = Math.max(0.016, Math.abs(left) * 0.012);
      head +=
        Math.sign(left) *
        Math.min(Math.abs(left), speed * Math.max(0, Math.min(55, now - last)));
      last = now;
      const i = Math.floor(head);
      const a = center(route[i]);
      const b = center(route[i + 1] ?? route[i]);
      const x = a.x + (b.x - a.x) * (head - i);
      const y = a.y + (b.y - a.y) * (head - i);
      line!.setAttribute(
        'points',
        [...route.slice(0, i + 1).map(coordinates), x + ',' + y].join(' '),
      );
      pearl!.setAttribute('transform', 'translate(' + x + ' ' + y + ')');
      flow.current = { path: head === goal ? path : route, head };
      if (head !== goal) frame = requestAnimationFrame(draw);
      group.style.visibility =
        completed && head === goal ? 'hidden' : 'visible';
      pair.toggleAttribute('data-arriving', completed && head !== goal);
    }
    draw(last);
    return () => {
      cancelAnimationFrame(frame);
      pair.removeAttribute('data-arriving');
    };
  }, [path, moving, completed]);
  if (!path.length) return null;
  return (
    <g opacity={active || completed ? 1 : 0.55}>
      <polyline ref={stroke} className="souls-trace" />
      <g ref={tip}>
        {active ? (
          <g className="souls-pearl">
            <circle r="11" fill="currentColor" />
            <circle r="5" fill="var(--bright)" />
          </g>
        ) : (
          <circle
            r="7"
            fill="var(--night)"
            stroke="currentColor"
            strokeWidth="4"
          />
        )}
      </g>
    </g>
  );
}

/** A separate, stable element for each pair keeps the other pulses in
 * phase when a route is lifted. All paths are oriented toward the grave. */
function GuidedPath({
  path,
  soul,
  pair,
  pulse,
  linked,
}: {
  path: readonly Cell[];
  soul: Cell;
  pair: number;
  pulse: boolean;
  linked: boolean;
}) {
  const ordered = path[0] === soul ? path : [...path].reverse();
  const line = 'M' + ordered.map(coordinates).join(' L');
  const glow = useRef<SVGCircleElement>(null);
  // SVG time starts with the board. Start each pulse on its own insertion
  // so a connection made later never first appears halfway to the grave.
  useLayoutEffect(() => {
    if (!pulse) return;
    for (const animation of glow.current?.querySelectorAll<SVGAnimationElement>(
      'animateMotion, animate',
    ) ?? [])
      animation.beginElementAt(0.3 + pair * 0.83);
  }, [pulse, line, pair]);
  return (
    <g className="souls-guided-path" opacity={pulse ? 1 : 0.72}>
      <path d={line} className="souls-trace" />
      <path d={line} className="souls-heart" />
      {linked && (
        <path
          key={'link' + line}
          d={line}
          pathLength="1"
          className="souls-stitch"
        />
      )}
      {pulse && (
        <circle
          key={line}
          ref={glow}
          className="souls-pulse"
          fill="var(--bright)"
          r="7"
          opacity="0"
        >
          <animateMotion
            path={line}
            begin="indefinite"
            dur="7s"
            keyPoints="0;1;1"
            keyTimes="0;0.32;1"
            calcMode="linear"
            repeatCount="indefinite"
          />
          <animate
            attributeName="opacity"
            values="0;1;1;0;0"
            keyTimes="0;0.04;0.28;0.32;1"
            begin="indefinite"
            dur="7s"
            repeatCount="indefinite"
          />
        </circle>
      )}
    </g>
  );
}

function SoulMark({ mark, grave }: { mark: string; grave: boolean }) {
  const icon: Record<string, string> = {
    moon: 'M5 -13 A14 14 0 1 0 12 7 A12 12 0 0 1 5 -13Z',
    star: 'M0 -16 L4 -5 15 -5 6 2 10 14 0 7 -10 14 -6 2 -15 -5 -4 -5Z',
    sun: 'M-8 0A8 8 0 1 0 8 0A8 8 0 1 0 -8 0M0 -17V-13M0 17V13M-17 0H-13M17 0H13M-12 -12L-9 -9M12 -12L9 -9M12 12L9 9M-12 12L-9 9',
    eye: 'M-16 0 Q0 -20 16 0 Q0 20 -16 0ZM-4 0 A4 4 0 1 0 4 0 A4 4 0 1 0 -4 0',
    leaf: 'M-10 10 Q-21 -10 13 -14 Q15 19 -10 10 L5 -6 M-10 10 L-16 16',
    diamond: 'M0 -16L13 0 0 16 -13 0Z',
    flame: 'M-3 -16 Q13 -8 11 5 Q10 16 0 16 Q-16 15 -11 -6 L-5 0Q0 -4 -3 -16Z',
  };
  return (
    <g>
      {grave ? (
        <g strokeWidth="3" fill="var(--slate)" stroke="var(--edge)">
          <path d="M-28 31V-8A28 28 0 0 1 28 -8V31Z" />
          <path d="M-33 31H33V37H-33Z" />
          <path
            d="M-22 24V-8A22 22 0 0 1 22 -8V24"
            stroke="currentColor"
            opacity=".46"
          />
        </g>
      ) : (
        <g>
          <path
            fill="currentColor"
            d="M-38 14Q-27 5 -28 -9A28 28 0 0 1 28 -9Q28 5 38 14L27 10 Q28 26 11 31 L-24 38Q-12 32 -23 20L-27 10Z"
          />
          <g fill="var(--night)">
            <ellipse cx="-9" cy="-15" rx="4" ry="7" />
            <ellipse cx="9" cy="-15" rx="4" ry="7" />
            <circle cy="10" r="17" />
          </g>
        </g>
      )}
      <g transform={grave ? 'translate(0 1)' : 'translate(0 10) scale(.78)'}>
        {Object.hasOwn(icon, mark) ? (
          <path
            d={icon[mark]}
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            fill="none"
          />
        ) : (
          <text fill="currentColor" fontSize="26" textAnchor="middle" y="9">
            {mark[0]}
          </text>
        )}
      </g>
    </g>
  );
}

export function SoulsArt({
  board,
  grid,
  state,
  motion,
  disabled,
  linked,
  drawing,
  finale,
}: {
  board: SoulsBoard;
  grid: Grid;
  state: SoulsPlay;
  motion: boolean;
  disabled: boolean;
  linked?: number;
  drawing: boolean;
  finale: boolean;
}) {
  const { paths, drafts, active } = state;
  const solved = soulsSolved(state);
  return (
    <svg
      viewBox={'0 0 ' + grid.width * 100 + ' ' + grid.height * 100}
      aria-hidden="true"
    >
      {board.pairs.map(({ mark, soul, grave }, i) => {
        const route = paths.routes[i];
        const draft = drafts[i];
        const color =
          SOUL_MARKS.find((m) => m.mark === mark)?.color ??
          SOUL_MARKS[i % SOUL_MARKS.length].color;
        return (
          <g key={mark} data-route={i} color={'var(--sigil-' + color + ')'}>
            {route && (
              <GuidedPath
                path={route}
                soul={soul}
                pair={i}
                linked={motion && linked === i && !draft.length}
                pulse={motion && !disabled && !draft.length}
              />
            )}
            <SoulsStroke
              path={draft.length ? draft : (route ?? draft)}
              completed={!!route && !draft.length}
              moving={motion && (i === active || linked === i)}
              active={i === active && drawing && !disabled}
            />
            {[soul, grave].map((cell) => {
              const { x, y } = center(cell);
              return (
                <g key={cell} transform={'translate(' + x + ' ' + y + ')'}>
                  <g data-mark={cell}>
                    <SoulMark mark={mark} grave={cell === grave} />
                  </g>
                  <circle
                    data-orbit={cell}
                    r="44"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    opacity="0"
                    strokeDasharray="65 15"
                  />
                  {motion && finale && solved && cell === grave && (
                    <g
                      className="souls-rise"
                      style={{
                        animationDelay: i * 65 + 'ms',
                        animationDuration: 2000 - i * 65 + 'ms',
                      }}
                    >
                      <path
                        fill="currentColor"
                        d="M0 -24L5 -5 19 0 5 5 0 30 -5 5 -19 0 -5 -5Z"
                      />
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        );
      })}
      {Array.from({ length: grid.width }, (_, i) => (
        <g key={i} className="souls-shade" opacity="0">
          <rect
            x={i * 100}
            width="101"
            height={grid.height * 100}
            fill="var(--night)"
          />
          <path
            d={'M' + i * 100 + ' 0h100'}
            stroke="var(--sigil-cyan)"
            strokeWidth="2"
          />
          <path
            transform={'translate(' + (i * 100 + 50) + ' 0)'}
            d="M0 -12L3 -3 16 0 3 3 0 12 -3 3 -16 0 -3 -3Z"
            fill="var(--bright)"
          />
        </g>
      ))}
    </svg>
  );
}
