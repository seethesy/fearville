// The roles and curses an AI game is dealt from: a set the admin picked, a
// preset or a random draw. Any set that fits the script's own counts will
// do, on a list of the AI Storyteller's or not.
import { randomRoleSet } from '../game/random-role-set.ts';
import { setupsFor, type AutomaticSetup } from '../game/storyteller/setups.ts';
import {
  CURSES,
  fitsTable,
  TEAM_COUNTS,
  HOF_RETIRED_ROLES,
  role,
  scriptRoles,
  standardCounts,
  TEAM_NAMES,
  TEAM_ORDER,
  type Curse,
} from '../game/types.ts';

export type AiScript = 'horrors' | 'horrorsPlus';
/** The fewest and the most players of each version. */
export const PLAYERS: Record<AiScript, [least: number, most: number]> = {
  horrors: [5, 10],
  horrorsPlus: [8, 20],
};
export type RoleSet = { roles: string[]; curses: string[] };

/** The roles a table of this size may hold. */
export const rolesFor = (script: AiScript, players: number) =>
  scriptRoles(script).filter(
    (r) =>
      fitsTable(r, players) && !HOF_RETIRED_ROLES.some((x) => x.id === r.id),
  );
/** How many of each a table of this size needs, or null for no such table. */
export function countsFor(script: AiScript, players: number) {
  const [least, most] = PLAYERS[script];
  if (players < least || players > most) return null;
  const teams = standardCounts(script, players);
  return teams && { teams, curses: TEAM_COUNTS[players][1] };
}
export type Counted = {
  /** The team's id, or `curses`. */
  id: string;
  name: string;
  picked: number;
  needed: number;
};
/** What is picked against what is needed, team by team, then the curses. */
export function tally(
  script: AiScript,
  players: number,
  set: RoleSet,
): Counted[] {
  const counts = countsFor(script, players);
  if (!counts) return [];
  return [
    ...TEAM_ORDER.filter((t) => t !== 'outsider').map((t) => ({
      id: t,
      name: TEAM_NAMES[t],
      picked: set.roles.filter((id) => role(id)?.team === t).length,
      needed: counts.teams[t],
    })),
    {
      id: 'curses',
      name: 'Curses',
      picked: set.curses.length,
      needed: counts.curses,
    },
  ];
}

/**
 * Why a table of this size cannot be dealt from `set`, naming the team that
 * is wrong, or '' when it can.
 */
export function roleSetIssue(
  script: AiScript,
  players: number,
  set: RoleSet,
): string {
  if (!countsFor(script, players)) {
    const [least, most] = PLAYERS[script];
    return `Choose ${least} to ${most} players.`;
  }
  const allowed = rolesFor(script, players).map((r) => r.id);
  const stray = set.roles.find((id) => !allowed.includes(id));
  if (stray !== undefined)
    return `${role(stray)?.name ?? 'That role'} cannot be in this game.`;
  if (new Set(set.roles).size !== set.roles.length)
    return 'Pick each role once.';
  if (
    new Set(set.curses).size !== set.curses.length ||
    set.curses.some((id) => !CURSES.some((c) => c.id === id))
  )
    return 'Pick each curse once.';
  const wrong = tally(script, players, set).find((t) => t.picked !== t.needed);
  if (wrong)
    return `${wrong.name}: ${wrong.picked} picked, ${wrong.needed} needed.`;
  const villagers = allowed.filter((id) => role(id)?.team === 'townsfolk');
  if (
    set.curses.includes('fractured') &&
    villagers.every((id) => set.roles.includes(id))
  )
    return 'Villagers: Fractured needs one that nobody holds.';
  return '';
}

/** The setup an AI game asks its deal for. */
export const pickedSetup = (set: RoleSet): AutomaticSetup => ({
  id: 'picked',
  name: 'Picked roles',
  players: set.roles.length,
  roles: set.roles,
  curses: set.curses as Curse[],
});
/** A random legal set, with `keep` in it: the roles fixed to a seat. */
export function randomSet(
  script: AiScript,
  players: number,
  random: () => number,
  keep: readonly string[] = [],
): RoleSet | null {
  const counts = countsFor(script, players);
  if (!counts) return null;
  const drawn = randomRoleSet({
    script,
    players,
    counts: counts.teams,
    cursed: counts.curses,
    random,
  });
  if (!drawn) return null;
  // Each kept role takes the place of a drawn one of its own team.
  const roles = [...drawn.roles];
  for (const id of keep) {
    if (roles.includes(id)) continue;
    const at = roles.findIndex(
      (x) => role(x)?.team === role(id)?.team && !keep.includes(x),
    );
    if (at < 0) return null;
    roles[at] = id;
  }
  return { roles, curses: drawn.curses };
}
/** The listed setups of a size, to start from. */
export const presetsOf = (script: AiScript, players: number) =>
  setupsFor(players, script).map((s) => ({
    id: s.id,
    name: s.name,
    roles: [...s.roles],
    curses: [...s.curses] as string[],
  }));
