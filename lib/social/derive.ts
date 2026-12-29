import { UserError } from '../http/response.ts';
import { role, type Game, type Team } from '../game/types.ts';
import { winningSide, type WinningSide } from '../game/winner.ts';
import { BASE_XP } from './progression.ts';

export type Alignment = 'good' | 'evil';
// Travelers are neutral and win on their own condition.
export type SeatAlignment = Alignment | 'neutral';
export const alignmentOf = (team: Team | undefined): SeatAlignment =>
  team === 'minion' || team === 'demon'
    ? 'evil'
    : team === 'traveler'
      ? 'neutral'
      : 'good';

export type GameRecord = {
  id: string;
  code: string;
  hostName: string;
  /** The AI Storyteller ran this game: no account is its Storyteller. */
  automatic: boolean;
  /** What the game's Storyteller earns: nothing when no person ran it. */
  hostXp: number;
  script: string;
  ranked: boolean;
  winner: WinningSide;
  reason: string;
  players: number;
  days: number;
  nights: number;
  started: number;
  ended: number;
  seats: {
    player: string;
    name: string;
    role: string;
    roleType: string;
    team: SeatAlignment;
    won: boolean;
    alive: boolean;
  }[];
};

/** What a person earns for running a finished game as its Storyteller. */
export const HOST_XP = BASE_XP * 3;

// Deterministic record id: a reused session code never collides with an older
// game because the session's creation time is part of the key.
export const gameID = (code: string, started: number) => code + ':' + started;

// The winner label set by the engine starts with "Good", "Evil" or "Jester",
// and a note may follow it. A Jester wins alone, on no team.
export const winnerOf = (label: string): WinningSide | null =>
  winningSide(label);

// Pure derivation of a finished game's record from engine state. Returns null
// when the game did not actually reach a result worth recording: it must be in
// the ended phase, have a winning team, and have had at least one night
// (a session ended from the lobby is an abandoned table, not a game).
// Alignment is taken from each seat's final role, including neutral Travelers.
export function deriveResult(
  g: Game,
  started: number,
  ended: number,
): GameRecord | null {
  if (g.phase !== 'ended') return null;
  const winner = winnerOf(g.winner);
  if (!winner || g.night < 1) return null;
  const seats = g.players
    .filter((p) => p.role && role(p.role))
    .map((p) => {
      const team = alignmentOf(role(p.role)?.team);
      return {
        player: p.id,
        name: p.name,
        role: p.role,
        roleType: role(p.role)?.team ?? 'unknown',
        team,
        won:
          team === 'neutral'
            ? !!g.hms?.travelerWins?.includes(p.id)
            : team === winner,
        alive: p.alive,
      };
    });
  if (seats.length === 0) return null;
  return {
    id: gameID(g.code, started),
    code: g.code,
    hostName: g.hostName,
    automatic: !!g.automatic,
    hostXp: g.automatic ? 0 : HOST_XP,
    script: g.script ?? 'horrors',
    // A game the AI Storyteller ran is casual whatever else it carries.
    ranked: !g.automatic && !!g.progression?.ranked,
    winner,
    reason: g.winner,
    players: seats.length,
    days: g.day,
    nights: g.night,
    started,
    ended,
    seats,
  };
}

// Coerces untrusted JSON input to a trimmed string; objects become ''.
export const text = (value: unknown, max = 1000) =>
  (typeof value === 'string'
    ? value
    : typeof value === 'number'
      ? String(value)
      : ''
  )
    .trim()
    .slice(0, max);

export const RESERVED_HANDLES = new Set([
  'host',
  'all',
  'storyteller',
  'admin',
  'fearville',
  'system',
  'nobody',
]);

// Handles are lowercase, 3–20 characters of letters, digits, and underscores.
export function normalizeHandle(value: unknown): string {
  const handle = text(value, 40).replace(/^@/, '').toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(handle))
    throw new UserError(
      'Usernames are 3–20 characters: lowercase letters, numbers, and underscores.',
    );
  if (RESERVED_HANDLES.has(handle))
    throw new UserError('That username is reserved.');
  return handle;
}

export function validStars(value: unknown): number {
  const stars = Number(value);
  if (!Number.isInteger(stars) || stars < 1 || stars > 5)
    throw new UserError('Choose a rating from 1 to 5 stars.');
  return stars;
}

// Ratings stay open for two weeks after a game ends and can be revised then.
export const RATING_WINDOW = 14 * 24 * 60 * 60 * 1000;
export const NO_STORYTELLER_TO_RATE =
  'The AI Storyteller ran this game, so there is no Storyteller to rate.';
// Why a viewer cannot rate a game's Storyteller ('' when they can).
export function ratingBlock(input: {
  me: string;
  storyteller: string | null;
  played: boolean;
  ended: number;
  now: number;
  /** The AI Storyteller ran the game. */
  automatic?: boolean;
}) {
  return input.automatic
    ? NO_STORYTELLER_TO_RATE
    : !input.storyteller
      ? 'This Storyteller has not linked an account, so ratings cannot be credited.'
      : input.storyteller === input.me
        ? 'You were the Storyteller for this game.'
        : !input.played
          ? 'Only players seated at this table can rate the Storyteller. Save your seat to your account first.'
          : input.now - input.ended >= RATING_WINDOW
            ? 'The rating window for this game has closed.'
            : '';
}

/** How a finished game ended for one player, in a word and a tone. */
export function gameOutcome(game: {
  storyteller: boolean;
  won: number | null;
  team: string | null;
  /** The side that won, when it is known. */
  winner?: string;
}) {
  if (game.storyteller) return { word: 'Ran', tone: 'told' };
  if (game.won) return { word: 'Won', tone: 'won' };
  // A Jester wins against everybody, the other Travelers too.
  return game.team === 'neutral' && game.winner !== 'jester'
    ? { word: 'Neutral', tone: 'neutral' }
    : { word: 'Lost', tone: 'lost' };
}
