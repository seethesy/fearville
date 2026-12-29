// Plays Escape Fearville's ending over a board, from the timeline in
// lib/rite/escape-ending.ts. Every part is drawn or laid out once, then moved
// by transform and opacity alone. A part is on the page only while it can
// show, and is laid out small and scaled up: the browser keeps a picture of
// its own for every part that moves, as big as the part is laid out. The parts that leave the board (the
// carriage, its dust, the ripples and glints) play in a layer over the whole
// screen, so nothing clips them and the page never grows; it takes no taps.
import {
  carriageWay,
  ENDING,
  frameLight,
  glintLives,
  glintSize,
  glintStrength,
  GLINTS,
  glowScale,
  glowStrength,
  moments,
  RING_RADII,
  ringShare,
  ringTimes,
  RIPPLES,
  rippleGone,
  rippleRadius,
  rippleReaches,
  rippleStrength,
  rippleWidth,
  setsOff,
} from '@/lib/rite/escape-ending';
import { drawRing, dropCanvases, LAYERS, RING_SHEET } from './escape-light';

type Point = { x: number; y: number };
const middle = (box: DOMRect): Point => ({
  x: box.left + box.width / 2,
  y: box.top + box.height / 2,
});

/** A part of the scene, laid out around `at`. */
function part<T extends HTMLElement>(
  layer: HTMLElement,
  element: T,
  at: Point,
  size: number,
) {
  Object.assign(element.style, {
    left: `${at.x - size / 2}px`,
    top: `${at.y - size / 2}px`,
    width: `${size}px`,
    height: `${size}px`,
  });
  layer.appendChild(element);
  return element;
}
const light = (className: string) => {
  const element = document.createElement('i');
  element.className = className;
  return element;
};

/**
 * A part that is on the page only for some of the scene. `add` makes it, with
 * animations timed from the start of the scene.
 */
type Cue = {
  from: number;
  to: number;
  add: () => { element: HTMLElement; animation: Animation };
};

/** Plays `cues` from now on; returns what stops them. */
function run(cues: readonly Cue[]) {
  const start = performance.now();
  const timers: ReturnType<typeof setTimeout>[] = [];
  const shown = new Set<HTMLElement>();
  const drop = (element: HTMLElement) => {
    shown.delete(element);
    element.remove();
    if (element instanceof HTMLCanvasElement) dropCanvases([element]);
  };
  const show = ({ to, add }: Cue) => {
    const now = performance.now() - start;
    if (now >= to) return;
    const { element, animation } = add();
    if (now > 0) animation.currentTime = now;
    shown.add(element);
    timers.push(setTimeout(() => drop(element), to - now));
  };
  for (const cue of cues)
    if (cue.from <= 0) show(cue);
    else timers.push(setTimeout(() => show(cue), cue.from));
  return () => {
    timers.forEach(clearTimeout);
    shown.forEach(drop);
  };
}

const STEPS = 48;
const WHOLE = { duration: ENDING.total, fill: 'both' } as const;

function glow(layer: HTMLElement, centre: Point): Cue {
  const add = () => {
    const element = part(layer, light('escape-ending-glow'), centre, 192);
    const animation = element.animate(
      moments(STEPS).map((t) => ({
        transform: `scale(${glowScale(t)})`,
        opacity: glowStrength(t),
      })),
      WHOLE,
    );
    return { element, animation };
  };
  return { from: 0, to: 110 + ENDING.glow, add };
}

/** The first ripple's parts are ready as the scene starts. */
const early = (n: number, from: number) => (n ? from : 0);

function ripples(
  layer: HTMLElement,
  centre: Point,
  width: number,
  end: number,
): Cue[] {
  const cue = (n: number, ring: number): Cue => {
    const { from, to } = ringTimes(n, ring, width, end);
    const add = () => {
      const band = rippleWidth(RING_RADII[ring], n, end);
      const { canvas, reach } = drawRing(ring, band);
      canvas.className = 'escape-ending-ripple';
      const element = part(layer, canvas, centre, RING_SHEET);
      const animation = element.animate(
        moments(STEPS).map((t) => {
          const r = rippleRadius(t, n, width);
          return {
            transform: `scale(${(2 * r * reach) / RING_SHEET})`,
            opacity: rippleStrength(t, n, width, end) * ringShare(r, ring),
          };
        }),
        WHOLE,
      );
      return { element, animation };
    };
    return { from: ring ? from : early(n, from), to, add };
  };
  return RIPPLES.flatMap((n) => RING_RADII.map((_, ring) => cue(n, ring)));
}

/** The glints ride their ripple; one that goes out shines on elsewhere. */
function glints(
  layer: HTMLElement,
  centre: Point,
  width: number,
  end: number,
): Cue[] {
  const cue = (n: number, i: number): Cue => {
    const add = () => {
      const frames = glintLives(n, i).flatMap(({ from, to, angle, off }) => {
        const start = Math.max(0, from);
        return Array.from({ length: 9 }, (_, step) => {
          const t = start + ((to - start) * step) / 8;
          const r = Math.max(0, rippleRadius(t, n, width) + off);
          return {
            offset: t / ENDING.total,
            transform: `translate(${Math.cos(angle) * r}px, ${Math.sin(angle) * r}px)`,
            opacity: glintStrength(t, from, n, width, end),
          };
        });
      });
      const glint = light('escape-ending-glint');
      const element = part(layer, glint, centre, glintSize(i));
      return { element, animation: element.animate(frames, WHOLE) };
    };
    const from = early(n, setsOff(n));
    return { from, to: rippleGone(n, width, end), add };
  };
  return RIPPLES.flatMap((n) =>
    Array.from({ length: GLINTS }, (_, i) => cue(n, i)),
  );
}

