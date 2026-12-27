// Settings for AI games in tests: every seat the same unless told otherwise.
import {
  defaultSeat,
  type GameSettings,
  type SeatSettings,
} from '../lib/ai-games/settings.ts';
import { playOut, startMatch, type Match } from '../lib/ai-games/match.ts';
import type { EventBody, MatchEvent } from '../lib/ai-games/events.ts';
import type { AiScript } from '../lib/ai-games/role-sets.ts';
import { styleOf } from '../lib/game/storyteller/styles.ts';
import type { CpuSettings } from '../lib/game/cpu/types.ts';

export type Asked = Partial<Omit<GameSettings, 'seats'>> & {
  /** For every seat. */
  cpu?: Partial<CpuSettings>;
  /** By seat number. */
  seats?: Record<number, Partial<SeatSettings>>;
};
export function aiSettings(
  script: AiScript,
  players: number,
  seed: string,
  { cpu, seats, ...over }: Asked = {},
): GameSettings {
  return {
    seed,
    script,
    roles: { from: 'random' },
    storyteller: styleOf('balanced'),
    ...over,
    seats: Array.from({ length: players }, (_, i) => {
      const seat = defaultSeat(i);
      return { ...seat, cpu: { ...seat.cpu, ...cpu }, ...seats?.[i + 1] };
    }),
  };
}
export function play(settings: GameSettings): {
  match: Match;
  events: MatchEvent[];
} {
  const match = startMatch(settings);
  return { match, events: playOut(match) };
}
/** The events of one kind. */
export const only = <T extends EventBody['type']>(
  events: readonly MatchEvent[],
  type: T,
) =>
  events.filter((e): e is Extract<MatchEvent, { type: T }> => e.type === type);
