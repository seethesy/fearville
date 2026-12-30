import { type Team, type RoleDef, HMS_ROLES, HOF_ROLES } from './roles.ts';
import { cursesWith } from './curse-count.ts';
import { type Game } from './state.ts';
// Tables seat 5 players or more. The cap depends on the script: each Standard
// version seats 10, each Plus version 20.
// MAX_PLAYERS is the largest cap of any script.
export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 20;
// Divine Celestials role breakdown: Villagers, of which Cursed,
// Haunts, Horrors. Cursed Villagers are counted inside the Villagers column.
// There are no Fools.
export const DC_COUNTS: Record<
  number,
  [villagers: number, cursed: number, haunts: number, horrors: number]
> = {
  5: [3, 0, 1, 1],
  6: [4, 0, 1, 1],
  7: [5, 1, 1, 1],
  8: [6, 1, 1, 1],
  9: [7, 1, 1, 1],
  10: [7, 2, 2, 1],
  11: [8, 2, 2, 1],
  12: [9, 2, 2, 1],
  13: [9, 2, 3, 1],
  14: [10, 2, 3, 1],
  15: [11, 3, 3, 1],
  16: [12, 3, 3, 1],
  17: [12, 3, 4, 1],
  18: [13, 3, 4, 1],
  // Plus only.
  19: [14, 3, 4, 1],
  20: [14, 4, 5, 1],
};
// Horrors of Fearville role breakdown: Villagers, of which Cursed,
// Travelers, Haunts, Horrors. Cursed Villagers are counted inside the
// Villagers column. There is no Fools team. Rows 19 and 20 are Plus only
//; their fourth Haunt is the Succubus.
export const HOF_COUNTS: Record<
  number,
  [
    villagers: number,
    cursed: number,
    travelers: number,
    haunts: number,
    horrors: number,
  ]
> = {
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
// Standard team sizes for a table, keyed by team. No script has Fools any
// more.
export function standardCounts(
  script: string | undefined,
  players: number,
): Record<Team, number> | null {
  const fits = players >= minPlayers(script) && players <= maxPlayers(script);
  if (isCelestialsScript(script)) {
    const c = fits ? DC_COUNTS[players] : undefined;
    return c
      ? { townsfolk: c[0], outsider: 0, traveler: 0, minion: c[2], demon: c[3] }
      : null;
  }
  const c = fits ? HOF_COUNTS[players] : undefined;
  return c
    ? {
        townsfolk: c[0],
        outsider: 0,
        traveler: c[2],
        minion: c[3],
        demon: c[4],
      }
    : null;
}
export function setupCounts(g: Game): Record<Team, number> | null {
  return g.roleDistribution ?? standardCounts(g.script, g.players.length);
}
/**
 * How many curses the table has of its own, which everybody may know. A custom
 * distribution may set its own number (Game.cursed).
 */
export function ownCurses(g: Game): number {
  const table = isCelestialsScript(g.script) ? DC_COUNTS : HOF_COUNTS;
  const standard =
    g.players.length <= maxPlayers(g.script) ? table[g.players.length]?.[1] : 0;
  const villagers = setupCounts(g)?.townsfolk ?? 0;
  return Math.min(g.cursed ?? standard ?? 0, villagers);
}
/**
 * How many Villagers the Storyteller must curse: the table's own number, and
 * two more with a Celestial in the role set or on a seat. It would tell that
 * a Celestial is in the game, so only the Storyteller sees it.
 */
export const cursedCount = (g: Game): number =>
  cursesWith(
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
 * The script's roles and any Plus-only role among `known`. A role may move to
 * Plus while a Standard table plays with it, and that table keeps it to its
 * end. Never pass a player another seat's role: a listed one is in play.
 */
export const rolesWith = (
  script: string | undefined,
  known: readonly (string | undefined)[],
) => {
  const standard = !isPlusScript(script);
  return scriptRoles(plusScript(script)).filter(
    (r) => !(standard && r.plus) || known.includes(r.id),
  );
};
/** The script's roles and every role this table was dealt. Not for players. */
export const dealtRoles = (g: Pick<Game, 'script' | 'phase' | 'players'>) =>
  g.phase === 'lobby'
    ? scriptRoles(g.script)
    : rolesWith(
        g.script,
        g.players.flatMap((p) => [p.role, p.fractured]),
      );
/** The teams this version of a script has roles for, in order. */
export const teamsIn = (script?: string) =>
  TEAM_ORDER.filter((t) => scriptRoles(script).some((r) => r.team === t));
// A role with a minimum player count is not dealt, used as
// a Horror mask or given as a Fractured second role below that count.
export const fitsTable = (r: RoleDef | undefined, players: number) =>
  !!r && !(r.minPlayers && players < r.minPlayers);
