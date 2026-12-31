// The typical totals behind a Horrors of Fearville table's balance: the
// average totals of random legal role sets with the standard counts, for each
// version and player count. scripts/generate-typical-totals.mjs writes them to
// lib/game/hof/typical-totals.ts; tests/strength.test.ts checks that file.
import { createHash } from 'node:crypto';
import {
  CURSE_RATINGS,
  EVIL_WEIGHTS,
  GOOD_WEIGHTS,
  KIND_FLOOR,
  KIND_STEP,
  horrorsTotals,
  roleRating,
  subcategoryRatings,
  type TeamTotals,
} from '../lib/game/hof/strength.ts';
import { randomRoleSet } from '../lib/game/random-role-set.ts';
import {
  TEAM_COUNTS,
  MIN_PLAYERS,
  fitsTable,
  maxPlayers,
  scriptRoles,
} from '../lib/game/types.ts';
import { seeded } from './setup-picks.ts';

export const TYPICAL_COMMAND =
  'node --experimental-strip-types scripts/generate-typical-totals.mjs';
export const TYPICAL_VERSIONS = ['horrors', 'horrorsPlus'] as const;
export type TypicalVersion = (typeof TYPICAL_VERSIONS)[number];
/** Player counts with a typical total: from the smallest table to the cap. */
export const typicalPlayers = (script: TypicalVersion) =>
  Array.from(
    { length: maxPlayers(script) - MIN_PLAYERS + 1 },
    (_, i) => MIN_PLAYERS + i,
  );

/** The average totals of `sets` random role sets. */
export function sampleTotals(
  script: TypicalVersion,
  players: number,
  sets: number,
  seed: number,
): TeamTotals {
  const [townsfolk, cursed, traveler, minion, demon] = TEAM_COUNTS[players];
  const random = seeded(seed);
  const sum = { good: 0, evil: 0 };
  for (let i = 0; i < sets; i++) {
    const set = randomRoleSet({
      script,
      players,
      counts: { townsfolk, outsider: 0, traveler, minion, demon },
      cursed,
      random,
    });
    if (!set) throw Error(`No role set for ${script} with ${players} players.`);
    const totals = horrorsTotals(set.roles, set.curses);
    sum.good += totals.good;
    sum.evil += totals.evil;
  }
  return { good: sum.good / sets, evil: sum.evil / sets };
}

const byId = (a: unknown[], b: unknown[]) =>
  String(a[0]).localeCompare(String(b[0]));
/**
 * A key of everything the typical totals follow from: the ratings and the
 * version of every Villager, Haunt and Horror, the curses, the weights and the
 * counts. Travelers have no part in them.
 */
export function typicalInputs(): string {
  const tables = TYPICAL_VERSIONS.map((script) => [
    script,
    typicalPlayers(script).map((players) => [
      players,
      TEAM_COUNTS[players],
      scriptRoles(script)
        .filter((r) => r.team !== 'traveler' && fitsTable(r, players))
        .map((r) => r.id)
        .sort(),
    ]),
  ]);
  const ratings = scriptRoles('horrorsPlus')
    .filter((r) => r.team !== 'traveler')
    .map((r) => [
      r.id,
      roleRating(r.id)?.strength,
      subcategoryRatings(r.id).map((s) => s.rating),
    ])
    .sort(byId);
  const curses = Object.entries(CURSE_RATINGS)
    .map(([id, c]) => [id, c.strength])
    .sort(byId);
  return createHash('sha256')
    .update(
      JSON.stringify([
        tables,
        ratings,
        curses,
        GOOD_WEIGHTS,
        EVIL_WEIGHTS,
        KIND_STEP,
        KIND_FLOOR,
      ]),
    )
    .digest('hex')
    .slice(0, 16);
}
