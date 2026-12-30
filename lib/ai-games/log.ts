// The record of one AI game: everything it was started with, everything that
// happened and what came of it. The Markdown and the JSON a game is kept as
// are two ways of writing this one record.
import { role as roleOf } from '../game/types.ts';
import type { StyleWeights } from '../game/storyteller/styles.ts';
import type { WinningSide } from '../game/winner.ts';
import type { LogSeat, Side } from './entries.ts';
import type { MatchEvent } from './events.ts';
import type { GameSettings, Speed } from './settings.ts';
import type { Failure, Match } from './state.ts';
import type { Enjoyment } from './enjoyment.ts';
import { statsOf, type SeatStats } from './stats.ts';

/** What a game was under, besides its settings. */
export type Played = {
  id: number;
  /** Its place among the games it was started with. */
  place: number;
  of: number;
  /** Every speed it ran at, in turn. */
  speeds: Speed[];
  /** How long it took, without the time it was paused. */
  realMs: number;
  /** The build that played it, and the AI Storyteller's scoring. */
  app: string;
  policy: string;
  /** The version of the bots that played it. */
  bots: number;
  stopped?: boolean;
};
export type GameState = 'won' | 'stuck' | 'stopped';
export type GameLog = {
  format: 1;
  game: {
    id: number;
    version: 'Standard' | 'Plus';
    players: number;
    place: number;
    of: number;
    seed: string;
    speeds: Speed[];
    realMs: number;
    tableMs: number;
    app: string;
    policy: string;
    /** Missing in a game of version 1, from before it was kept. */
    bots?: number;
    storyteller: { style: string; weights: StyleWeights | null };
    /** With the seed, all it takes to play the same game again. */
    settings: GameSettings;
  };
  seats: LogSeat[];
  /** The roles the Horror was told nobody has. */
  masks: string[];
  events: MatchEvent[];
  result: {
    state: GameState;
    winner: WinningSide | null;
    /** The Neutral seats that won too, or the Jester's alone. */
    neutral: string[];
    /** How many days were played. */
    day: number;
    /** When it ended, such as "night 3". */
    when: string;
    reason: string;
    enjoyment: Enjoyment | null;
    ruleChecks: { tried: number; failed: Failure[] };
    seats: SeatStats[];
  };
};

export const versionOf = (script: string) =>
  script === 'horrorsPlus' ? 'Plus' : 'Standard';
export function sideOf(role: string): Side {
  const team = roleOf(role)?.team;
  if (team === 'traveler') return 'neutral';
  return team === 'minion' || team === 'demon' ? 'evil' : 'good';
}
/** The seats as they were dealt. */
export const seatsOf = (m: Pick<Match, 'settings' | 'dealt'>): LogSeat[] =>
  m.settings.seats.map((s, i) => {
    const { seat, role, curse, charge } = m.dealt[i];
    return {
      id: seat,
      seat: i + 1,
      name: s.name,
      avatar: s.avatar,
      role,
      curse,
      side: sideOf(role),
      charge,
      ...s.cpu,
    };
  });

/** The record of a game that is over, or was stopped. */
export function logOf(
  m: Match,
  events: readonly MatchEvent[],
  played: Played,
): GameLog {
  const { settings, ending, checks } = m;
  const seats = seatsOf(m);
  const done = ending ?? { kind: 'stopped' as const };
  const stats = statsOf(seats, events, done);
  const { stopped: _, id, place, of, ...how } = played;
  // The game's own last phase comes after the night or day it ended in.
  const last = events.findLast((e) => e.phase !== 'ended');
  const days = events.filter((e) => e.phase !== 'night' && e.phase !== 'ended');
  return {
    format: 1,
    game: {
      id,
      version: versionOf(settings.script),
      players: seats.length,
      place,
      of,
      seed: settings.seed,
      tableMs: events.at(-1)?.at ?? 0,
      ...how,
      storyteller: {
        style: settings.storyteller.style,
        weights: settings.storyteller.weights ?? null,
      },
      settings,
    },
    seats,
    masks: m.game.bluffs,
    events: [...events],
    result: {
      state: done.kind,
      winner: done.kind === 'won' ? done.winner : null,
      neutral: done.kind === 'won' ? done.neutral : [],
      day: Math.max(0, ...days.map((e) => e.cycle)),
      when: last
        ? `${last.phase === 'night' ? 'night' : 'day'} ${last.cycle}`
        : '',
      reason:
        done.kind === 'won'
          ? ((events.findLast((e) => e.type === 'end') as { why?: string })
              ?.why ?? '')
          : done.kind === 'stuck'
            ? `${done.reason}, after ${done.last}`
            : 'an admin stopped it',
      enjoyment: stats.enjoyment,
      ruleChecks: { tried: checks.tried, failed: checks.failed },
      seats: stats.seats,
    },
  };
}
