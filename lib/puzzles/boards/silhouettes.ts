import { gridOf, type Mask } from './mask.ts';

/** How a board's outline is cut from its rectangle. */
export const CUTS = ['whole', 'stepped', 'holed', 'ragged'] as const;
export type Cut = (typeof CUTS)[number];

type Random = () => number;
const upTo = (random: Random, most: number) => Math.floor(random() * most);

/** Squares taken off each corner, up to `most` along a side. */
function stepped(rows: string[][], random: Random, most: number) {
  const [height, width] = [rows.length, rows[0].length];
  // One staircase for all four corners, or one for each.
  const alike = random() < 0.5;
  let deep = 1 + upTo(random, most);
  for (const [right, low] of [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ]) {
    if (!alike) deep = upTo(random, most + 1);
    for (let y = 0; y < deep; y++)
      for (let x = 0; x < deep - y; x++)
        rows[low ? height - 1 - y : y][right ? width - 1 - x : x] = '.';
  }
}
/** A hole of one to four squares that no edge of the board touches. */
function holed(rows: string[][], random: Random) {
  const [height, width] = [rows.length, rows[0].length];
  if (Math.min(height, width) < 4) return;
  const across = 1 + upTo(random, Math.min(2, width - 3));
  const down = 1 + upTo(random, Math.min(2, height - 3));
  const left = 1 + upTo(random, width - 1 - across);
  const top = 1 + upTo(random, height - 1 - down);
  for (let y = top; y < top + down; y++)
    for (let x = left; x < left + across; x++) rows[y][x] = '.';
}
/** Notches along the edge and gaps inside, wherever they fall. */
function ragged(rows: string[][], random: Random) {
  const [height, width] = [rows.length, rows[0].length];
  for (let left = 2 + upTo(random, 4); left; left--)
    rows[upTo(random, height)][upTo(random, width)] = '.';
}

/** An outline of its kind, or none when the cut leaves no board. */
export function silhouette(
  random: Random,
  width: number,
  height: number,
  cut: Cut,
): Mask | undefined {
  const rows = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => '#'),
  );
  if (cut === 'stepped')
    stepped(rows, random, Math.min(width, height) > 5 ? 2 : 1);
  if (cut === 'holed') {
    holed(rows, random);
    if (random() < 0.5) stepped(rows, random, 1);
  }
  if (cut === 'ragged') ragged(rows, random);
  const mask = rows.map((row) => row.join(''));
  try {
    return gridOf(mask).mask;
  } catch {
    return undefined;
  }
}

/** Playable squares, squares missing at the edge, and squares in holes. */
export function outlineOf(mask: Mask) {
  const [height, width] = [mask.length, mask[0].length];
  const outside = new Set<number>();
  const next: number[] = [];
  const see = (x: number, y: number) => {
    const at = y * width + x;
    if (
      x >= 0 &&
      y >= 0 &&
      x < width &&
      y < height &&
      mask[y][x] === '.' &&
      !outside.has(at)
    ) {
      outside.add(at);
      next.push(at);
    }
  };
  for (let x = 0; x < width; x++) {
    see(x, 0);
    see(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    see(0, y);
    see(width - 1, y);
  }
  for (const at of next) {
    const [x, y] = [at % width, Math.floor(at / width)];
    see(x + 1, y);
    see(x - 1, y);
    see(x, y + 1);
    see(x, y - 1);
  }
  const cells = mask.join('').split('#').length - 1;
  return {
    cells,
    notched: outside.size,
    holes: width * height - cells - outside.size,
  };
}
/** What a board looks like in one word, for a report on many of them. */
export function outlineName(mask: Mask) {
  const { notched, holes } = outlineOf(mask);
  if (holes) return 'with a hole';
  if (notched) return 'stepped or notched';
  return mask.length === mask[0].length ? 'square' : 'rectangle';
}
