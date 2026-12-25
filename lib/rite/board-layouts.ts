import type { BoardSize } from './types.ts';
/** The carriage's row, and the gate's: the same on every board of a size. */
export const GATE_ROW: Record<BoardSize, number> = { 5: 2, 6: 2, 7: 3 };
// Seed layouts for a 6 by 6 board. Each was found by a randomized search and
// lies in a connected cluster of positions whose farthest point is at least 28
// slides from a clear row. The generator walks the whole cluster and deals a random
// position that is 28-32 optimal slides from a clear row, then re-skins every
// block, so there are about 30,000 distinct starts. Format: one entry per block, key carriage first, as
// <x><y><length><h|v>.
export const BOARD_LAYOUTS = [
  '022h 212v 442v 522v 322v 402h 302v 042v 252h 143h 032h 542v 412h 422v',
  '122h 502v 413v 012v 242v 203h 312v 102v 352h 033v 342h 232h',
  '022h 502v 212v 442v 052h 003h 323v 032v 142h 312h 132h 302h 432h 542v',
  '022h 212v 312v 132h 423v 202h 522v 253h 143h 002v 542v 412h 402h',
  '022h 312v 423v 523v 152h 212v 102h 452h 002v 132h 302h 143h 412h',
  '022h 522v 423v 202h 313h 152h 542v 402h 002v 043h 212v 352h 332v',
  '022h 432v 523v 212v 032v 302v 353h 143h 322v 402h 412v',
  '022h 402v 502v 322v 452h 002v 422v 342v 222v 442h 522v 202h 113h',
  '322h 302v 232v 503v 352h 122v 212v 022v 332v 102h 402v 432h 442h 152h',
  '022h 322v 222v 143h 522v 032v 302v 252h 412h 402h 542v',
  '022h 522v 402v 322v 342v 113h 222v 442h 502v 103h 422v 002v 053h',
  '122h 323v 513v 422v 202v 043h 252h 442v 022v 002h 312h',
  '122h 332v 232v 513v 413v 442h 032h 012v 252h 312v 103h',
  '022h 533v 213v 322v 313h 042v 102h 302h 132v 242h 432v 253h',
  '022h 222v 502v 402v 442h 053h 112h 302v 242h 332h 522v 032v 003h',
  '022h 332v 423v 512v 212v 252h 532v 002v 132h 312h 043h 402h 202h',
  '122h 202v 512v 323v 002h 043h 153h 312h 422v 022v 442v',
  '222h 302v 403v 112v 032h 232v 343h 522v 502v 042v 253h 002h 012v',
  '022h 423v 212v 522v 143h 542v 412h 252h 202h 002v 312v 052h 132h 402h',
  '022h 512v 422v 152h 143h 302v 032h 322v 212v 442v 402h 042v 542v',
  '022h 523v 402v 042v 032h 502v 422v 202h 102v 232v 342v 322v 452h 212v',
  '022h 523v 242v 402v 003h 032v 303v 342h 052h 013h 422v 232h',
  '222h 232v 332v 422v 032h 513v 003v 442h 202h 103v 352h 152h 402h',
  '122h 323v 202v 442v 512v 422v 252h 022v 052h 002h 043h 312h',
  '222h 302v 233v 002v 503v 352h 442h 112v 052h 032h 412v 332v 102h',
  '022h 302v 523v 402h 432v 143h 322v 032v 212v 452h 412v',
  '022h 222v 403v 002v 442h 332v 112h 253h 312v 103h 502v 522v',
  '022h 212v 423v 132h 252h 052h 102v 143h 532v 202h 312h 402h',
  '022h 313v 442v 252h 302h 032h 232v 212v 042v 422v 502v 532v 102v',
  '122h 312v 232v 413v 002h 442h 042v 522v 012h 022v 153h 502v 332v',
  '022h 532v 222v 032h 442v 043h 332h 402h 202h 342v 152h 002v 512v',
  '022h 422v 342v 302h 003h 452h 442h 032v 312h 212v 502v 522v 133h',
  '122h 313v 423v 352h 202v 303h 532v 242h 512v 022v 002v 142v',
  '122h 512v 232v 302v 052h 402h 322v 112h 012v 342h 252h 412v 032v 542v',
  '022h 213v 313v 542v 242h 102h 412h 302h 052h 442v 132v 432h 032v 252h',
  '122h 513v 413v 232v 102v 343h 003v 402h 152h 032h 352h 212h 202h',
  '022h 413v 232v 502v 103h 342v 032h 322v 522v 002v 442h 212h',
  '022h 303v 512v 402v 002v 053h 212v 043h 422v 133h 102h',
  '222h 413v 242v 302v 112h 512v 342h 052h 132v 032v 232h 532v 012v',
  '122h 322v 403v 232v 202v 142v 452h 342h 252h 002h 042v 432h 302v 502v',
  '022h 322v 232v 452h 402v 422v 442h 113h 202h 032h 522v 502v 342v 002v',
  '022h 502v 323v 442v 002v 102h 043h 212v 302h 312h 432h',
  '122h 242v 302v 413v 012v 052h 342h 402h 132h 032v 322v 523v 112h',
  '322h 402v 503v 332v 202h 212v 042h 002v 102v 052h 132h 022v 432h 352h',
  '022h 423v 212v 232h 053h 412h 202h 522v 542v 142h 032v 342v 402h 102v',
  '122h 202v 312v 303h 423v 542v 242h 253h 022v 002v 132v 522v 412h',
  '222h 202v 513v 342v 122v 242v 232h 303h 012h 052h 422v 442h',
  '022h 312v 212v 002v 153h 522v 402h 542v 412h 132v 232h 433v 102h',
  '022h 212v 512v 423v 043h 402h 202h 253h 332v 542v 002v 312h 132h',
  '222h 302v 232v 542v 333h 042h 003h 022v 412v 253h 402h 012h',
  '222h 342v 202v 502v 232v 442h 522v 332h 033v 012v 002h 112v 152h',
  '322h 332v 213v 502v 352h 102v 402v 522v 442h 152h 032h 202h 002v 042v',
  '122h 323v 422v 252h 512v 022v 532v 312h 043h 002h 202v 442v',
  '122h 532v 323v 442v 043h 002h 153h 422v 022v 202v 312h 512v',
  '122h 242v 342v 502v 413v 042h 452h 002h 012v 133h 522v 442h',
  '022h 323v 222v 502v 102h 442h 402v 352h 113h 422v 002v 522v 152h',
  '022h 502v 222v 402v 113h 342v 422v 053h 103h 442h 322v 002v 522v',
  '122h 242v 502v 402v 132v 342h 052h 232h 003h 422v 522v',
  '022h 313v 212v 432v 002v 542v 412h 522v 202h 143h 402h 132h',
  '122h 323v 513v 202v 002h 442v 312h 153h 043h 422v 022v',
  '122h 403v 542v 322v 342h 242v 052h 132v 103h 032v 432h 512v 012v 212h',
  '022h 222v 302v 402v 242v 132v 003h 333h 052h 342h 542v 032v',
  '222h 502v 403v 032h 442h 232v 253h 202v 012v 522v 332v 002h 142v',
  '022h 322v 222v 432h 153h 512v 213h 002v 143h 202h 542v 402h',
  '022h 502v 242v 412v 343h 203h 012h 032v 002h 132h 052h 312v 332h 522v',
  '122h 302v 413v 202v 402h 142v 513v 243h 012v 232h 252h 032h',
  '122h 323v 242v 032v 052h 502v 442h 002h 522v 302h 352h 012v 132h',
  '022h 212v 403v 312v 442h 332v 103h 152h 352h 002v 502v 032h',
  '022h 512v 312v 222v 102h 242h 253h 042v 432v 013h 303h 032h 533v',
  '022h 222v 502v 412v 342h 052h 432h 003h 322v 142h 302v 112h 032v 352h',
  '322h 203v 502v 442h 002h 132h 332v 522v 033v 153h 112v',
  '022h 512v 233v 332h 303v 112h 533v 002v 102h 052h 402h',
  '022h 512v 203v 322v 243h 142v 252h 303h 132h 312h 452h 422v 032v 532v',
  '022h 203v 533v 032v 352h 303h 312v 412h 132v 422v 243h 232h 152h',
  '022h 522v 222v 242h 442v 013h 312v 302h 003h 332h 042v 153h 542v',
  '222h 512v 422v 032h 043h 002h 333v 012v 442v 053h 202v 312h',
  '022h 523v 312v 212v 132h 252h 102h 143h 052h 302h 423v 002v 412h',
  '122h 503v 312v 102v 242v 342h 052h 203h 232h 413v 023v',
  '022h 302v 403v 212v 052h 102h 233h 132v 002v 513v 242v',
  '222h 202v 513v 022v 442h 332h 232v 342v 412v 012h 152h 303h',
  '122h 333v 202v 442v 053h 012h 412v 432h 042h 512v 303h 022v',
  '122h 403v 232v 322v 032v 542v 212h 432h 132v 512v 002h 253h 342h 012v',
  '122h 322v 412v 053h 202v 022v 042h 432h 012h 303h 243h 352h 542v',
  '022h 213v 412v 432h 302v 512v 153h 242h 042v 542v 322v',
  '122h 522v 403v 232v 042v 442h 502v 202h 332v 012h 352h 312v 022v',
  '122h 323v 522v 202v 313h 022v 542v 132h 042v 153h 002h 422v',
  '022h 212v 312v 412h 423v 523v 132h 252h 143h 102h 302h 052h 002v',
  '022h 312v 502v 442h 413v 222v 112h 002v 332v 103h 522v 153h',
  '022h 212v 313v 432v 253h 132h 402h 143h 202h 522v 412h 002v 542v',
  '022h 213v 323v 542v 432h 142h 102h 052h 032v 312h 302h 252h 442v',
  '022h 212v 522v 002v 423v 313h 043h 402h 542v 332v 202h 132h',
  '022h 313v 413v 212v 542v 142v 253h 032h 042v 512v 232v',
  '022h 322v 222v 542v 153h 113h 143h 432h 002v 103h 403v',
  '122h 202v 312v 533v 052h 252h 012h 303h 022v 332h 342h 132v 232v',
  '022h 512v 423v 143h 132h 152h 402h 452h 212v 202h 532v 312h 002v',
  '022h 403v 322v 243h 432h 252h 042v 113h 103h 542v 512v 222v',
];

