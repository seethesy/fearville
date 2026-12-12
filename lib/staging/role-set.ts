// FEAR-64: fixed Horrors of Fearville role sets for staging fixtures, tests
// and load scripts. Test data only: the Storyteller is never offered these.
// The product has no random role set; a table gets its roles from a preset or
// the Storyteller's own role set, placed by hand or by "Shuffle onto seats".
import { presetsFor } from '../game/hof/presets.ts';
import {
  TEAM_ORDER,
  isCelestialsScript,
  scriptRoles,
  standardCounts,
  type Team,
} from '../game/types.ts';

export type FixedRoleSet = { roles: string[]; curses: string[] };

/**
 * The first roles of each team in roster order, rotated by `offset` so tests
 * can walk the whole roster. Curses are left to the start form.
 */
export function rosterRoleSet(
  script: string | undefined,
  counts: Record<Team, number>,
  offset = 0,
): FixedRoleSet {
  const roles = TEAM_ORDER.flatMap((team) => {
    const ids = scriptRoles(script)
      .filter((r) => r.team === team && r.id !== 'atheist')
      .map((r) => r.id);
    const k = ids.length ? offset % ids.length : 0;
    return [...ids.slice(k), ...ids.slice(0, k)].slice(0, counts[team]);
  });
  return { roles, curses: [] };
}

/**
 * The Storyteller commands that give a Horrors table a fixed role set and
 * shuffle it onto the seats: choose the first preset (standard counts), or
 * save the roster-order role set, then press Shuffle onto seats. Divine
 * Celestials (both versions) keeps "Randomly assign roles".
 */
export function dealCommands(
  table: {
    script?: string;
    players: unknown[];
    roleDistribution?: Record<Team, number> | null;
    customRoleDistribution?: boolean;
  },
  offset = 0,
): { action: string; [key: string]: unknown }[] {
  if (isCelestialsScript(table.script)) return [{ action: 'randomAssign' }];
  const n = table.players.length;
  const preset =
    !table.customRoleDistribution && !offset
      ? presetsFor(table.script, n)[0]
      : undefined;
  if (preset)
    return [
      { action: 'choosePreset', preset: preset.id },
      { action: 'shuffleRoles' },
    ];
  const counts =
    table.roleDistribution ?? standardCounts(table.script, n) ?? null;
  if (!counts) throw Error(`No role set fits ${n} players.`);
  const set = rosterRoleSet(table.script, counts, offset);
  return [{ action: 'setRoleSet', ...set }, { action: 'shuffleRoles' }];
}
