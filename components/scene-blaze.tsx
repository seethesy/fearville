'use client';
import { useEffect, useRef } from 'react';
import { useReducedMotion } from '@/hooks/use-motion';
import type { FireColors } from './scene-fire.ts';

/** The flames' colors, from the outside in, by their tokens. */
const FLAMES = [
  '--flame-edge',
  '--flame',
  '--fire',
  '--gold',
  '--gold-top',
] as const;

function colorsOf(el: Element): FireColors {
  const tokens = getComputedStyle(el);
  const color = (name: string) => tokens.getPropertyValue(name).trim();
  return {
    ink: color('--ink'),
    flames: FLAMES.map(color) as unknown as FireColors['flames'],
    ember: color('--gold-top'),
  };
}

/** The moment of the fire a still picture shows, in seconds. */
const STILL = 1.3;

/**
 * The fire of the "Evil Wins" scene, on a canvas over the chapel. It rests
 * while the page is hidden, gives up detail while the page runs below fifty
 * frames a second, and is one finished picture under Reduce
 * motion.
 */
export function Blaze() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const still = useReducedMotion();
  useEffect(() => {
    const el = canvas.current;
    const pen = el?.getContext('2d');
    if (!el || !pen) return;
    let live = true;
    let stop = () => {};
    // The drawing itself loads with this scene, never with another page. If
    // it does not come, the chapel stands dark under the red sky.
    void import('./scene-fire.ts').then(
      ({ drawBlaze, fireKeeper, FIRE_DETAIL, FIRE_HEIGHT, FIRE_WIDTH }) => {
        if (!live) return;
        const colors = colorsOf(el);
        let level = 0;
        let frame = 0;
        let drawn = -Infinity;
        const keep = fireKeeper();
        const draw = (seconds: number) => {
          const detail = FIRE_DETAIL[level];
          const density = Math.min(detail.density, devicePixelRatio || 1);
          const width = Math.round(el.clientWidth * density);
          if (!width) return;
          const scale = width / FIRE_WIDTH;
          if (el.width !== width) {
            el.width = width;
            el.height = Math.round(FIRE_HEIGHT * scale);
          }
          el.dataset.detail = String(level);
          drawBlaze(pen, seconds, scale, detail, colors);
        };
        const burn = (now: number) => {
          frame = requestAnimationFrame(burn);
          level = keep(now);
          // A little under the full gap, so a frame that comes early counts.
          if (now - drawn < 1000 / FIRE_DETAIL[level].rate - 3) return;
          drawn = now;
          draw(now / 1000);
        };
        const run = () => {
          cancelAnimationFrame(frame);
          if (still) draw(STILL);
          else if (!document.hidden) frame = requestAnimationFrame(burn);
        };
        run();
        document.addEventListener('visibilitychange', run);
        window.addEventListener('resize', run);
        stop = () => {
          cancelAnimationFrame(frame);
          document.removeEventListener('visibilitychange', run);
          window.removeEventListener('resize', run);
        };
      },
      () => {},
    );
    return () => {
      live = false;
      stop();
    };
  }, [still]);
  return <canvas ref={canvas} className="scene-blaze" />;
}