// How many blocks a random layout aims for, carriage included, least and most.
const BLOCK_COUNT: Record<BoardSize, readonly [number, number]> = {
  5: [8, 10],
  6: [10, 13],
  7: [14, 18],
};
/**
 * A random layout in the format of `BOARD_LAYOUTS`. The number of tries is
 * fixed, so a seed always gives the same layout. The caller solves it: many
 * layouts are too easy, and some cannot be solved.
 */
export function randomLayout(size: BoardSize, random: () => number): string[] {
  const row = GATE_ROW[size],
    keyX = Math.floor(random() * 2),
    [least, most] = BLOCK_COUNT[size],
    count = least + Math.floor(random() * (most - least + 1)),
    taken = new Set([row * size + keyX, row * size + keyX + 1]),
    layout = [`${keyX}${row}2h`];
  for (let tries = 0; tries < 200 && layout.length < count; tries++) {
    const len = random() < 0.7 ? 2 : 3,
      horiz = random() < 0.5,
      x = Math.floor(random() * (horiz ? size - len + 1 : size)),
      y = Math.floor(random() * (horiz ? size : size - len + 1));
    // Neither could ever leave the carriage's way: a block lying in its row,
    // or an upright one too long to stand wholly above or below that row.
    if (horiz ? y === row : x > keyX && len > Math.max(row, size - 1 - row))
      continue;
    const cells = Array.from(
      { length: len },
      (_, i) => (y + (horiz ? 0 : i)) * size + x + (horiz ? i : 0),
    );
    if (cells.some((cell) => taken.has(cell))) continue;
    for (const cell of cells) taken.add(cell);
    layout.push(`${x}${y}${len}${horiz ? 'h' : 'v'}`);
  }
  return layout;
}
