import {
  type Curse,
  type Team,
  type RoleDef,
  HMS_LEFT_ROLES,
  HMS_ROLES,
  HOF_ROLES,
} from './roles.ts';
import { cursesWith } from './curse-count.ts';
import { type Game } from './state.ts';
// Tables seat 5 players or more. The cap depends on the script: each Standard
// version seats 10, each Plus version 20.
// MAX_PLAYERS is the largest cap of any script.
export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 20;
// Both scripts' role breakdown: Villagers, of which Cursed, Travelers, Haunts,
// Horrors. Cursed Villagers are counted inside the Villagers column. There is no
// Fools team. Rows 19 and 20 are Plus only.
type Row = [
  villagers: number,
  cursed: number,
  travelers: number,
  haunts: number,
  horrors: number,
];
export const TEAM_COUNTS: Record<number, Row> = {
  5: [3, 0, 0, 1, 1],
  6: [4, 0, 0, 1, 1],
  7: [5, 1, 0, 1, 1],
  8: [5, 1, 1, 1, 1],
  9: [6, 1, 1, 1, 1],
  10: [7, 2, 1, 1, 1],
  11: [7, 1, 1, 2, 1],
  12: [8, 2, 1, 2, 1],
  13: [8, 2, 2, 2, 1],
  14: [9, 2, 2, 2, 1],
  15: [9, 1, 2, 3, 1],
  16: [10, 2, 2, 3, 1],
  17: [10, 2, 3, 3, 1],
  18: [11, 3, 3, 3, 1],
  19: [11, 2, 3, 4, 1],
  20: [12, 4, 3, 4, 1],
};
// What Divine Celestials dealt with the roles that left it: a table dealt so
// keeps these numbers to the end of its game.
const FORMER_COUNTS: Record<number, Row> = {
  5: [3, 0, 0, 1, 1],
  6: [4, 0, 0, 1, 1],
  7: [5, 1, 0, 1, 1],
  8: [6, 1, 0, 1, 1],
  9: [7, 1, 0, 1, 1],
  10: [7, 2, 0, 2, 1],
  11: [8, 2, 0, 2, 1],
  12: [9, 2, 0, 2, 1],
  13: [9, 2, 0, 3, 1],
  14: [10, 2, 0, 3, 1],
  15: [11, 3, 0, 3, 1],
  16: [12, 3, 0, 3, 1],
  17: [12, 3, 0, 4, 1],
  18: [13, 3, 0, 4, 1],
  19: [14, 3, 0, 4, 1],
  20: [14, 4, 0, 5, 1],
};
export const TEAM_ORDER: Team[] = [
  'townsfolk',
  'outsider',
  'traveler',
  'minion',
  'demon',
];
export const TEAM_NAMES: Record<Team, string> = {
  townsfolk: 'Villagers',
  outsider: 'Fools',
  traveler: 'Travelers',
  minion: 'Haunts',
  demon: 'Horrors',
};
const teamSizes = ([v, , t, m, d]: Row): Record<Team, number> => ({
  townsfolk: v,
  outsider: 0,
  traveler: t,
  minion: m,
  demon: d,
});
// Standard team sizes for a table, keyed by team. No script has Fools any
// more.
export function standardCounts(
  script: string | undefined,
  players: number,
): Record<Team, number> | null {
  const fits = players >= minPlayers(script) && players <= maxPlayers(script);
  return fits ? teamSizes(TEAM_COUNTS[players]) : null;
}
/** Whether this game was dealt while the roles that left Divine Celestials were
 * still in it. Such a game doesn't say how many players it started with. */
export const dealtBefore = (g: Pick<Game, 'script' | 'phase' | 'hms'>) =>
  isCelestialsScript(g.script) &&
  g.phase !== 'lobby' &&
  g.hms?.startPlayers === undefined;
const rowOf = (g: Game): Row | undefined =>
  g.players.length > maxPlayers(g.script)
    ? undefined
    : (dealtBefore(g) ? FORMER_COUNTS : TEAM_COUNTS)[g.players.length];
