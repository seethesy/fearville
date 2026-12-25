'use client';
import { useLayoutEffect, useRef } from 'react';
import type { Vial } from '@/lib/rite/types';
import { vialLocked, vialUnits } from '@/lib/rite/lab';
import { VIAL_FOOT, VIAL_NECK } from '@/lib/rite/vial-layout';
import { drawFullVial } from './full-vial';
import { drawVial, wholeRows } from './glass';
import { onLiquidPicture } from './liquids';

const UNIT = 24;
const WIDTH = 44;
/** Room around the glass for its outline, and above it for a cork. */
const EDGE = 4;
const CORK = 18;
const DENSITY = 3;

/**
 * One vial's still picture, for a guide. CSS sets its width and its height
 * follows. Whatever shows it names it (`vialName`).
 */
export function VialArt({ vial }: { vial: Vial }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const units = vialUnits(vial),
    locked = vialLocked(vial);
  const height = units * UNIT + VIAL_NECK + VIAL_FOOT,
    top = locked ? CORK : EDGE;
  useLayoutEffect(() => {
    const draw = () => {
      const ctx = canvas.current?.getContext('2d');
      if (!ctx) return;
      const glass = { width: WIDTH, height, unit: UNIT, units };
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.scale(DENSITY, DENSITY);
      ctx.translate(EDGE, top);
      if (locked)
        drawFullVial(ctx, glass, vial.layers[0], {
          seconds: null,
          age: Infinity,
        });
      else drawVial(ctx, glass, wholeRows(vial.layers));
    };
    draw();
    return onLiquidPicture(draw);
  }, [vial, units, locked, height, top]);
  return (
    <canvas
      ref={canvas}
      className="vial-art"
      width={(WIDTH + EDGE * 2) * DENSITY}
      height={Math.round((height + top + EDGE) * DENSITY)}
      aria-hidden="true"
    />
  );
}