/** How long a puff of the carriage's dust lasts. */
const DUST = 560;

/** The red carriage runs through the gate and off the screen, raising dust. */
function carriage(layer: HTMLElement, own: HTMLElement): Cue[] {
  const box = own.getBoundingClientRect();
  const away = window.innerWidth - box.left + 4;
  const wagon = document.createElement('span');
  wagon.className = 'escape-piece escape-ending-carriage';
  Object.assign(wagon.style, {
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
  });
  const body = document.createElement('span');
  for (const child of own.childNodes) body.appendChild(child.cloneNode(true));
  wagon.appendChild(body);
  layer.appendChild(wagon);
  const timing = { duration: ENDING.exit, delay: ENDING.glow };
  wagon.animate(
    Array.from({ length: 25 }, (_, i) => ({
      transform: `translateX(${carriageWay(i / 24) * away}px)`,
    })),
    { ...timing, fill: 'both' },
  );
  // It rolls almost level: a slow bob and the smallest tip.
  body.animate(
    Array.from({ length: 7 }, (_, i) => ({
      transform: `translateY(${i % 2 ? -1.2 : 0}px) rotate(${i % 6 === 0 ? 0 : i % 2 ? -0.25 : 0.25}deg)`,
      easing: 'ease-in-out',
    })),
    timing,
  );
  return Array.from({ length: 20 }, (_, i): Cue => {
    const delay = ENDING.glow + (ENDING.exit * i) / 20;
    const at = {
      x: box.left + box.width * 0.18 + carriageWay(i / 20) * away,
      y: box.top + box.height * 0.84,
    };
    const add = () => {
      const puff = light('escape-ending-dust');
      const element = part(layer, puff, at, 16 + (i % 4) * 6);
      const animation = element.animate(
        [
          { transform: 'scale(0.3)', opacity: 0 },
          { opacity: 0.56, offset: 0.06 },
          {
            transform: `translate(${-16 - (i % 5) * 6}px, ${-10 - (i % 4) * 7}px) scale(1.6)`,
            opacity: 0,
          },
        ],
        { duration: DUST, delay, easing: 'ease-out', fill: 'both' },
      );
      return { element, animation };
    };
    return { from: delay, to: delay + DUST, add };
  });
}

/** The blocks lift a little as the first ripple passes under them, then dim. */
function blocks(
  pieces: Iterable<HTMLElement>,
  centre: Point,
  width: number,
): Animation[] {
  return [...pieces].map((piece) => {
    const at = middle(piece.getBoundingClientRect());
    const away = Math.hypot(at.x - centre.x, at.y - centre.y);
    const lift = 1 - 0.4 * Math.min(1, away / (width * 0.6));
    // Without an end of its own: it settles on the block's dimmed look.
    return piece.animate(
      [
        { transform: 'scale(1)', opacity: 1 },
        {
          transform: `scale(${1 + 0.045 * lift})`,
          opacity: 1,
          offset: 0.38,
          easing: 'ease-in-out',
        },
        { transform: 'scale(1)' },
      ],
      {
        duration: 520,
        delay: Math.max(0, rippleReaches(away, width) - 120),
        easing: 'ease-out',
        fill: 'backwards',
      },
    );
  });
}

/** The frame's light comes up step by step. */
function lightUp(canvases: readonly HTMLCanvasElement[], width: number) {
  for (const canvas of canvases) canvas.style.opacity = '';
  const steps = moments(STEPS * 2).map((t) => frameLight(t, width));
  return LAYERS.map((layer, i) =>
    canvases[i].animate(
      steps.map((step) => ({ opacity: step[layer] })),
      { duration: ENDING.total },
    ),
  );
}

/**
 * Plays the ending over `frame` (an `.escape-frame`), whose light is on
 * `canvases`. With `clear` false the viewer's own board does not show the
 * way clear: the light and the ripples play and the pieces stay as they
 * are, so the scene tells nothing the board does not. Returns a function
 * that ends it at once.
 */
export function playEscapeEnding(
  frame: HTMLElement,
  canvases: readonly HTMLCanvasElement[],
  clear: boolean,
) {
  const start = frame.getBoundingClientRect();
  const centre = middle(start);
  const { width } = start;
  const far = Math.hypot(
    Math.max(centre.x, window.innerWidth - centre.x),
    Math.max(centre.y, window.innerHeight - centre.y),
  );
  const end = far + 70;
  const screen = document.createElement('div');
  screen.className = 'escape-ending';
  screen.setAttribute('aria-hidden', 'true');
  const layer = document.createElement('div');
  screen.appendChild(layer);

  const own = clear ? frame.querySelector<HTMLElement>('[data-key]') : null;
  const stop = run([
    ...(own ? carriage(layer, own) : []),
    glow(layer, centre),
    ...ripples(layer, centre, width, end),
    ...glints(layer, centre, width, end),
  ]);
  const running = [
    ...lightUp(canvases, width),
    ...(clear
      ? blocks(
          frame.querySelectorAll<HTMLElement>('.escape-piece:not([data-key])'),
          centre,
          width,
        )
      : []),
  ];
  document.body.appendChild(screen);

  // The layer keeps to the board when the page scrolls under it.
  const follow = () => {
    const now = frame.getBoundingClientRect();
    layer.style.transform = `translate(${now.left - start.left}px, ${now.top - start.top}px)`;
  };
  window.addEventListener('scroll', follow, { capture: true, passive: true });
  return () => {
    window.removeEventListener('scroll', follow, { capture: true });
    stop();
    // The light goes out from the strength it has reached.
    for (const canvas of canvases)
      canvas.style.opacity = getComputedStyle(canvas).opacity;
    for (const animation of running) animation.cancel();
    screen.remove();
  };
}
