import type { BoardSize } from './types.ts';

/** Escape boards in the text form of `board-code.ts`. */
export type BoardFamily = { size: BoardSize; boards: string[] };
/** Laboratory boards of one size in the text form of `lab-code.ts`. */
export type LabFamily = { colors: number; units: number; boards: string[] };
export type PuzzleBank = {
  /** What tables' vigils are dealt from. */
  night: {
    /** The seed layouts with at most this many of their blocks taken out. */
    board: (BoardFamily & { maxRemovedBlocks: number })[];
    lab: LabFamily;
  };
  /** What the Puzzle Room's levels are dealt from. */
  levels: { board: BoardFamily[]; lab: LabFamily[] };
};
