// The ten liquids: their colors and their painted pictures, ready to draw.
import { RITE_ART } from '@/lib/rite/art-assets';
import { LIQUID_PICTURE } from '@/lib/rite/liquid-rows';

export type Liquid = {
  hex: string;
  /** Its highlights and the light inside a full vial. */
  light: string;
  /** The far side of its surface, seen over its uneven edge. */
  far: string;
  /** The light behind a full vial, where `hex` is too dark to shine. */
  glow?: string;
};
/** Each liquid by its number in `Vial.layers`. */
export const LIQUIDS: readonly Liquid[] = [
  { hex: '#50bf43', light: '#a9f58f', far: '#85df71' },
  { hex: '#d73142', light: '#ff8d93', far: '#ef6873' },
  { hex: '#3164d8', light: '#8fc0ff', far: '#699bef' },
  { hex: '#9250c5', light: '#d7a4ff', far: '#bb82e8' },
  { hex: '#ffe047', light: '#fff4a6', far: '#ffec80' },
  { hex: '#26b7b5', light: '#92f7f0', far: '#67ddd8' },
  { hex: '#df65ad', light: '#ffc0e4', far: '#f29cce' },
  { hex: '#302c48', light: '#a48cff', far: '#937cf3', glow: '#7a63e0' },
  { hex: '#ee8a2b', light: '#ffc98a', far: '#f8b064' },
  { hex: '#c9cfd8', light: '#ffffff', far: '#e9ecef' },
];

type Picture = {
  image: HTMLImageElement;
  scaled: Map<number, HTMLCanvasElement>;
};
const pictures = new Map<number, Picture>();
const waiting = new Set<() => void>();

/** Calls `redraw` whenever a picture arrives; returns how to stop. */
export function onLiquidPicture(redraw: () => void) {
  waiting.add(redraw);
  return () => {
    waiting.delete(redraw);
  };
}

/**
 * A liquid's picture with `pixels` device pixels to each of its units, or null
 * until it has loaded. The first call loads it, so a board loads only the
 * liquids it holds. It is scaled once and kept, since a full vial redraws many
 * times a second.
 */
export function liquidPicture(color: number, pixels: number) {
  let picture = pictures.get(color);
  if (!picture) {
    picture = { image: new Image(), scaled: new Map() };
    pictures.set(color, picture);
    picture.image.onload = () => waiting.forEach((redraw) => redraw());
    picture.image.src = RITE_ART.liquids[color];
  }
  const { image, scaled } = picture;
  if (!image.complete || !image.naturalWidth) return null;
  const height = Math.max(1, Math.ceil(pixels * LIQUID_PICTURE.height));
  let copy = scaled.get(height);
  if (!copy) {
    copy = document.createElement('canvas');
    copy.height = height;
    copy.width = Math.ceil(pixels * LIQUID_PICTURE.width);
    const ctx = copy.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, copy.width, copy.height);
    // A board has one size at a time; a few cover a resize.
    if (scaled.size > 3) scaled.clear();
    scaled.set(height, copy);
  }
  return copy;
}
