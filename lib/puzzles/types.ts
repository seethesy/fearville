import type { Level } from '../rite/levels.ts';
import type { PuzzleRequest } from '../rite/puzzle.ts';
import type { RoomGame, TableGame } from './games.ts';
import type { OpenPuzzle } from './run.ts';

/** The games with a campaign. */
export const CAMPAIGN_GAMES = [
  'board',
  'lab',
  'grid',
  'souls',
  'seal',
  'spell',
] as const satisfies RoomGame[];

/**
 * Which puzzle to open: a new or named one, a campaign level, a saved one. A
 * campaign's `stage` is its place in the campaign and says nothing of how
 * difficult it is.
 */
export type PuzzleSource =
  | {
      source: 'free';
      pattern: RoomGame;
      level: Level;
      practice?: boolean;
      replayOf?: string;
      seed?: string;
      revision?: number;
      edition?: PuzzleRequest['edition'];
    }
  | { source: 'campaign'; pattern: RoomGame; stage: number }
  | { source: 'challenge'; challenge: string }
  | { source: 'saved'; save: string }
  /**
   * Played beside a game at a table: the unfinished board of this game and
   * level, or a new one. It has no score, so it counts for no rank or result.
   */
  | { source: 'table'; pattern: TableGame; level: Level };

/**
 * What a player writes beside a puzzle: the clues they have crossed out, in
 * that order, and the marked squares of their notes (lib/rite/case-notes.ts).
 */
export type AttemptNotes = { marked?: string[]; squares?: string[] };

/** Where an attempt stands, as every answer about it says. */
export type PuzzleScore = {
  /** Server duration when it differs from the offline play clock. */ duration?: number;
  time: number;
  effort: number;
  /** Spellcaster: the points for extra words. */
  extras?: number;
  modifier: number;
  total: number;
  stars: number;
  next?: number;
};
export type Results = {
  pattern: RoomGame;
  level: number;
  /** How many the player has completed; the scores are 0 when none is. */
  played: number;
  best: number;
  average: number;
  fastest: number;
  meanTime: number;
  /** The sum of the scores behind `played`. */
  total?: number;
  /** How many the player has conceded, which count nowhere else. */
  conceded?: number;
};
export type AttemptState = {
  score?: PuzzleScore;
  replayed?: boolean;
  /** How many steps the server has taken in. */
  seq: number;
  moves: number;
  checks: number;
  /** Milliseconds played. */
  active: number;
  running: boolean;
  solved: boolean;
  /** Given up: the player has seen the answer, and the attempt is over. */
  conceded?: boolean;
};
/**
 * How a conceded puzzle is solved, as only the answer to conceding it says:
 * the steps since the last reset as the server has them, and those that go on
 * from there to the end (lib/puzzles/solution.ts).
 */
export type ConcededAnswer = { steps: string[]; solution: string[] };
/** An attempt as the player's browser opens it: never its answer. */
export type AttemptView = AttemptState & {
  id: string;
  source: PuzzleSource['source'];
  practice?: boolean;
  /** The campaign level, counted from 1, and how many there are. */
  stage?: number;
  stages?: number;
  challenge?: string;
  /** The saved puzzle it was opened from. */
  save?: string;
  pattern: RoomGame;
  level: Level;
  seed: string;
  revision: number;
  edition?: PuzzleRequest['edition'];
  puzzle: OpenPuzzle;
  /** The steps since the last reset. */
  steps: string[];
  notes: AttemptNotes;
  /** Kept among the player's saved puzzles. */
  saved: boolean;
};

export type SavedPuzzle = {
  id: string;
  pattern: RoomGame;
  level: Level;
  solved: boolean;
  /** False while its game is switched off. */
  available: boolean;
};
/** One game's campaign, as far as this player has come. */
export type CampaignProgress = {
  pattern: RoomGame;
  levels: number;
  solved: number[];
  best?: Record<number, PuzzleScore>;
  /** A level left unfinished, with the time played. */
  unfinished: { stage: number; active: number }[];
};
/** What the Puzzle Room shows of a player outside a puzzle. */
export type Challenge = {
  id: string;
  name: string;
  pattern: RoomGame;
  level: Level;
  target: number;
  result: number | null;
  /** The recipient gave the puzzle up. */
  conceded?: boolean;
  incoming: boolean;
  available: boolean;
};
export type PuzzleShelf = {
  challenges?: Challenge[];
  signedIn: boolean;
  results?: Results[];
  /** This browser played as a guest before its account signed in. */
  unclaimed: boolean;
  /** The free-play puzzle each game has left unfinished. */
  unfinished: {
    pattern: RoomGame;
    level: Level;
    practice?: boolean;
    seed: string;
    revision: number;
    edition?: PuzzleRequest['edition'];
    active: number;
  }[];
  saved: SavedPuzzle[];
  campaign: CampaignProgress[];
};

/** `code` of a refusal the playing screen answers in its own way. */
export const ATTEMPT_GONE = 'ATTEMPT_GONE';
export const ATTEMPT_ELSEWHERE = 'ATTEMPT_ELSEWHERE';
export const ATTEMPT_STEP = 'ATTEMPT_STEP';

export type RankRow = {
  name: string;
  avatar: string | null;
  backdrop?: string;
  value: number;
  place: number;
  mine: number;
};
/** One page of the Leaderboard. */
export type RankList = {
  rows: RankRow[];
  /** The player's own row, wherever it stands. */
  own?: RankRow;
  more: boolean;
  /** Global leaves the player out: their record is not Public. */
  hidden?: boolean;
};
