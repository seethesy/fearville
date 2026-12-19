import { MOTION } from '../../lib/motion.ts';

// The game-end popup's entrance, in milliseconds from its opening: the
// popup fades in, the winner line rises, the players arrive one after
// another, then the buttons.

/** The popup's own fade. */
export const GAME_END_FADE = 420;
/** The winner line, then the MVP prompt under it. */
export const GAME_END_HEADER = 150;
export const GAME_END_PROMPT = 420;
/** The first player, and how long each takes to arrive. */
export const GAME_END_PLAYERS = 650;
export const GAME_END_PLAYER = 340;
/** The buttons follow the last player by this much, then rise for this long. */
export const GAME_END_BUTTONS_GAP = 240;
export const GAME_END_BUTTONS = 320;
/** The whole entrance never takes longer than this, however big the table. */
export const GAME_END_MAX = 3000;

/** The table size `MOTION.gameEnd` is timed for. */
const REFERENCE_PLAYERS = 12;
const TAIL = GAME_END_BUTTONS_GAP + GAME_END_BUTTONS;

export type GameEndTimeline = {
  header: number;
  prompt: number;
  /** Gap between one player and the next. */
  step: number;
  /** When each player starts to arrive, in the popup's order. */
  players: number[];
  /** When the buttons (and the rest of the popup) start to rise. */
  buttons: number;
  /** When the entrance is over. */
  end: number;
};

/**
 * The entrance for a table of `players`: about `MOTION.gameEnd` at twelve
 * players; a bigger table closes the gap between players so the entrance
 * stays within `GAME_END_MAX`.
 */
export function gameEndTimeline(players: number): GameEndTimeline {
  const n = Math.max(0, Math.floor(players));
  const base =
    (MOTION.gameEnd - GAME_END_PLAYERS - TAIL) / (REFERENCE_PLAYERS - 1);
  const room = GAME_END_MAX - GAME_END_PLAYERS - TAIL;
  const step = n > 1 ? Math.min(base, room / (n - 1)) : 0;
  const list = Array.from({ length: n }, (_, i) => GAME_END_PLAYERS + i * step);
  const last = list.at(-1) ?? GAME_END_PROMPT;
  const buttons = last + GAME_END_BUTTONS_GAP;
  return {
    header: GAME_END_HEADER,
    prompt: GAME_END_PROMPT,
    step,
    players: list,
    buttons,
    end: buttons + GAME_END_BUTTONS,
  };
}