export function setupCounts(g: Game): Record<Team, number> | null {
  if (g.roleDistribution) return g.roleDistribution;
  const row = rowOf(g);
  return row && g.players.length >= minPlayers(g.script)
    ? teamSizes(row)
    : null;
}
/**
 * How many curses the table has of its own, which everybody may know. A custom
 * distribution may set its own number (Game.cursed).
 */
export function ownCurses(g: Game): number {
  const villagers = setupCounts(g)?.townsfolk ?? 0;
  return Math.min(g.cursed ?? rowOf(g)?.[1] ?? 0, villagers);
}
/**
 * How many Villagers the Storyteller must curse: the table's own number, and
 * two more with a Celestial in the role set or on a seat, except at a table
 * dealt while a Celestial added none. It would tell that a Celestial is in the
 * game, so only the Storyteller sees it.
 */
export const cursedCount = (g: Game): number =>
  dealtBefore(g)
    ? ownCurses(g)
    : cursesWith(
        ownCurses(g),
        [...(g.roleSet?.roles ?? []), ...g.players.map((p) => p.role)],
        setupCounts(g)?.townsfolk ?? 0,
      );
/**
 * The Storyteller's setup steps, in order: the role set, roles on seats, the
 * setup picks (curses, masks, targets) and the Night Rite.
 */
export const SETUP_STEPS = ['roles', 'seats', 'setup', 'rite'] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];
/** One unmet setup requirement and the step where it is fixed. */
export type SetupCheck = { step: SetupStep; text: string };
/** A curse that suits a role badly, and why. Without a `role` it is any
 * Villager. It only warns the Storyteller and blocks nothing. */
export type CurseWarning = { curse: Curse; role?: string; text: string };
// Listed in the order the lobby offers them. Each script has a Standard
// version and a Plus version: all of Standard plus the Plus-only roles.
export const SCRIPTS = {
  horrors: 'Horrors of Fearville',
  horrorsPlus: 'Horrors of Fearville Plus',
  holyMoonStars: 'Divine Celestials',
  celestialsPlus: 'Divine Celestials Plus',
} as const;
export type RoleScript = keyof typeof SCRIPTS;
// Both Divine Celestials versions run the same engine, tips and
// rules, as both Horrors versions do (an unset script is Horrors of
// Fearville, as on older saves).
export const isCelestialsScript = (script?: string) =>
  script === 'holyMoonStars' || script === 'celestialsPlus';
export const isHorrorsScript = (script?: string) => !isCelestialsScript(script);
export const isPlusScript = (script?: string) =>
  script === 'horrorsPlus' || script === 'celestialsPlus';
// The Plus version of a table's script.
export const plusScript = (script?: string): RoleScript =>
  isCelestialsScript(script) ? 'celestialsPlus' : 'horrorsPlus';
// The script that keys shared catalogs (role tips, Night Rite rewards).
export const catalogScript = (script?: string): 'horrors' | 'holyMoonStars' =>
  isCelestialsScript(script) ? 'holyMoonStars' : 'horrors';
const CAPS: Record<RoleScript, [min: number, max: number]> = {
  horrors: [5, 10],
  horrorsPlus: [8, 20],
  holyMoonStars: [5, 10],
  celestialsPlus: [8, 20],
};
const caps = (script?: string) =>
  CAPS[(script ?? 'horrors') as RoleScript] ?? CAPS.horrors;
// Most players a table of this script seats, and fewest it can deal.
export const maxPlayers = (script?: string) => caps(script)[1];
export const minPlayers = (script?: string) => caps(script)[0];
export const playerRange = (script?: string) =>
  `${minPlayers(script)}–${maxPlayers(script)}`;
