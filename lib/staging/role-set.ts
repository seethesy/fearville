// Fixed role sets for staging fixtures, tests and load scripts. Test data only: the Storyteller is never offered these.
// Fixtures use fixed sets, not the Storyteller's Randomize, and place them in
// seat order, so a fixture deals the same table every time.
import { UserError } from '../http/response.ts';
import { presetsFor } from '../game/hof/presets.ts';
import {
  cursesWith,
  takeCurses,
  TEAM_ORDER,
  fitsTable,
  role,
  scriptRoles,
  standardCounts,
  takenApart,
  type Team,
} from '../game/types.ts';

export type FixedRoleSet = { roles: string[]; curses: string[] };

// Curses in the order a roster set takes them: the ones that change least
// first.
const ROSTER_CURSES = ['amnesiac', 'vengeful', 'sinful', 'drunk', 'fractured'];

/**
 * The first roles of each team in roster order that fit the table (its size
 * is the counts' total), rotated by `offset` so tests can walk the whole
 * roster, and the curses to place in the order of ROSTER_CURSES: `cursed` is
 * the table's own number, and a Celestial adds to it.
 */
export function rosterRoleSet(
  script: string | undefined,
  counts: Record<Team, number>,
  offset = 0,
  cursed = 0,
): FixedRoleSet {
  const n = TEAM_ORDER.reduce((total, team) => total + counts[team], 0);
  const pool = (team: Team) =>
    scriptRoles(script)
      .filter((r) => r.team === team && r.id !== 'atheist' && fitsTable(r, n))
      .map((r) => r.id);
  const first = TEAM_ORDER.flatMap((team) => {
    const ids = pool(team);
    const k = ids.length ? offset % ids.length : 0;
    return [...ids.slice(k), ...ids.slice(0, k)].slice(0, counts[team]);
  });
  const roles = takenApart(
    first,
    (pair) => pair,
    (id) => pool(role(id)!.team).find((r) => !first.includes(r)),
  );
  return {
    roles,
    curses: takeCurses(
      ROSTER_CURSES,
      cursed,
      cursesWith(cursed, roles, counts.townsfolk),
    ),
  };
}

/**
 * The Storyteller commands that give a table a fixed role set and place it
 * on the seats: choose the first preset (Horrors of Fearville at standard
 * counts), or save the roster-order role set, then place each role of the
 * set on a seat in seat order.
 */
export function dealCommands(
  table: {
    script?: string;
    players: readonly { id: string; seat: number }[];
    roleDistribution?: Record<Team, number> | null;
    customRoleDistribution?: boolean;
    /** The table's own number of curses (the view's `ownCurses`). */
    ownCurses?: number | null;
  },
  offset = 0,
): { action: string; [key: string]: unknown }[] {
  const n = table.players.length;
  const preset =
    !table.customRoleDistribution && !offset
      ? presetsFor(table.script, n)[0]
      : undefined;
  const counts =
    table.roleDistribution ?? standardCounts(table.script, n) ?? null;
  if (!preset && !counts) throw new UserError(`No role set fits ${n} players.`);
  const set =
    preset ??
    rosterRoleSet(table.script, counts!, offset, table.ownCurses ?? 0);
  return [
    preset
      ? { action: 'choosePreset', preset: preset.id }
      : { action: 'setRoleSet', ...set },
    ...placeCommands(table.players, set.roles),
  ];
}

/** One `assignRole` per role, on the players in seat order. */
export function placeCommands(
  players: readonly { id: string; seat: number }[],
  roles: readonly string[],
) {
  return players
    .slice()
    .sort((a, b) => (a.seat || Infinity) - (b.seat || Infinity))
    .slice(0, roles.length)
    .map((p, i) => ({ action: 'assignRole', player: p.id, role: roles[i] }));
}
