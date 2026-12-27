// What the pages of AI games show of a run and its log.
import { phaseName, type Phase } from '../game/types.ts';
import type { Entry, EntryKind } from './entries.ts';
import type { RunView } from './keeper.ts';
import type { GameRow } from './library.ts';

/** The night or day of a game and its part: "Night 2", "Day 1 · Nominations". */
export function phaseText(phase: Phase, cycle: number): string {
  if (phase === 'ended') return 'Over';
  return phase === 'night'
    ? `Night ${cycle}`
    : `Day ${cycle} · ${phaseName[phase]}`;
}

type Shown = RunView['game'];
/**
 * The game to show once `next` has come: with the events shown so far when it
 * is the same game, and the last one while the next has not begun.
 */
export function joined(seen: Shown, next: Shown): Shown {
  if (!next) return seen;
  if (seen?.id !== next.id) return next;
  const { events } = seen;
  return {
    ...next,
    // The same list when nothing happened, so the page need not read it again.
    events: next.events.length ? [...events, ...next.events] : events,
  };
}

/** What the log can be narrowed to, as the filter names it. */
export const FILTERS = [
  { id: 'all', name: 'All' },
  { id: 'teller', name: 'Storyteller' },
  { id: 'ability', name: 'Abilities' },
  { id: 'talk', name: 'Talk' },
  { id: 'vote', name: 'Votes' },
  { id: 'check', name: 'Rule checks' },
] as const satisfies readonly { id: EntryKind | 'all'; name: string }[];
export type Filter = (typeof FILTERS)[number]['id'];
/** The entries of one kind, under the nights and days that have any. */
export function filtered(entries: readonly Entry[], show: Filter): Entry[] {
  if (show === 'all') return [...entries];
  const kept = entries.filter((e) => e.heading || e.kind === show);
  return kept.filter(
    (e, i) => !e.heading || (kept[i + 1] && !kept[i + 1].heading),
  );
}

/** The list of finished games as far as it was opened, for one filter. */
export type Listed = { query: string; games: GameRow[]; more: boolean };
/** The newest games as they are now, with the older ones that were opened. */
export function relisted(old: Listed | null, next: Listed): Listed {
  const last = next.games.at(-1)?.id;
  if (!old || old.query !== next.query || !next.more || !last) return next;
  const older = old.games.filter((g) => g.id < last);
  return older.length
    ? { ...next, games: [...next.games, ...older], more: old.more }
    : next;
}
