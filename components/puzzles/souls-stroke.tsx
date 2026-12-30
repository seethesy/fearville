import { useLayoutEffect, useRef } from 'react';
import type { SoulsBoard } from '@/lib/puzzles/boards/boards';
import { SOUL_MARKS } from '@/lib/puzzles/boards/marks';
import { SoulMark } from '@/components/rite/art/stone-marks';
import type { SoulsPlay } from '@/lib/puzzles/souls/play';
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
  const core = useRef<SVGPolylineElement>(null);
  const tip = useRef<SVGGElement>(null);
  const trail = useRef<SVGPolylineElement>(null);
  const arc = useRef<SVGCircleElement>(null);
  const orb = useRef<SVGGElement>(null);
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
    const start = last;
    const back = goal < head;
    const travelling = moving && head !== goal;
    let arrival = 0;
    function at(position: number) {
      const i = Math.floor(position);
      const a = center(route[i]);
      const b = center(route[i + 1] ?? route[i]);
      return {
        x: a.x + (b.x - a.x) * (position - i),
        y: a.y + (b.y - a.y) * (position - i),
      };
    }
    function idle(now: number) {
      vibrate(now);
      frame = requestAnimationFrame(idle);
    }
    function vibrate(now: number) {
      // The pearl and the short gold cut follow the same fractional head
      // as the stroke, even when the player reverses between two squares.
      if (orb.current && moving) {
        const a = now * 0.077;
        orb.current.setAttribute(
          'transform',
          `translate(${0.82 * Math.sin(a)} ${0.82 * Math.cos(a * 1.35)})`,
        );
      }
    }
    function draw(now: number) {
      vibrate(now);
      const left = goal - head;
      const speed = Math.max(
        completed ? 0.024 : 0.016,
        Math.abs(left) * (completed ? 0.022 : 0.012),
      );
      head +=
        Math.sign(left) *
        Math.min(Math.abs(left), speed * Math.max(0, Math.min(55, now - last)));
      last = now;
      const i = Math.floor(head);
      const { x, y } = at(head);
      const points = [
        ...route.slice(0, i + 1).map(coordinates),
        x + ',' + y,
      ].join(' ');
      line!.setAttribute('points', points);
      core.current?.setAttribute('points', points);
      if (head === goal && !arrival) arrival = now;
      const fading = travelling && (!arrival || now - arrival < 174);
      if (trail.current && arc.current) {
        const opacity = fading
          ? Math.min(
              1,
              (now - start) / 48,
              arrival ? 1 - (now - arrival) / 174 : 1,
            )
          : 0;
        arc.current.style.opacity = trail.current.style.opacity =
          String(opacity);
        if (fading) {
          const extent = (back ? 0.52 : -0.7) * Math.min(1, (now - start) / 98);
          const to = Math.max(0, Math.min(route.length - 1, head + extent));
          const tail = [x + ',' + y];
          if (Math.floor(to) !== i)
            tail.push(coordinates(route[Math.max(i, Math.floor(to))]));
          const end = at(to);
          tail.push(end.x + ',' + end.y);
          trail.current.setAttribute('points', tail.join(' '));
          arc.current.setAttribute('r', back ? '11' : '14');
          arc.current.setAttribute(
            'transform',
            'rotate(' + (now * 0.009 * 180) / Math.PI + ')',
          );
        }
      }
      pearl!.setAttribute('transform', 'translate(' + x + ' ' + y + ')');
      flow.current = { path: head === goal ? path : route, head };
      if (fading) frame = requestAnimationFrame(draw);
      else if (moving && active) frame = requestAnimationFrame(idle);
      group.style.visibility =
        completed && head === goal ? 'hidden' : 'visible';
      pair.toggleAttribute('data-arriving', completed && head !== goal);
    }
    draw(last);
    return () => {
      cancelAnimationFrame(frame);
      pair.removeAttribute('data-arriving');
    };
  }, [path, moving, completed, active]);
  if (!path.length) return null;
  return (
    <g opacity={active || completed ? 1 : 0.55}>
      <polyline ref={stroke} className="souls-trace" />
      <polyline ref={core} className="souls-heart" />
      <polyline
        ref={trail}
        className="souls-cut"
        fill="none"
        stroke="var(--gold-top)"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <g ref={tip}>
        <circle
          ref={arc}
          fill="none"
          stroke="var(--gold-top)"
          strokeWidth="2.2"
          pathLength="6.283"
          strokeDasharray="4 2.283"
        />
        {active ? (
          <g ref={orb} className="souls-pearl">
            <circle
              r="10"
              stroke="var(--bright)"
              fill="none"
              strokeWidth="1.25"
              opacity=".76"
            />
            <circle r="7.6" fill="currentColor" />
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
}: {
  path: readonly Cell[];
  soul: Cell;
  pair: number;
  pulse: boolean;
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

export function soulColor(board: SoulsBoard, i: number) {
  return (
    SOUL_MARKS.find((m) => m.mark === board.pairs[i].mark)?.color ??
    SOUL_MARKS[i % SOUL_MARKS.length].color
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
}: {
  board: SoulsBoard;
  grid: Grid;
  state: SoulsPlay;
  motion: boolean;
  disabled: boolean;
  linked?: number;
  drawing: boolean;
}) {
  const { paths, drafts, active } = state;
  const occupied = new Set([
    ...paths.routes.flat(),
    ...drafts.flat(),
    ...board.pairs.flatMap((p) => [p.soul, p.grave]),
  ]);
  return (
    <svg
      viewBox={'0 0 ' + grid.width * 100 + ' ' + grid.height * 100}
      aria-hidden="true"
    >
      <g className="souls-diamond">
        {grid.cells.map((cell) => {
          if (occupied.has(cell)) return null;
          const { x, y } = center(cell);
          return (
            <path
              key={cell}
              transform={`translate(${x} ${y})`}
              d="M0 -5L5 0 0 5 -5 0Z"
            />
          );
        })}
      </g>
      {board.pairs.map(({ mark, soul, grave }, i) => {
        const route = paths.routes[i];
        const draft = drafts[i];
        const color = soulColor(board, i);
        return (
          <g key={mark} data-route={i} color={'var(--sigil-' + color + ')'}>
            {route && (
              <GuidedPath
                path={route}
                soul={soul}
                pair={i}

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
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}
