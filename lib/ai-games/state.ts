// One AI game as it is kept between two moments: plain JSON, so a game can
// stop anywhere, be stored and go on elsewhere.
import type { Mind, PublicRecord } from '../game/cpu/types.ts';
import { execute, tick } from '../game/engine.ts';
import {
  directorTurn,
  type DirectorState,
} from '../game/storyteller/director.ts';
import type { Game } from '../game/types.ts';
import type { Spent } from './breaker.ts';
import type { CheckName, Ending } from './events.ts';
import type { GameSettings } from './settings.ts';

/** Where a match's clock begins. Any fixed moment would do. */
export const STARTS_AT = 1_000_000_000_000;
export const seatId = (n: number) => 's' + n;

/** Something a player will do. */
export type Act = {
  at: number;
  seat: string;
  kind: 'visit' | 'say' | 'nominate' | 'vote' | 'declare' | 'try';
  /** Names this turn of this seat: what its draws are made from. */
  key: string;
  /** The stretch of play it belongs to; it lapses with it. */
  stretch: string;
};
/** A rule that did not hold. The settings and `step` repeat it. */
export type Failure = { check: CheckName; found: string; step: number };
/** What a seat was dealt, before anything happened to it. */
export type Dealt = {
  seat: string;
  role: string;
  curse: string;
  /** Who an Executioner is to doom or a Guardian to protect, or ''. */
  charge: string;
};
export type Match = {
  settings: GameSettings;
  dealt: Dealt[];
  game: Game;
  /** The AI Storyteller's own state; gone once the game is over. */
  director?: DirectorState;
  revision: number;
  now: number;
  minds: Mind[];
  /** What the whole table has seen and heard. */
  open: PublicRecord;
  acts: Act[];
  /** The stretch of play the acts were drawn up for. */
  stretch: string;
  /** Night choices already on somebody's list. */
  asked: string[];
  /** What each Breaker can send again too late. */
  spent: Record<string, Spent>;
  /** How many moments have been played, and events there have been. */
  steps: number;
  events: number;
  checks: { tried: number; failed: Failure[] };
  ending?: Ending;
};

/**
 * A game that was stored before its players could talk in private goes on
 * with nobody in a conversation and nothing heard in one.
 */
export function upToDate(m: Match): Match {
  m.open.rooms ??= [];
  m.open.together ??= [];
  for (const mind of m.minds) mind.heard ??= [];
  return m;
}

/** The game's own rules. A test puts a broken one in to see it caught. */
export type Engine = {
  execute: typeof execute;
  tick: typeof tick;
  turn: typeof directorTurn;
};
export const ENGINE: Engine = { execute, tick, turn: directorTurn };

// A copy to try a step on. What was said and logged is only ever added to, so
// the copy shares those entries and not the lists.
export function copyOf(g: Game): Game {
  const { messages, log, ...rest } = g;
  return { ...structuredClone(rest), messages: [...messages], log: [...log] };
}
