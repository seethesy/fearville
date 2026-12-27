import { UserError } from '../http/response.ts';
import { storedPuzzle } from '../rite/bank.ts';
import { boardSize } from '../rite/board.ts';
import { CASES } from '../rite/edition.ts';
import { difficultyOf } from '../rite/levels.ts';
import type { StandalonePuzzle } from '../rite/puzzle.ts';
import type { Pattern } from '../rite/types.ts';
import { CAMPAIGN_CASES } from './campaign-cases.ts';
import { CAMPAIGN } from './campaign-data.ts';

/** The difficulty the campaign's puzzles are played at. */
const CAMPAIGN_LEVEL = 1;
/** How many levels a game's campaign has; 0 for a game without one. */
export const campaignLength = (pattern: Pattern) =>
  pattern === 'grid'
    ? CAMPAIGN_CASES.length
    : pattern === 'ritual'
      ? 0
      : CAMPAIGN[pattern].length;

/** What campaign level `stage` puts on the table. */
function stored(
  pattern: Pattern,
  stage: number,
  seed: string,
): Pick<StandalonePuzzle, 'board' | 'lab' | 'grid' | 'edition'> | undefined {
  if (pattern === 'ritual') return undefined;
  if (pattern === 'grid') {
    const known = CAMPAIGN_CASES[stage - 1];
    return (
      known && {
        edition: CASES,
        grid: {
          scope: known.scope,
          solution: known.solution,
          clues: known.clues.map((clue, i) => ({
            ...clue,
            id: `clue-${i + 1}`,
            holder: '',
            revealNight: 0,
          })),
        },
      }
    );
  }
  const known = CAMPAIGN[pattern][stage - 1];
  if (!known) return undefined;
  const state = storedPuzzle(known, seed);
  return state.type === 'board'
    ? {
        board: {
          size: boardSize(state),
          blocks: state.blocks,
          par: state.par,
        },
      }
    : { lab: { vials: state.vials, par: state.par } };
}

/** The puzzle of campaign level `stage`, counted from 1. */
export function campaignPuzzle(
  pattern: Pattern,
  stage: number,
): StandalonePuzzle {
  const seed = `campaign-${pattern}-${stage}`,
    puzzle = stored(pattern, stage, seed);
  if (!puzzle) throw new UserError('The campaign has no such level.');
  return {
    pattern,
    level: CAMPAIGN_LEVEL,
    difficulty: difficultyOf(CAMPAIGN_LEVEL),
    seed,
    revision: 0,
    campaignStage: stage,
    ...puzzle,
  };
}

/** Levels open in order: the first, and each one after a solved one. */
export const campaignOpen = (stage: number, solved: ReadonlySet<number>) =>
  stage === 1 || solved.has(stage) || solved.has(stage - 1);
