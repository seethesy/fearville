import { bump, clamp, cloud } from './math.ts';

export type Pen = CanvasRenderingContext2D;
/** Anything a canvas can draw from. */
export type Picture = (HTMLImageElement | HTMLCanvasElement) & {
  /** The same picture in a dark room. */
  night?: HTMLCanvasElement;
};

/** Canvas pixels for one unit of the scene, set by the scene as it draws. */
export const screen = { ratio: 2 };

export const HEADING = 'Metal Mania';
export const VERSE = 'Grenze Gotisch';

/** A canvas of its own, drawn once and used as a picture. */
export function made(
  width: number,
  height: number,
  draw?: (pen: Pen) => void,
  ratio = 2,
) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * ratio);
  canvas.height = Math.ceil(height * ratio);
  const pen = canvas.getContext('2d')!;
  pen.scale(ratio, ratio);
  draw?.(pen);
  return canvas;
}
/** A copy of a picture with every pixel changed. */
export function recolored(
  picture: Picture,
  change: (pixels: Uint8ClampedArray, at: number) => void,
): HTMLCanvasElement {
  const canvas = made(
    picture.width,
    picture.height,
    (pen) => pen.drawImage(picture, 0, 0),
    1,
  );
  const pen = canvas.getContext('2d')!;
  const image = pen.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < image.data.length; i += 4) change(image.data, i);
  pen.putImageData(image, 0, 0);
  return canvas;
}

const spare: HTMLCanvasElement[] = [];
let turn = 0;
/** One of six canvases to work on for a moment, emptied. */
export function scratch(
  width: number,
  height: number,
): [HTMLCanvasElement, Pen] {
  const canvas = (spare[turn] ??= document.createElement('canvas'));
  turn = (turn + 1) % 6;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const pen = canvas.getContext('2d')!;
  pen.setTransform(1, 0, 0, 1, 0, 0);
  pen.globalAlpha = 1;
  pen.globalCompositeOperation = 'source-over';
  pen.clearRect(0, 0, width, height);
  return [canvas, pen];
}

/** When each spot of a picture comes, from 0 (first) to 1 (last). */
export type Field = { width: number; height: number; at: Float32Array };
const fields = new Map<string, Field>();
export function field(
  key: string,
  width: number,
  height: number,
  when: (u: number, v: number) => number,
) {
  let known = fields.get(key);
  if (!known) {
    const at = new Float32Array(width * height);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++)
        at[y * width + x] = when((x + 0.5) / width, (y + 0.5) / height);
    known = { width, height, at };
    fields.set(key, known);
  }
  return known;
}
export const ORDER = {
  /** From left to right, by a ragged edge. */
  across: (width: number, height: number, rough: number) =>
    field(`across${width},${height},${rough}`, width, height, (u, v) =>
      clamp(
        u * (1 - rough) + rough * cloud(u * 0.8, (v * 0.8 * height) / width),
      ),
    ),
  crust: () =>
    field('crust', 72, 72, (u, v) =>
      clamp(
        (Math.hypot(u - 0.5, v - 0.5) / 0.42) * 0.55 +
          0.45 * cloud(u * 0.9 + 0.3, v * 0.9),
      ),
    ),
  spots: (seed: number, zoom = 1.2) =>
    field(`spots${seed},${zoom}`, 72, 72, (u, v) =>
      cloud(u * zoom + seed * 0.37, v * zoom + seed * 0.61),
    ),
  disc: () =>
    field(
      'disc',
      72,
      72,
      (u, v) => Math.hypot(u - 0.5, v - 0.5) * 2 + 0.05 * cloud(u, v),
    ),
};

let mask: HTMLCanvasElement | undefined;
function maskOf({ width, height, at }: Field, shown: (at: number) => number) {
  mask ??= document.createElement('canvas');
  if (mask.width !== width) mask.width = width;
  if (mask.height !== height) mask.height = height;
  const pen = mask.getContext('2d', { willReadFrequently: true })!;
  const image = pen.createImageData(width, height);
  for (let i = 0; i < at.length; i++) {
    image.data[i * 4] = image.data[i * 4 + 1] = image.data[i * 4 + 2] = 255;
    image.data[i * 4 + 3] = 255 * shown(at[i]);
  }
  pen.putImageData(image, 0, 0);
  return mask;
}

export type Edge = {
  soft?: number;
  /** How wide the glowing band behind the front is. */
  edge?: number;
  color?: string;
  strength?: number;
};
/** Draws a picture as far as its field has come. */
export function reveal(
  pen: Pen,
  picture: Picture,
  [x, y, width, height]: [number, number, number, number],
  order: Field,
  come: number,
  { soft = 0.08, edge = 0, color = '#ffb04a', strength = 1 }: Edge = {},
) {
  const front = come * (1 + soft + edge);
  const wide = Math.ceil(width * screen.ratio);
  const high = Math.ceil(height * screen.ratio);
  const [part, on] = scratch(wide, high);
  on.drawImage(
    maskOf(order, (at) => clamp((front - at) / soft)),
    0,
    0,
    wide,
    high,
  );
  on.globalCompositeOperation = 'source-in';
  on.drawImage(picture, 0, 0, wide, high);
  pen.drawImage(part, x, y, width, height);
  if (!edge || front <= 0) return;
  const [band, over] = scratch(wide, high);
  over.drawImage(
    maskOf(order, (at) => {
      const k = (front - at) / edge;
      return k < 0 || k > 1 ? 0 : bump(k);
    }),
    0,
    0,
    wide,
    high,
  );
  over.globalCompositeOperation = 'source-in';
  over.fillStyle = color;
  over.fillRect(0, 0, wide, high);
  over.globalCompositeOperation = 'destination-in';
  over.drawImage(picture, 0, 0, wide, high);
  pen.save();
  pen.globalCompositeOperation = 'lighter';
  pen.globalAlpha *= strength;
  pen.drawImage(band, x, y, width, height);
  pen.restore();
}
