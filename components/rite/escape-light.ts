// The pictures of light in Escape Fearville's ending, each drawn once on a
// canvas. The scene (escape-scene.ts) moves and fades them; nothing here is
// drawn again while it plays.
import { FRAME_CORNER, FRAME_SIDE, RING_RADII } from '@/lib/rite/escape-ending';

/** Lantern light, from its bright middle to its edge. */
const LIGHT = ['255,226,158', '255,194,96', '240,150,52'] as const;
/** How far the frame's light reaches past the board on every side. */
export const LIGHT_MARGIN = 60;
/** The pictures of the frame's light, in the order they lie on each other. */
export const LAYERS = ['haze', 'all', 'sides'] as const;
/**
 * The most canvas pixels each picture has for a CSS pixel. All of it is soft
 * light: more would only take memory, which an iPhone gives a page little of.
 */
const SHARPNESS = { haze: 1, all: 1.5, sides: 1.5 } as const;

type Stop = readonly [at: number, colour: number, strength: number];
const paint = (gradient: CanvasGradient, stops: readonly Stop[]) => {
  for (const [at, colour, strength] of stops)
    gradient.addColorStop(
      Math.min(1, Math.max(0, at)),
      `rgba(${LIGHT[colour]},${strength})`,
    );
  return gradient;
};

/** Empties canvases. Safari otherwise keeps their memory until much later. */
export function dropCanvases(canvases: Iterable<HTMLCanvasElement>) {
  for (const canvas of canvases) canvas.width = canvas.height = 0;
}

/** A canvas `side` CSS pixels square, cleared and ready to draw on. */
function sheet(canvas: HTMLCanvasElement, side: number, dpr: number) {
  canvas.width = canvas.height = Math.round(side * dpr);
  const context = canvas.getContext('2d');
  context?.scale(dpr, dpr);
  return context;
}

/** A feathered tube of light along the middle of the frame, with a glow. */
function tube(
  g: CanvasRenderingContext2D,
  dpr: number,
  width: number,
  { core, haze }: { core: number; haze: number },
) {
  const from = LIGHT_MARGIN + width * 0.031;
  const side = width * (2 * FRAME_SIDE);
  const line = (w: number, strength: number, colour: number, blur = 0) => {
    g.lineWidth = w;
    g.strokeStyle = `rgba(${LIGHT[colour]},${strength})`;
    g.shadowColor = `rgba(${LIGHT[colour]},${blur ? 1 : 0})`;
    // Canvas shadows are measured in the canvas's own pixels.
    g.shadowBlur = blur * dpr;
    g.beginPath();
    g.roundRect(from, from, side, side, 11);
    g.stroke();
  };
  line(core * 0.8, 0.3, 2, haze);
  line(core, 0.22, 1, haze * 0.55);
  line(core * 1.5, 0.1, 2);
  line(core * 1.22, 0.16, 1);
  line(core, 0.26, 1);
  line(core * 0.72, 0.4, 0);
  line(core * 0.42, 0.6, 0);
}

/** Light falling from each side of the frame onto the board. */
function spill(g: CanvasRenderingContext2D, width: number) {
  const from = LIGHT_MARGIN + width * 0.031;
  const side = width * (2 * FRAME_SIDE);
  const reach = side * 0.3;
  const to = from + side;
  for (const [x0, y0, x1, y1] of [
    [from, from, from, from + reach],
    [from, to, from, to - reach],
    [from, from, from + reach, from],
    [to, from, to - reach, from],
  ]) {
    g.fillStyle = paint(g.createLinearGradient(x0, y0, x1, y1), [
      [0, 1, 0.2],
      [0.5, 1, 0.07],
      [1, 1, 0],
    ]);
    g.fillRect(from, from, side, side);
  }
}

/** Draws the frame's light for a board `width` pixels wide. */
export function drawFrameLight(
  canvases: readonly HTMLCanvasElement[],
  width: number,
) {
  const side = width + 2 * LIGHT_MARGIN;
  for (const [i, layer] of LAYERS.entries()) {
    const dpr = Math.min(window.devicePixelRatio || 1, SHARPNESS[layer]);
    const g = canvases[i] && sheet(canvases[i], side, dpr);
    if (!g) continue;
    if (layer === 'haze') {
      g.globalAlpha = 0.85;
      tube(g, dpr, width, { core: 9, haze: 54 });
      continue;
    }
    tube(g, dpr, width, { core: 11, haze: 32 });
    g.shadowBlur = 0;
    spill(g, width);
    if (layer !== 'sides') continue;
    // Only the middle of each side, thinning out towards the corners.
    const middle = side / 2;
    const mask = g.createRadialGradient(
      middle,
      middle,
      width * FRAME_SIDE,
      middle,
      middle,
      width * FRAME_CORNER,
    );
    for (let q = 0; q <= 1; q += 0.125)
      mask.addColorStop(q, `rgba(0,0,0,${1 - q * q * (3 - 2 * q)})`);
    g.globalCompositeOperation = 'destination-in';
    g.fillStyle = mask;
    g.fillRect(0, 0, side, side);
  }
}

/** The side of a ring's picture, in canvas and CSS pixels alike. */
export const RING_SHEET = 256;

/**
 * A ripple's ring at `RING_RADII[ring]`: haze inside, a soft edge, haze
 * outside. `reach` is its outer edge as a share of its crest's radius.
 */
export function drawRing(ring: number, band: number) {
  const canvas = document.createElement('canvas');
  // Soft enough to be drawn small and scaled up.
  const g = sheet(canvas, RING_SHEET, 1);
  const half = RING_SHEET / 2;
  const crest = RING_RADII[ring];
  const outer = crest + band;
  if (g) {
    g.translate(half, half);
    g.scale(half / outer, half / outer);
    const inner = Math.max(0, crest - band * 1.7);
    const at = (r: number) => (r - inner) / (outer - inner);
    g.fillStyle = paint(g.createRadialGradient(0, 0, inner, 0, 0, outer), [
      [at(crest - band * 1.7), 2, 0],
      [at(crest - band * 0.95), 2, 0.16],
      [at(crest - band * 0.4), 1, 0.46],
      [at(crest - band * 0.06), 0, 1],
      [at(crest + band * 0.3), 1, 0.42],
      [at(crest + band * 0.62), 2, 0.13],
      [1, 2, 0],
    ]);
    g.beginPath();
    g.arc(0, 0, outer, 0, Math.PI * 2);
    g.fill();
  }
  return { canvas, reach: outer / crest };
}
