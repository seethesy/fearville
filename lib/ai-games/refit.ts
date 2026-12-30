// The same roles at a table of another version or size: as many of those an
// admin chose as fit it, and others drawn for the seats that leaves open.
import { drawsFor } from '../game/cpu/draw.ts';
import { CURSES, role, TEAM_ORDER } from '../game/types.ts';
import { curseName, listed, roleName } from './entries.ts';
import { capital } from './figures.ts';
import {
  countsFor,
  presetsOf,
  randomSet,
  rolesFor,
  roleSetIssue,
  type AiScript,
  type RoleSet,
} from './role-sets.ts';

/** The roles in play as an admin last chose them, and for which table. */
export type Chosen = {
  script: AiScript;
  players: number;
  from: 'preset' | 'picked';
  preset: string;
  picked: RoleSet;
};

/** The roles and curses that were chosen, or null for a preset that is gone. */
export function chosenSet(c: Chosen): RoleSet | null {
  if (c.from === 'picked') return c.picked;
  const preset = presetsOf(c.script, c.players).find((p) => p.id === c.preset);
  return preset ? { roles: preset.roles, curses: preset.curses } : null;
}
/** Whether that table can be dealt from them. */
export function isWhole(c: Chosen): boolean {
  const set = chosenSet(c);
  return !!set && !roleSetIssue(c.script, c.players, set);
}

/**
 * The roles of a table of this version and size, made of `set`: its first
 * ones of each team that can be there, up to what the team needs. What is
 * missing is drawn, always the same for the same roles and table.
 */
export function refit(
  set: RoleSet,
  script: AiScript,
  players: number,
): RoleSet {
  const counts = countsFor(script, players);
  if (!counts) return set;
  const allowed = new Set(rolesFor(script, players).map((r) => r.id));
  const fits = [...new Set(set.roles)].filter((id) => allowed.has(id));
  const roles = TEAM_ORDER.flatMap((team) =>
    fits.filter((id) => role(id)?.team === team).slice(0, counts.teams[team]),
  );
  const curses = [...new Set(set.curses)]
    .filter((id) => CURSES.some((c) => c.id === id))
    .slice(0, counts.curses);
  const draw = drawsFor(JSON.stringify([set, script, players]), 'refit');
  let n = 0;
  const drawn = randomSet(script, players, () => draw(String(n++)), roles);
  if (!drawn) return { roles, curses };
  return {
    roles: [...roles, ...drawn.roles.filter((id) => !roles.includes(id))],
    curses: [
      ...curses,
      ...drawn.curses.filter((id) => !curses.includes(id)),
    ].slice(0, counts.curses),
  };
}

const without = (a: readonly string[], b: readonly string[]) =>
  a.filter((x) => !b.includes(x));
/**
 * What became of the roles that were chosen, in words, or '' when they are
 * all there. `lost` are the roles that had to leave the seat they were on.
 */
export function refitWords(
  chosen: Chosen | undefined,
  now: RoleSet,
  lost: readonly string[],
): string {
  const was = chosen && chosenSet(chosen);
  const gone = [
    ...new Set([...(was ? without(was.roles, now.roles) : []), ...lost]),
    // One that is gone altogether has only its id for a name.
  ].map((id) => capital(roleName(id).replaceAll('_', ' ')));
  const added = was ? without(now.roles, was.roles).map(roleName) : [];
  if (was) {
    gone.push(...without(was.curses, now.curses).map(curseName));
    added.push(...without(now.curses, was.curses).map(curseName));
  }
  return [
    chosen?.from === 'preset' &&
      `The preset is for ${chosen.players} players, so its roles are chosen one by one now.`,
    gone.length && `Dropped: ${listed(gone)}.`,
    added.length && `Drawn to fill the table: ${listed(added)}.`,
  ]
    .filter(Boolean)
    .join(' ');
}
