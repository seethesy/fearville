import { useId, type CSSProperties } from 'react';

// The curled clouds beside the hill's moon, in the scene's own pixels. They
// go on to both sides of a wide screen and end where the Puzzle Room's tabs
// begin (app/styles/scenes.css). The far ones and the near ones drift apart.
type Cloud = readonly [x: number, y: number, size: number];
const FAR: readonly Cloud[] = [
  [-206, 24, 0.6],
  [-94, 18, 0.56],
  [22, 40, 0.6],
  [86, 20, 0.56],
  [304, 16, 0.56],
  [376, 42, 0.6],
  [484, 20, 0.56],
  [598, 26, 0.6],
];
const NEAR: readonly Cloud[] = [
  [-150, 40, 0.62],
  [-40, 36, 0.56],
  [142, 36, 0.6],
  [258, 38, 0.66],
  [432, 34, 0.56],
  [542, 40, 0.62],
];
const TOP =
  'M-96 18Q-98 6-80 6-84-8-66-8-58-26-34-18-24-38 2-30 22-40 36-20 58-26 64-8 84-10 84 6 98 6 96 18';
const CURLS =
  'M-80 6q0-7 8-6M-66-8q12-3 14 6 1 7-6 6-5-2-2-6M-34-18q14 1 13 12-2 7-8 4M36-20q-14 1-13 11 2 6 7 4M64-8q-10 0-10 7 1 5 6 3';

export function SceneClouds() {
  const id = useId();
  return (
    <svg
      className="scene-at scene-clouds"
      viewBox="0 0 390 60"
      style={{ '--x': 0, '--y': 0, '--w': 390, '--h': 60 } as CSSProperties}
    >
      {(['far', 'near'] as const).map((layer) => (
        <g key={layer} className={`scene-clouds-${layer}`}>
          <linearGradient id={`${id}${layer}`} x2="0" y2="1">
            <stop offset=".45" />
            <stop offset="1" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`${id}${layer}-line`} x2="0" y2="1">
            <stop offset=".5" />
            <stop offset="1" stopOpacity="0" />
          </linearGradient>
          {(layer === 'far' ? FAR : NEAR).map(([x, y, size]) => (
            <g key={x} transform={`translate(${x} ${y}) scale(${size})`}>
              <path
                d={TOP}
                fill={`url(#${id}${layer})`}
                stroke={`url(#${id}${layer}-line)`}
              />
              <path className="scene-clouds-curls" d={CURLS} />
            </g>
          ))}
        </g>
      ))}
    </svg>
  );
}
