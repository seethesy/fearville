import type { Slide } from './board.ts';
import type { LabCode } from './lab-code.ts';
import type { BoardState } from './types.ts';

export type PuzzleBank = {
  board: {
    puzzle: BoardState;
    solution: Slide[];
    maxRemovedBlocks: number;
  }[];
  lab: LabCode[];
};
