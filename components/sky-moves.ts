import { MOON } from '@/lib/scene';
import { MOTION } from '@/lib/motion';

// How the drawn scene (components/scene.tsx) moves as night falls and as the
// sun rises. Every part starts away from its place and ends exactly where
// the still scene draws it, so nothing jumps when the movement is over.
// Measures are the picture's own pixels; times are ms from the start.

const u = (pixels: number) => `calc(${pixels.toFixed(1)} * var(--u))`;
const shift = (x: number, y: number, rest = '') =>
  `translate(${u(x)}, ${u(y)}) ${rest}`;

/** The change of place starts here; the page has cleared by then. */
export const SKY_START = 300;

type Move = [
  part: string,
  frames: Keyframe[],
  delay: number,
  duration: number,
  easing: string,
];

/** The sun climbs from behind the roofs, low and red, to its place, and the
 * town brightens as it goes. */
const SUNRISE: Move[] = [
  [
    '.scene-sun',
    // A quarter turn: fast up at first, then along to its place.
    Array.from({ length: 13 }, (_, i) => {
      const way = i / 12;
      const rest = 1 - Math.sin((way * Math.PI) / 2);
      return {
        transform: shift(
          -104 * (1 - way),
          158 * rest,
          `scale(${1.45 - 0.45 * way})`,
        ),
      };
    }),
    100,
    2150,
    'cubic-bezier(.35,.1,.3,1)',
  ],
  [
    '.scene-sun-low',
    [{ opacity: 1 }, { opacity: 1, offset: 0.35 }, { opacity: 0 }],
    100,
    2100,
    'linear',
  ],
  [
    '.scene-dusk',
    [{ opacity: 1 }, { opacity: 0.82, offset: 0.25 }, { opacity: 0 }],
    0,
    2000,
    'linear',
  ],
  [
    '.scene-flush',
    [{ opacity: 0 }, { opacity: 1, offset: 0.42 }, { opacity: 0 }],
    0,
    2700,
    'ease-in-out',
  ],
  [
    '.scene-rays',
    [
      { opacity: 0, transform: shift(-90, 110, 'rotate(-16deg)') },
      {
        opacity: 0.9,
        transform: shift(-20, 20, 'rotate(2deg)'),
        offset: 0.55,
      },
      { opacity: 0, transform: shift(0, 0, 'rotate(14deg)') },
    ],
    350,
    2450,
    'ease-out',
  ],
  // The one light change that is not an opacity: the browser still runs it
  // away from the page's own work.
  [
    '.scene-town, .scene-side',
    [
      { filter: 'brightness(.3) saturate(.7)' },
      { filter: 'brightness(.42) saturate(.8)', offset: 0.25 },
      { filter: 'brightness(1.14) saturate(1.15)', offset: 0.78 },
      { filter: 'brightness(1) saturate(1)' },
    ],
    0,
    2700,
    'linear',
  ],
  [
    '.scene-flock',
    [
      { opacity: 0, transform: shift(-70, 120) },
      { opacity: 1, offset: 0.25 },
      { opacity: 1, transform: shift(0, 0) },
    ],
    700,
    1900,
    'cubic-bezier(.2,.6,.3,1)',
  ],
];

const [moonX, moonY, moonSize] = MOON.night;

/** The moon rises large behind the trees and settles in its place. */
const NIGHTFALL: Move[] = [
  [
    '.scene-moon',
    [
      { transform: shift(0, 250, 'scale(.86)'), opacity: 0 },
      { opacity: 0, offset: 0.13 },
      { opacity: 1, offset: 0.2 },
      {
        transform: shift(0, -40, 'scale(.62)'),
        opacity: 1,
        offset: 0.62,
      },
      {
        transform: shift(moonX - 195, moonY - 240, `scale(${moonSize})`),
        opacity: 1,
      },
    ],
    0,
    2050,
    'cubic-bezier(.3,.5,.3,1)',
  ],
];

/**
 * Starts the scene's part of a nightfall or a dawn. Cancel the animations
 * to end it: that shows the still scene. A part whose picture is not here
 * yet is left out.
 */
export function moveSky(scene: Element, kind: 'night' | 'dawn') {
  const [moves, within] =
    kind === 'night'
      ? [NIGHTFALL, '']
      : [SUNRISE, '.scene-picture[data-place="day"]:not([data-leaving]) '];
  return moves.flatMap(([parts, frames, delay, duration, easing]) =>
    parts.split(', ').flatMap((part) =>
      [...scene.querySelectorAll(within + part)].map((el) =>
        el.animate(frames, {
          delay: SKY_START + delay,
          duration,
          easing,
          fill: 'both',
        }),
      ),
    ),
  );
}

/** When the page comes back and the name flies to its title. */
export const SKY_RETURN = {
  night: MOTION.nightfall - 460,
  dawn: MOTION.sunrise - 460,
} as const;
