import type { Slide } from './board.ts';
import type { Block } from './types.ts';

/**
 * A stored Escape board in about a hundred characters: its layout, a dot and
 * a shortest solution. The layout is four characters a block, the carriage
 * first: `<x><y><length><h|v>`. The solution is two characters a move: which
 * block moves (its place in the layout, base 36) and the square its near end
 * comes to rest on along its own line. A third part names the blocks where
 * they are not simply numbered in order. Skins are not stored, because every
 * deal picks its own.
 */
export const boardMovesStored = (code: string) => code.split('.')[1].length / 2;

export function encodeBoard(blocks: Block[], solution: Slide[]) {
  const ids = blocks.slice(1).map((block) => +block.id.slice(1));
  const parts = [
    blocks
      .map(({ x, y, len, horiz }) => `${x}${y}${len}${horiz ? 'h' : 'v'}`)
      .join(''),
    solution
      .map((move) => {
        const i = blocks.findIndex((block) => block.id === move.block);
        return i.toString(36) + (blocks[i].horiz ? move.x : move.y);
      })
      .join(''),
  ];
  if (ids.some((id, i) => id !== i))
    parts.push(ids.map((id) => id.toString(36)).join(''));
  return parts.join('.');
}

export function decodeBoard(code: string): {
  blocks: Block[];
  solution: Slide[];
} {
  const [layout, moves, ids] = code.split('.');
  const blocks = (layout.match(/.{4}/g) ?? []).map((text, i): Block => {
    const len = Number(text[2]) as 2 | 3;
    return {
      id: i ? `b${ids ? parseInt(ids[i - 1], 36) : i - 1}` : 'key',
      kind: i ? (len === 2 ? 'wood' : 'tree') : 'carriage',
      x: +text[0],
      y: +text[1],
      len,
      horiz: text[3] === 'h',
      ...(i ? {} : { key: true }),
    };
  });
  return {
    blocks,
    solution: (moves.match(/.{2}/g) ?? []).map((text) => {
      const { id, horiz, x, y } = blocks[parseInt(text[0], 36)];
      return horiz
        ? { block: id, x: +text[1], y }
        : { block: id, x, y: +text[1] };
    }),
  };
}
