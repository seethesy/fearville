import { LEVELS, type Level } from '../rite/levels.ts';
import { PATTERNS, type Pattern } from '../rite/types.ts';

/**
 * The games of the Puzzle Room alone. They are never a vigil's puzzle, so they
 * stand apart from `PATTERNS`, which the Night Rite deals from and sets up.
 */
export const ROOM_ONLY = {
  souls: 'Lost Souls',
  seal: 'Seal of Warding',
  spell: 'Spellcaster',
} as const;
export type RoomOnlyGame = keyof typeof ROOM_ONLY;
/** Every game the Puzzle Room knows, by the name links and stored rows use. */
export type RoomGame = Pattern | RoomOnlyGame;
export const GAME_NAMES: Record<RoomGame, string> = {
  ...PATTERNS,
  ...ROOM_ONLY,
};

export const isGame = (value: unknown): value is RoomGame =>
  typeof value === 'string' && Object.hasOwn(GAME_NAMES, value);
export const isPattern = (game: RoomGame): game is Pattern =>
  Object.hasOwn(PATTERNS, game);

/** The games that can be played beside a game at a table, in the order the page
 * there shows them. */
export type TableGame = Pattern | 'spell';
export const TABLE_GAMES = [
  'board',
  'lab',
  'grid',
  'ritual',
  'spell',
] as const satisfies TableGame[];
export const isTableGame = (game: RoomGame): game is TableGame =>
  (TABLE_GAMES as readonly RoomGame[]).includes(game);

/** Whether a game's solves are scored: it has results and a Leaderboard. */
export const isScored = (game: RoomGame) => game !== 'ritual';

/** The remote switch of a game (lib/flags/catalog.ts). */
export const gameSwitch = (game: RoomGame) =>
  `${isPattern(game) ? 'rite' : 'puzzle'}.${game}`;

/** The levels of the games that lack some; the others are locked in them. */
const SOME_LEVELS: Partial<Record<RoomGame, readonly Level[]>> = {
  souls: [1, 2, 3, 4],
  seal: [1, 2, 3, 4],
};
/**
 * The levels a game can ever be played at. A pattern's own (`offeredLevels` in
 * lib/rite/bank.ts) follow the boards in store; this is the scale it is on.
 */
export const gameLevels = (game: RoomGame): readonly Level[] =>
  SOME_LEVELS[game] ?? LEVELS;
/** Games with every level share one choice of level (`useChosenLevel`). */
export const hasEveryLevel = (game: RoomGame) => !SOME_LEVELS[game];
/** The level every campaign's puzzles are played at, whatever their stage. */
export const CAMPAIGN_LEVEL = 1 satisfies Level;