// The first team the script lacks enough characters for, as a message (for
// example a custom distribution with more Haunts than the script has). Since
// the Succubus, every standard Plus row can be dealt.
export function dealShortage(g: Game): string | undefined {
  const counts = setupCounts(g);
  if (!counts) return;
  for (const team of TEAM_ORDER) {
    const available = scriptRoles(g.script).filter(
      (r) => r.team === team,
    ).length;
    if (counts[team] > available)
      return `${SCRIPTS[(g.script ?? 'horrors') as RoleScript] ?? 'This script'} has only ${available} ${TEAM_NAMES[team]}, and a ${g.players.length}-player table needs ${counts[team]}. Remove players or set a custom distribution.`;
  }
}
// Why a table can't be dealt at its size, pointing an oversized Standard
// table (such as an old saved lobby) to Plus.
export function sizeText(g: Pick<Game, 'script' | 'players'>) {
  const n = g.players.length;
  const name = SCRIPTS[(g.script ?? 'horrors') as RoleScript] ?? 'This script';
  const plus = plusScript(g.script);
  if (
    !isPlusScript(g.script) &&
    n > maxPlayers(g.script) &&
    n <= maxPlayers(plus)
  )
    return `${name} seats up to ${maxPlayers(g.script)} players. Switch to ${SCRIPTS[plus]} to play with ${n}.`;
  return `Join ${playerRange(g.script)} players before starting ${name}.`;
}
/** The fewest and most players a table the server runs plays with. */
export const AUTOMATIC_MIN_SEATS = 5;
export const AUTOMATIC_MAX_SEATS = 10;
/** The highest seat number a table has: the script's cap, or the most seats a table the server runs has. */
export const seatLimit = (g: Pick<Game, 'script' | 'automatic'>) =>
  g.automatic && !g.automatic.plus ? AUTOMATIC_MAX_SEATS : maxPlayers(g.script);
// Joining, invites and Sandbox dummies stop at the table's cap.
export const tableFull = (g: Pick<Game, 'script' | 'players' | 'automatic'>) =>
  g.players.length >= seatLimit(g);
export const tableFullText = (g: Pick<Game, 'script' | 'automatic'>) =>
  g.automatic
    ? `This table is full: the AI Storyteller seats up to ${seatLimit(g)} players.`
    : `This table is full: ${SCRIPTS[(g.script ?? 'horrors') as RoleScript] ?? 'this script'} seats up to ${maxPlayers(g.script)} players.`;
export const scriptRoles = (script?: string) => {
  const all = isCelestialsScript(script) ? HMS_ROLES : HOF_ROLES;
  return isPlusScript(script) ? all : all.filter((r) => !r.plus);
};
/**
 * The script's roles and, of those it doesn't deal, the ones among `known`: a
 * role may move to Plus or leave the script while a table plays with it, and
 * that table keeps it to its end. Never pass a player another seat's role: a
 * listed one is in play.
 */
export const rolesWith = (
  script: string | undefined,
  known: readonly (string | undefined)[],
) => {
  const dealt = scriptRoles(script);
  return [
    ...scriptRoles(plusScript(script)),
    ...(isCelestialsScript(script) ? HMS_LEFT_ROLES : []),
  ].filter((r) => dealt.includes(r) || known.includes(r.id));
};
/**
 * The roles beyond the script's own that somebody at this table may have,
 * because it was dealt while they were in it. The same for every seat, so a
 * list with them tells nobody who has what.
 */
export const formerRoles = (
  g: Pick<Game, 'script' | 'phase' | 'hms'>,
): string[] =>
  !dealtBefore(g)
    ? []
    : isPlusScript(g.script)
      ? HMS_LEFT_ROLES.map((r) => r.id)
      : ['quasar', ...HMS_LEFT_ROLES.filter((r) => !r.plus).map((r) => r.id)];
/** Every role that somebody at this table may have. */
export const tableRoles = (g: Pick<Game, 'script' | 'phase' | 'hms'>) =>
  rolesWith(g.script, formerRoles(g));
/** The script's roles and every role this table was dealt. Not for players. */
export const dealtRoles = (
  g: Pick<Game, 'script' | 'phase' | 'players' | 'hms'>,
) =>
  g.phase === 'lobby'
    ? scriptRoles(g.script)
    : rolesWith(g.script, [
        ...formerRoles(g),
        ...g.players.flatMap((p) => [p.role, p.fractured]),
      ]);
/** The teams this version of a script has roles for, in order. */
export const teamsIn = (script?: string) =>
  TEAM_ORDER.filter((t) => scriptRoles(script).some((r) => r.team === t));
// A role with a minimum player count is not dealt, used as
// a Horror mask or given as a Fractured second role below that count.
export const fitsTable = (r: RoleDef | undefined, players: number) =>
  !!r && !(r.minPlayers && players < r.minPlayers);
