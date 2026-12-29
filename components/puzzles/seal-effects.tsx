import { playCue } from './board-audio';
import { prefersReducedMotion } from '@/lib/motion';
import type { Cell } from '@/lib/puzzles/boards/mask';

const lengths = {
  stone: 420,
  step: 250,
  back: 290,
  cancel: 390,
  gap: 380,
  lift: 670,
  link: 1140,
  win: 2000,
  reset: 525,
  switch: 710,
};
export type WardEffect = keyof typeof lengths;

export function pulse(
  root: HTMLElement | null,
  effect: WardEffect,
  cells: Cell[] = [],
) {
  if (!root || document.hidden) return;
  playCue(`seal-${effect}`);
  if (prefersReducedMotion()) return;
  const duration = lengths[effect];
  if (effect === 'switch') {
    const stones = root.querySelectorAll<HTMLElement>('.seal-stone');
    const sum = (node: HTMLElement) =>
      Number(node.style.gridColumn) + Number(node.style.gridRow);
    const farthest = Math.max(...Array.from(stones, sum));
    stones.forEach((stone) => {
      const delay =
        (duration * 0.62 * (sum(stone) - 2)) / Math.max(1, farthest - 2);
      stone.animate(
        [
          { clipPath: 'inset(0 100% 0 0)', filter: 'brightness(3)' },
          { clipPath: 'inset(0)', filter: 'brightness(1)' },
        ],
        {
          duration: duration * 0.38,
          delay,
          fill: 'backwards',
          easing: 'ease-out',
        },
      );
    });
    return;
  }
  if (effect === 'reset' || effect === 'win') {
    const finale = effect === 'win';
    const rings = root.querySelectorAll<SVGCircleElement>(
      finale ? '.seal-halo circle' : '.seal-uncoil circle',
    );
    rings.forEach((ring, i) =>
      ring.animate(
        [
          {
            opacity: 0,
            transform: 'rotate(0deg) scale(1)',
            strokeDashoffset: finale ? 1 : 0,
          },
          { opacity: 1, offset: 0.1 },
          { opacity: 1, offset: 0.7, strokeDashoffset: 0 },
          {
            opacity: 0,
            transform: finale
              ? 'rotate(90deg) scale(.62)'
              : 'rotate(490deg) scale(0)',
            strokeDashoffset: 0,
          },
        ],
        { duration, delay: 0, easing: i ? 'ease-in-out' : 'ease-out' },
      ),
    );
    return;
  }
  cells.forEach((cell, i) => {
    const flash = root.querySelector<HTMLElement>(
      `[data-cell="${cell}"] .seal-flash`,
    );
    if (!flash) return;
    flash.getAnimations().forEach((animation) => animation.cancel());
    flash.dataset.effect = effect;
    const retreat =
      effect === 'back' || effect === 'cancel' || effect === 'lift';
    const relay = effect === 'link' || effect === 'lift';
    const delay = relay ? (duration * 0.32 * i) / cells.length : 0;
    flash.animate(
      effect === 'gap'
        ? [
            { translate: '0px', opacity: 1 },
            { translate: '-4px' },
            { translate: '4px' },
            { translate: '-3px' },
            { translate: '0px', opacity: 0 },
          ]
        : [
            {
              opacity: 0,
              transform:
                'rotate(0deg) scale(' +
                (retreat || effect === 'stone' ? 1 : 0.12) +
                ')',
            },
            { opacity: 1, offset: 0.2 },
            {
              opacity: 0,
              transform:
                'rotate(' +
                (relay ? 0 : 240) +
                'deg) scale(' +
                (retreat ? 0 : 1) +
                ')',
            },
          ],
      { duration: duration - delay, delay, easing: 'ease-out' },
    );
  });
}

export function Barrier({
  aspect,
  progress,
  still,
  reset,
}: {
  aspect: number;
  progress: number;
  still: boolean;
  reset: boolean;
}) {
  // The rim follows the perimeter of this board, including the narrowest
  // masks. Measuring a square and stretching it would bias the progress.
  const bottom = 940 / aspect + 43;
  return (
    <>
      <svg
        className="seal-frame"
        aria-hidden
        viewBox={'0 0 1000 ' + (bottom + 17)}
        preserveAspectRatio="none"
      >
        <path
          d={`M500 17H959Q983 17 983 41V${bottom - 24}q0 24 -24 24H41q-24 0 -24 -24V41Q17 17 41 17Z`}
          fill="none"
          pathLength={1}
          strokeDasharray="1 1"
          strokeDashoffset={1 - progress}
          style={{
            transitionDuration: still ? '0ms' : reset ? '525ms' : '540ms',
          }}
        />
      </svg>
      <svg className="seal-rings" aria-hidden viewBox="0 0 100 100">
        <g className="seal-halo">
          {[44, 32].map((r) => (
            <circle
              key={r}
              cx="50"
              cy="50"
              r={r}
              pathLength={1}
              strokeDasharray="1 1"
            />
          ))}
        </g>
        <g className="seal-uncoil">
          {[45, 39, 33, 27, 21].map((r) => (
            <circle
              key={r}
              cx="50"
              cy="50"
              r={r}
              pathLength={1}
              strokeDasharray=".35 .15"
            />
          ))}
        </g>
      </svg>
    </>
  );
}
