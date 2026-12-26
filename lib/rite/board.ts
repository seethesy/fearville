import { UserError } from '../http/response.ts';
import { rng, shuffle } from './random.ts';
import {
  BOARD_SIZES,
  type Block,
  type BoardSize,
  type BoardState,
} from './types.ts';
import { BOARD_LAYOUTS, randomLayout } from './board-layouts.ts';
import { generationInteger } from './generation-limits.ts';
export type Slide = { block: string; x: number; y: number };
/** Squares along each side of a board whose own size was never saved. */
export const DEFAULT_BOARD_SIZE: BoardSize = 6;
/** A board's squares along each side. A saved board without a size is 6 by 6. */
export const boardSize = (board: { size?: BoardSize }): BoardSize =>
  board.size ?? DEFAULT_BOARD_SIZE;
export function slide(
  blocks: Block[],
  move: Slide,
  size: BoardSize = DEFAULT_BOARD_SIZE,
): Block[] | null {
  const b = blocks.find((b) => b.id === move.block);
  if (
    !b ||
    !Number.isInteger(move.x) ||
    !Number.isInteger(move.y) ||
    (b.horiz ? move.y !== b.y : move.x !== b.x) ||
    (move.x === b.x && move.y === b.y)
  )
    return null;
  const dest = b.horiz ? move.x : move.y,
    start = b.horiz ? b.x : b.y;
  if (dest < 0 || dest + b.len > size) return null;
  const occupied = new Set(
    blocks
      .filter((q) => q.id !== b.id)
      .flatMap((q) =>
        Array.from(
          { length: q.len },
          (_, i) => (q.y + (q.horiz ? 0 : i)) * size + q.x + (q.horiz ? i : 0),
        ),
      ),
  );
  for (let p = Math.min(start, dest); p < Math.max(start, dest) + b.len; p++)
    if (occupied.has(b.horiz ? b.y * size + p : p * size + b.x)) return null;
  return blocks.map((q) =>
    q.id === b.id ? { ...q, x: move.x, y: move.y } : q,
  );
}
/**
 * Solved: nothing stands between the red carriage and the gate at the end of
 * its row. The carriage then leaves by itself, which is not a move.
 */
export function boardSolved(blocks: Block[]) {
  const key = blocks.find((b) => b.key);
  if (!key) return false;
  const from = key.x + key.len;
  return blocks.every(
    (b) =>
      b.key ||
      b.x < from ||
      (b.horiz ? b.y !== key.y : key.y < b.y || key.y >= b.y + b.len),
  );
}
/**
 * A saved board as the rules read it: with its size and, once its row is
 * clear, solved, whoever cleared it. A board saved without a size counted the
 * carriage's own run as its last move, so its counts drop by that one. Returns
 * the same object when there is nothing to change.
 */
