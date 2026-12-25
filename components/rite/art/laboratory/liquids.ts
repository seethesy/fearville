// The ten liquids: their colors and their painted pictures, ready to draw.
import { RITE_ART } from '@/lib/rite/art-assets';

export type Liquid = {
  hex: string;
  /** Its highlights and the light inside a full vial. */
  light: string;
  /** The light behind a full vial, where `hex` is too dark to shine. */
  glow?: string;
};
/** Each liquid by its number in `Vial.layers`. */
export const LIQUIDS: readonly Liquid[] = [
  { hex: '#50bf43', light: '#a9f58f' },
  { hex: '#d73142', light: '#ff8d93' },
  { hex: '#3164d8', light: '#8fc0ff' },
  { hex: '#9250c5', light: '#d7a4ff' },
  { hex: '#ffe047', light: '#fff4a6' },
  { hex: '#26b7b5', light: '#92f7f0' },
  { hex: '#df65ad', light: '#ffc0e4' },
  { hex: '#302c48', light: '#a48cff', glow: '#7a63e0' },
  { hex: '#ee8a2b', light: '#ffc98a' },
  { hex: '#c9cfd8', light: '#ffffff' },
];
export const LIQUID_HEXES = LIQUIDS.map(({ hex }) => hex);

/** The part of a picture that is drawn; its rounded ends are left out. */
const CROP = { x: 10, width: 380, height: 136 };
/** A picture's width when it is drawn one unit high. */
export const pictureWidth = (unit: number) => (unit * CROP.width) / CROP.height;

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
 * A liquid's picture `pixels` device pixels high, or null until it has loaded.
 * The first call loads it, so a board loads only the liquids it holds. It is
 * scaled once and kept, since a full vial redraws many times a second.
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
  const height = Math.max(1, Math.ceil(pixels));
  let copy = scaled.get(height);
  if (!copy) {
    copy = document.createElement('canvas');
    copy.height = height;
    copy.width = Math.ceil(pictureWidth(height));
    const ctx = copy.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      image,
      CROP.x,
      0,
      CROP.width,
      CROP.height,
      0,
      0,
      copy.width,
      copy.height,
    );
    // A board has one size at a time; a few cover a resize.
    if (scaled.size > 3) scaled.clear();
    scaled.set(height, copy);
  }
  return copy;
}
