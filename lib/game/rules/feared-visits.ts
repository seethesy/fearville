// Visits that fear the visitor before their own ability resolves: anybody who
// reaches the player Phobos sits on tonight.
import type { Game, Player } from '../types.ts';
import { hms, isGood, ST, TARGETING } from './shared.ts';

/** A player whose visitors are feared tonight, and what fears them, as it
 * follows "feared by". */
export type FearedVisit = { target: string; by: string };

/** The visits of tonight that would fear `p` when they use this ability. What
 * counts is where a visit lands, hidden or not. */
export function fearedVisits(g: Game, p: Player, r: string): FearedVisit[] {
  // A Dreameater visits everyone they guess.
  if (p.id === ST || !(TARGETING.includes(r) || r === 'dreameater')) return [];
  const s = hms(g);
  // The player Phobos sits on is not feared, even if they visit themselves.
  const out = (s.phobos ?? [])
    .filter(
      (x) => x.night === g.night && x.player !== p.id && x.target !== p.id,
    )
    .map((x) => ({ target: x.target, by: 'Phobos' }));
  // Saved tables: a Black Hole that sat on a player that night feared their
  // Good visitors only.
  const hole = s.blackhole;
  if (hole?.night === g.night && isGood(p))
    out.push({ target: hole.target, by: 'the Black Hole' });
  return out;
}