export function settledBoard(state: BoardState): BoardState {
  const solved = state.solved || boardSolved(state.blocks);
  if (state.size !== undefined && solved === state.solved) return state;
  const extra = state.size === undefined ? 1 : 0;
  return {
    ...state,
    size: boardSize(state),
    par: Math.max(0, state.par - extra),
    distance: solved
      ? 0
      : state.distance && Math.max(1, state.distance - extra),
    solved,
  };
}
export function boardMoves(
  blocks: Block[],
  size: BoardSize = DEFAULT_BOARD_SIZE,
) {
  const out: { move: Slide; blocks: Block[] }[] = [];
  for (const b of blocks)
    for (let p = 0; p <= size - b.len; p++) {
      const move = { block: b.id, x: b.horiz ? p : b.x, y: b.horiz ? b.y : p };
      const next = slide(blocks, move, size);
      if (next) out.push({ move, blocks: next });
    }
  return out;
}
/** `boardSolved` on a solver's occupancy grid (-1 is a free square). */
function wayClear(
  occupied: Int8Array,
  key: Block,
  at: number,
  size: BoardSize,
) {
  for (let x = at + key.len; x < size; x++)
    if (occupied[key.y * size + x] !== -1) return false;
  return true;
}
export function solveBoard(
  blocks: Block[],
  cap = 100000,
  deadline = Infinity,
  size: BoardSize = DEFAULT_BOARD_SIZE,
): Slide[] | null | undefined {
  const start = blocks
    .map((b) => String.fromCharCode(48 + (b.horiz ? b.x : b.y)))
    .join('');
  const queue = [start],
    parents = [-1],
    steps: (Slide | null)[] = [null],
    seen = new Set([start]);
  const keyIndex = blocks.findIndex((b) => b.key),
    key = blocks[keyIndex];
  const occupied = new Int8Array(size * size);
  for (let i = 0; i < queue.length; i++) {
    if (i % 64 === 0 && performance.now() >= deadline) return undefined;
    const state = queue[i];
    occupied.fill(-1);
    for (let j = 0; j < blocks.length; j++) {
      const b = blocks[j],
        pos = state.charCodeAt(j) - 48;
      for (let n = 0; n < b.len; n++)
        occupied[b.horiz ? b.y * size + pos + n : (pos + n) * size + b.x] = j;
    }
    if (wayClear(occupied, key, state.charCodeAt(keyIndex) - 48, size)) {
      const path: Slide[] = [];
      for (let j = i; parents[j] >= 0; j = parents[j]) path.push(steps[j]!);
      return path.reverse();
    }
    if (seen.size > cap) return undefined;
    for (let j = 0; j < blocks.length; j++) {
      const b = blocks[j],
        pos = state.charCodeAt(j) - 48;
      for (const dir of [-1, 1])
        for (let p = pos + dir; p >= 0 && p + b.len <= size; p += dir) {
          const edge = dir < 0 ? p : p + b.len - 1;
          if (occupied[b.horiz ? b.y * size + edge : edge * size + b.x] !== -1)
            break;
          const next =
            state.slice(0, j) +
            String.fromCharCode(48 + p) +
            state.slice(j + 1);
          if (seen.has(next)) continue;
          seen.add(next);
          queue.push(next);
          parents.push(i);
          steps.push({
            block: b.id,
            x: b.horiz ? p : b.x,
            y: b.horiz ? b.y : p,
          });
        }
    }
  }
  return null;
}
/** The generator's default fewest moves on a 6 by 6 board, least and most. */
export const BOARD_PAR = [28, 32] as const;
const DEFAULT_MOVES: Record<BoardSize, readonly [number, number]> = {
  5: [5, 9],
  6: BOARD_PAR,
  7: [8, 20],
};
const MOST_SLIDES = 60;
export type BoardGenerationOptions = {
  size?: BoardSize;
  minMoves?: number;
  maxMoves?: number;
  // Removing blockers changes the dependency graph, rather than merely the
  // appearance of a known layout. Every changed layout is solved again.
  // Only the 6 by 6 seed layouts use it: other sizes draw fresh layouts.
  maxRemovedBlocks?: number;
  candidateLimit?: number;
  searchLimit?: number;
};
export function boardGenerationOptions(options: BoardGenerationOptions = {}) {
  const size = options.size ?? DEFAULT_BOARD_SIZE;
  if (!BOARD_SIZES.includes(size))
    throw new UserError('Choose a board size of 5, 6 or 7.');
  const minMoves = generationInteger(
    options.minMoves,
    DEFAULT_MOVES[size][0],
    1,
    MOST_SLIDES,
    'Minimum slides',
  );
  return {
    size,
    minMoves,
    maxMoves: generationInteger(
      options.maxMoves,
      Math.max(minMoves, DEFAULT_MOVES[size][1]),
      minMoves,
      MOST_SLIDES,
      'Maximum slides',
    ),
    maxRemovedBlocks: generationInteger(
      options.maxRemovedBlocks,
      0,
      0,
      5,
      'Removed blockers',
    ),
    candidateLimit: generationInteger(
      options.candidateLimit,
      64,
      1,
      128,
      'Board candidates',
    ),
    searchLimit: generationInteger(
      options.searchLimit,
      40000,
      100,
      200000,
      'Board search states',
    ),
  };
}
type Field = { states: string[]; dist: Int16Array };
// Every position reachable from `blocks`, with its fewest slides to a clear way out.
export function boardField(
  blocks: Block[],
  cap = 40000,
  size: BoardSize = DEFAULT_BOARD_SIZE,
): Field | null {
  const start = blocks
    .map((b) => String.fromCharCode(48 + (b.horiz ? b.x : b.y)))
    .join('');
  const states = [start],
    index = new Map([[start, 0]]),
    keyIndex = blocks.findIndex((b) => b.key),
    occupied = new Int8Array(size * size);
  const occupy = (state: string) => {
    occupied.fill(-1);
    for (let j = 0; j < blocks.length; j++) {
      const b = blocks[j],
        pos = state.charCodeAt(j) - 48;
      for (let n = 0; n < b.len; n++)
        occupied[b.horiz ? b.y * size + pos + n : (pos + n) * size + b.x] = j;
    }
  };
  const neighbours = (state: string, visit: (next: string) => void) => {
    occupy(state);
    for (let j = 0; j < blocks.length; j++) {
      const b = blocks[j],
        pos = state.charCodeAt(j) - 48;
      for (const dir of [-1, 1])
        for (let p = pos + dir; p >= 0 && p + b.len <= size; p += dir) {
          const edge = dir < 0 ? p : p + b.len - 1;
          if (occupied[b.horiz ? b.y * size + edge : edge * size + b.x] !== -1)
            break;
          visit(
            state.slice(0, j) +
              String.fromCharCode(48 + p) +
              state.slice(j + 1),
          );
        }
    }
  };
  for (let i = 0; i < states.length; i++) {
    if (states.length > cap) return null;
    neighbours(states[i], (next) => {
      if (!index.has(next)) {
        index.set(next, states.length);
        states.push(next);
      }
    });
  }
  // Slides are reversible, so a breadth-first sweep out from every solved
  // position gives each position its optimal number of slides.
  const dist = new Int16Array(states.length).fill(-1),
    queue: number[] = [];
  states.forEach((s, i) => {
    occupy(s);
    if (
      wayClear(occupied, blocks[keyIndex], s.charCodeAt(keyIndex) - 48, size)
    ) {
      dist[i] = 0;
      queue.push(i);
    }
  });
  for (let h = 0; h < queue.length; h++) {
    const d = dist[queue[h]];
    neighbours(states[queue[h]], (next) => {
      const k = index.get(next)!;
      if (dist[k] < 0) {
        dist[k] = d + 1;
        queue.push(k);
      }
    });
  }
  return { states, dist };
}
const SKINS = {
  2: ['wood', 'crates', 'car'],
  3: ['tree', 'brick', 'coach'],
} as const;
export function boardCandidate(
  seed: string,
  _members: number,
  attempt: number,
  options: BoardGenerationOptions = {},
): BoardState | null {
  const settings = boardGenerationOptions(options);
  const { size } = settings;
  const random = rng(`${seed}:${attempt}`);
  const layout =
    size === DEFAULT_BOARD_SIZE
      ? BOARD_LAYOUTS[Math.floor(random() * BOARD_LAYOUTS.length)].split(' ')
      : randomLayout(size, random);
  let base: Block[] = layout.map((code, i) => {
    const len = Number(code[2]) as 2 | 3;
    return i === 0
      ? {
          id: 'key',
          kind: 'carriage',
          x: +code[0],
          y: +code[1],
          len,
          horiz: true,
          key: true,
        }
      : {
          id: `b${i - 1}`,
          kind: SKINS[len][Math.floor(random() * 3)],
          x: +code[0],
          y: +code[1],
          len,
          horiz: code[3] === 'h',
        };
  });
  const removed =
    size === DEFAULT_BOARD_SIZE
      ? Math.floor(random() * (settings.maxRemovedBlocks + 1))
      : 0;
  let blocks: Block[], target: number;
  if (removed) {
    const remove = new Set(
      shuffle(
        base.filter((b) => !b.key),
        random,
      )
        .slice(0, removed)
        .map((b) => b.id),
    );
    base = base.filter((b) => !remove.has(b.id));
    // A reversible walk creates additional starts in the changed geometry.
    // Avoid undoing the immediately preceding move and parking the carriage
    // at the gate; the search below certifies the start the walk ends on.
    let previous = '';
    const walks = 12 + Math.floor(random() * 25);
    for (let i = 0; i < walks; i++) {
      const moves = boardMoves(base, size).filter(
        (m) =>
          m.move.block !== previous &&
          !m.blocks.some((b) => b.key && b.x + b.len === size),
      );
      if (!moves.length) break;
      const next = moves[Math.floor(random() * moves.length)];
      base = next.blocks;
      previous = next.move.block;
    }
    // Enumerating the entire component after removing blockers can explode.
    // A bounded shortest-path search certifies only the selected start.
    const solution = solveBoard(base, settings.searchLimit, Infinity, size);
    if (!solution || solution.length < settings.minMoves) return null;
    target =
      settings.minMoves +
      Math.floor(
        random() *
          (Math.min(settings.maxMoves, solution.length) -
            settings.minMoves +
            1),
      );
    blocks = base;
    for (const move of solution.slice(0, solution.length - target))
      blocks = slide(blocks, move, size)!;
  } else {
    const field = boardField(base, settings.searchLimit, size);
    if (!field) return null;
    const deepest = field.dist.reduce(
      (max, distance) => Math.max(max, distance),
      0,
    );
    if (deepest < settings.minMoves) return null;
    target =
      settings.minMoves +
      Math.floor(
        random() *
          (Math.min(deepest, settings.maxMoves) - settings.minMoves + 1),
      );
    const starts = field.states.filter((_, i) => field.dist[i] === target);
    const start = starts[Math.floor(random() * starts.length)];
    blocks = base.map((b, j) => {
      const p = start.charCodeAt(j) - 48;
      return b.horiz ? { ...b, x: p } : { ...b, y: p };
    });
  }
  return {
    type: 'board',
    size,
    blocks,
    original: structuredClone(blocks),
    par: target,
    distance: target,
    solved: false,
  };
}
export function generateBoard(
  seed: string,
  members: number,
  options: BoardGenerationOptions = {},
): BoardState {
  const settings = boardGenerationOptions(options);
  for (let attempt = 0; attempt < settings.candidateLimit; attempt++) {
    const candidate = boardCandidate(seed, members, attempt, settings);
    if (candidate) return candidate;
  }
  throw new UserError(
    'Could not certify an Escape puzzle within the generation budget. Adjust the difficulty or try another seed.',
  );
}
