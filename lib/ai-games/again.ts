// Games to play once more: with the settings of a game or of the whole set it
// was started with, on new deals or on the very same ones.
import type { CpuSettings } from '../game/cpu/types.ts';
import { plural } from './figures.ts';
import type { RunSettings } from './settings.ts';

/** Whose deals are played again: those of a set, or of one game of it. */
export type Deals = { run: string; game?: number };
/** What is kept of a set, and of the one game of it that was asked for. */
export type Kept = {
  run: string;
  games: number;
  /** As it was saved, by this build or by an older one. */
  settings: unknown;
  game: {
    id: number;
    players: Pick<CpuSettings, 'archetype' | 'skill'>[];
  } | null;
};
export type Again = {
  kept: Kept;
  of: 'game' | 'set';
  same: boolean;
  /** The settings as they were opened, to tell what has changed since. */
  was: RunSettings;
};

export const dealsOf = ({ kept, of }: Pick<Again, 'kept' | 'of'>): Deals =>
  of === 'game' && kept.game
    ? { run: kept.run, game: kept.game.id }
    : { run: kept.run };

/** The settings to open: the set's, or with the players that game had. */
export function settingsToOpen(kept: Kept, of: Again['of']): unknown {
  if (of === 'set' || !kept.game) return kept.settings;
  const { players } = kept.game;
  const set = kept.settings as RunSettings;
  return {
    ...set,
    seats: set.seats.map((s, i) => ({
      ...s,
      cpu: { ...s.cpu, ...players[i] },
    })),
    mix: undefined,
    games: 1,
  };
}

/** Whether two sets of settings seat the same players in the same roles. */
export function sameTable(a: RunSettings, b: RunSettings): boolean {
  const table = ({ script, seats, roles, mix }: RunSettings) =>
    JSON.stringify([
      script,
      seats.map((s) => [
        s.role,
        Object.entries(s.cpu).toSorted(([x], [y]) => x.localeCompare(y)),
      ]),
      roles,
      mix ?? null,
    ]);
  return table(a) === table(b);
}
/** What to know about the deals before the games are started. */
export function dealWords(again: Again, now: RunSettings): string {
  if (!again.same)
    return 'Every game is dealt anew. The settings are the same.';
  const old = again.of === 'set' ? again.kept.games : 1;
  return [
    sameTable(again.was, now)
      ? 'The old deals in the same order: the fair way to compare the bots before and after a change.'
      : 'The players, the roles or the mix are not as they were, so these games no longer match the old ones one to one.',
    now.games > old &&
      `${old === 1 ? 'The first game has the old deal' : `The first ${plural(old, 'game')} have the old deals`}, the rest new ones.`,
  ]
    .filter(Boolean)
    .join(' ');
}
