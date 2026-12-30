import { UserError } from '../http/response.ts';
import { storedPuzzle } from '../rite/bank.ts';
import { boardSize } from '../rite/board.ts';
import { CASES } from '../rite/edition.ts';
import { difficultyOf } from '../rite/levels.ts';
import type { StandalonePuzzle } from '../rite/puzzle.ts';
import type { Pattern } from '../rite/types.ts';
import { CAMPAIGN_CASES } from './campaign-cases.ts';
import { CAMPAIGN } from './campaign-data.ts';
import { CAMPAIGN_LEVEL, type RoomGame } from './games.ts';
import { type AnyPuzzle, type RoomPuzzle } from './room-deals.ts';
import { SEAL_STAGES } from './seal/stages.ts';
import { SOULS_STAGES } from './souls/stages.ts';
import { SPELL_STAGES, stageDeal } from './spell/stages.ts';

/** How many levels a game's campaign has; 0 for a game without one. */
export function campaignLength(pattern: RoomGame) {
  switch (pattern) {
    case 'grid':
      return CAMPAIGN_CASES.length;
    case 'ritual':
      return 0;
    case 'souls':
    case 'seal':
      return ROOM_STAGES[pattern].length;
    case 'spell':
      return SPELL_STAGES.length;
    default:
      return CAMPAIGN[pattern].length;
  }
}

/** The games whose stages are written out with their answers. */
const ROOM_STAGES = { souls: SOULS_STAGES, seal: SEAL_STAGES };
const NO_STAGE = 'The campaign has no such level.';
function roomStage(
  pattern: keyof typeof ROOM_STAGES,
  stage: number,
): RoomPuzzle {
  const known = ROOM_STAGES[pattern][stage - 1];
  if (!known) throw new UserError(NO_STAGE);
  return {
    pattern,
    level: CAMPAIGN_LEVEL,
    seed: known.id,
    revision: 0,
    campaignStage: stage,
    board: known.board,
    answer: known.answer,
  };
}
/** Spellcaster's stages grow harder, and each is scored by its difficulty. */
function spellStage(stage: number): RoomPuzzle {
  const known = SPELL_STAGES[stage - 1];
  if (!known) throw new UserError(NO_STAGE);
  return {
    pattern: 'spell',
    level: known.level,
    seed: `campaign-spell-${stage}`,
    revision: 0,
    campaignStage: stage,
    ...stageDeal(known),
  };
}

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
): StandalonePuzzle;
export function campaignPuzzle(pattern: RoomGame, stage: number): AnyPuzzle;
export function campaignPuzzle(pattern: RoomGame, stage: number): AnyPuzzle {
  if (pattern === 'souls' || pattern === 'seal')
    return roomStage(pattern, stage);
  if (pattern === 'spell') return spellStage(stage);
  const seed = `campaign-${pattern}-${stage}`,
    puzzle = stored(pattern, stage, seed);
  if (!puzzle) throw new UserError(NO_STAGE);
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
