import {
  PUZZLE_GAME_OFF,
  puzzleGameOn,
  type AnyFlags,
} from '../flags/catalog.ts';
import { UserError } from '../http/response.ts';
import { notOffered, type Level } from '../rite/levels.ts';
import {
  CAMPAIGN_LEVEL,
  GAME_NAMES,
  gameLevels,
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
 * Refuses a board of `game` at `level` that may not be served: its game is off
 * or lacks the level. Another board never stands in for a refused one.
 */
export function requirePlayable(flags: AnyFlags, game: RoomGame, level: Level) {
  if (!puzzleGameOn(flags, game)) throw new UserError(PUZZLE_GAME_OFF);
  requireLevel(game, level);
}

/** The same for what a request asks to open, where it names a game. */
export function requireSource(flags: AnyFlags, wanted: PuzzleSource) {
  if (!('pattern' in wanted)) return;
  const level = wanted.source === 'free' ? wanted.level : CAMPAIGN_LEVEL;
  requirePlayable(flags, wanted.pattern, level);
}
