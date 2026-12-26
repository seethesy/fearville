import { UserError } from '../http/response.ts';
import { storedPuzzle } from '../rite/bank.ts';
import { boardSize } from '../rite/board.ts';
import { difficultyOf } from '../rite/levels.ts';
import type { StandalonePuzzle } from '../rite/puzzle.ts';
import type { Pattern } from '../rite/types.ts';
import { CAMPAIGN } from './campaign-data.ts';

/** The difficulty the campaign's puzzles are played at. */
const CAMPAIGN_LEVEL = 1;
const boards = (pattern: Pattern) =>
  pattern === 'board' || pattern === 'lab' ? CAMPAIGN[pattern] : [];
/** How many levels a game's campaign has; 0 for a game without one. */
export const campaignLength = (pattern: Pattern) => boards(pattern).length;

/** The puzzle of campaign level `stage`, counted from 1. */
export function campaignPuzzle(
  pattern: Pattern,
  stage: number,
): StandalonePuzzle {
  const stored = boards(pattern)[stage - 1];
  if (!stored) throw new UserError('The campaign has no such level.');
  const seed = `campaign-${pattern}-${stage}`;
  const state = storedPuzzle(stored, seed);
  return {
    pattern,
    level: CAMPAIGN_LEVEL,
    difficulty: difficultyOf(CAMPAIGN_LEVEL),
    seed,
    revision: 0,
    ...(state.type === 'board'
      ? {
          board: {
            size: boardSize(state),
            blocks: state.blocks,
            par: state.par,
          },
        }
      : { lab: { vials: state.vials, par: state.par } }),
  };
}

/** Levels open in order: the first, and each one after a solved one. */
export const campaignOpen = (stage: number, solved: ReadonlySet<number>) =>
  stage === 1 || solved.has(stage) || solved.has(stage - 1);
