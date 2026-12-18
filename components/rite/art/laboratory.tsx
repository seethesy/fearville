'use client';
/* SVG composes the unchanged liquid masks and the painted transparent glass. */
/* eslint-disable jsx-a11y/prefer-tag-over-role */
import { useId } from 'react';
import type { Vial } from '@/lib/rite/types';
import { vialDrawing } from '@/lib/rite/vial-art';
import { spriteSource } from './painted';
export const LIQUIDS = [
  '#50bf43',
  '#d73142',
  '#3164d8',
  '#9250c5',
  '#ffe047',
  '#26b7b5',
  '#df65ad',
  '#302c48',
  '#ee8a2b',
  '#c9cfd8',
];
/** Glow colours: each liquid's own colour, with ink lifted so it shows on the dark lab. */
const GLOWS = LIQUIDS.map((color, index) => (index === 7 ? '#6a5fb0' : color));
export const SUBSTANCES = [
  'eyes',
  'bubbles',
  'stars',
  'smoke',
  'lightning',
  'fish',
  'spirals',
  'runes',
  'leaves',
  'crosses',
];
export function LiquidPattern({
  color,
  x,
  y,
  height = 17,
}: {
  color: number;
  x: number;
  y: number;
  height?: number;
}) {
  return (
    <image
      href={spriteSource(`laboratory/liquid-${color}`)}
      x={x}
      y={y}
      width="50"
      height={height}
      preserveAspectRatio="xMidYMid slice"
    />
  );
}
export function VialArt({
  vial,
  selected = false,
}: {
  vial: Vial;
  selected?: boolean;
}) {
  const id = useId();
  const drawing = vialDrawing(vial.shape);
  const layers = vial.layers.map((color, index) => ({
    color,
    ...drawing.layer(index),
  }));
  return (
    <svg
      viewBox="0 0 60 106"
      role="img"
      aria-label={`${vial.id}: ${vial.layers.map((c) => `${['green', 'red', 'blue', 'purple', 'yellow', 'teal', 'pink', 'ink', 'orange', 'silver'][c]} with ${SUBSTANCES[c]}`).join(', ') || 'empty'}`}
    >
      <defs>
        <clipPath id={`${id}clip`}>
          <path d={drawing.clip} />
        </clipPath>
        {/* A static glow: each layer's colour, blurred, behind the liquid. */}
        <filter
          id={`${id}glow`}
          filterUnits="userSpaceOnUse"
          x="-10"
          y="-10"
          width="80"
          height="126"
        >
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>
      {layers.length > 0 && (
        <g filter={`url(#${id}glow)`} opacity="0.85">
          <g clipPath={`url(#${id}clip)`}>
            {layers.map(({ color, y, height }, index) => (
              <rect
                key={index}
                x="5"
                y={y}
                width="50"
                height={height}
                fill={GLOWS[color]}
              />
            ))}
          </g>
        </g>
      )}
      <g clipPath={`url(#${id}clip)`}>
        {layers.map(({ color, y, height }, index) => (
          <g key={index}>
            <rect
              x="5"
              y={y}
              width="50"
              height={height}
              fill={LIQUIDS[color]}
            />
            <LiquidPattern color={color} x={5} y={y} height={height} />
          </g>
        ))}
      </g>
      <image
        href={spriteSource(`laboratory/shell-${drawing.shape}`)}
        width="60"
        height="106"
      />
      {selected && (
        <path d={drawing.path} fill="none" stroke="#f5d77b" strokeWidth="2" />
      )}
    </svg>
  );
}
