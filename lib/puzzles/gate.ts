import {
  PUZZLE_GAME_OFF,
  puzzleGameOn,
  type AnyFlags,
} from '../flags/catalog.ts';
import { UserError } from '../http/response.ts';
import { notOffered, type Level } from '../rite/levels.ts';
import type { Pattern } from '../rite/types.ts';
import {
  CAMPAIGN_LEVEL,
  GAME_NAMES,
  gameLevels,
  isPattern,
  type RoomGame,
} from './games.ts';
import type { PuzzleSource } from './types.ts';

/** Refuses a level that is locked in a game, whoever asks for it. */
export function requireLevel(game: RoomGame, level: Level) {
  const levels = gameLevels(game);
  if (!levels.includes(level))
    throw new UserError(notOffered(GAME_NAMES[game], level, levels));
}

/**
 * The game, once a board of it at `level` may be served: it is on, has the
 * level and has boards to deal, which the games of the Puzzle Room alone do
 * not have. Another board never stands in for a refused one.
 */
export function playable(
  flags: AnyFlags,
  game: RoomGame,
  level: Level,
): Pattern {
  if (!puzzleGameOn(flags, game)) throw new UserError(PUZZLE_GAME_OFF);
  requireLevel(game, level);
  if (isPattern(game)) return game;
  throw new UserError(
    `${GAME_NAMES[game]} has no puzzles yet. Choose another game.`,
  );
}

/** What a request asks to open, once its game can be played at all. */
export function playableSource(
  flags: AnyFlags,
  wanted: PuzzleSource,
): PuzzleSource<Pattern> {
  if (!('pattern' in wanted)) return wanted;
  const level = wanted.source === 'free' ? wanted.level : CAMPAIGN_LEVEL;
  return { ...wanted, pattern: playable(flags, wanted.pattern, level) };
}
