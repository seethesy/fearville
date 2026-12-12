import { type Team, HMS_ROLES, HOF_ROLES } from './roles.ts';
import { type Game } from './state.ts';
// Tables seat 5 players or more. The cap depends on the script (FEAR-35):
// Horrors of Fearville (Standard) 10, Horrors of Fearville Plus 20, Divine
// Celestials 18. MAX_PLAYERS is the largest cap of any script.
export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 20;
// Divine Celestials role breakdown (FEAR-88): Villagers, of which Cursed,
// Haunts, Horrors. Cursed Villagers are counted inside the Villagers column.
// There are no Fools and no Travelers.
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
};
// Horrors of Fearville role breakdown (FEAR-33): Villagers, of which Cursed,
// Travelers, Haunts, Horrors. Cursed Villagers are counted inside the
// Villagers column. There is no Fools team. Rows 19 and 20 are Plus only
// (FEAR-35); their fourth Haunt is the Succubus (FEAR-42).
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
// more (FEAR-33, FEAR-88); Divine Celestials has no Travelers either.
export function standardCounts(
  script: string | undefined,
  players: number,
): Record<Team, number> | null {
  const fits = players >= minPlayers(script) && players <= maxPlayers(script);
  if (script === 'holyMoonStars') {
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
// How many Villagers the Storyteller must curse (Horrors of Fearville,
// FEAR-33; Divine Celestials, FEAR-88). A custom distribution may set its own
// number (Game.cursed).
export function cursedCount(g: Game): number {
  const table = g.script === 'holyMoonStars' ? DC_COUNTS : HOF_COUNTS;
  const standard =
    g.players.length <= maxPlayers(g.script)
      ? table[g.players.length]?.[1]
      : 0;
  const villagers = setupCounts(g)?.townsfolk ?? 0;
  return Math.min(g.cursed ?? standard ?? 0, villagers);
}
// Listed in the order the lobby offers them. Horrors of Fearville is the
// Standard version; Plus is all of Standard plus the Plus-only roles.
export const SCRIPTS = {
  horrors: 'Horrors of Fearville',
  horrorsPlus: 'Horrors of Fearville Plus',
  holyMoonStars: 'Divine Celestials',
} as const;
export type RoleScript = keyof typeof SCRIPTS;
// Both Horrors versions run the same engine, tips and rules (an unset script
// is Horrors of Fearville, as on older saves).
export const isHorrorsScript = (script?: string) => script !== 'holyMoonStars';
export const isPlusScript = (script?: string) => script === 'horrorsPlus';
// The script that keys shared catalogs (role tips, Night Rite rewards).
export const catalogScript = (script?: string): 'horrors' | 'holyMoonStars' =>
  script === 'holyMoonStars' ? 'holyMoonStars' : 'horrors';
const CAPS: Record<RoleScript, [min: number, max: number]> = {
  horrors: [5, 10],
  horrorsPlus: [8, 20],
  holyMoonStars: [5, 18],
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
// the Succubus (FEAR-42), every standard Plus row can be dealt.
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
// table (such as a lobby saved before FEAR-35) to Plus.
export function sizeText(g: Pick<Game, 'script' | 'players'>) {
  const n = g.players.length;
  const name = SCRIPTS[(g.script ?? 'horrors') as RoleScript] ?? 'This script';
  if (
    !isPlusScript(g.script) &&
    isHorrorsScript(g.script) &&
    n > maxPlayers(g.script) &&
    n <= maxPlayers('horrorsPlus')
  )
    return `${name} seats up to ${maxPlayers(g.script)} players. Switch to ${SCRIPTS.horrorsPlus} to play with ${n}.`;
  return `Join ${playerRange(g.script)} players before starting ${name}.`;
}
// Joining, invites and Sandbox dummies stop at the script's cap.
export const tableFull = (g: Pick<Game, 'script' | 'players'>) =>
  g.players.length >= maxPlayers(g.script);
export const tableFullText = (g: Pick<Game, 'script'>) =>
  `This table is full: ${SCRIPTS[(g.script ?? 'horrors') as RoleScript] ?? 'this script'} seats up to ${maxPlayers(g.script)} players.`;
export const scriptRoles = (script?: string) =>
  script === 'holyMoonStars'
    ? HMS_ROLES
    : isPlusScript(script)
      ? HOF_ROLES
      : HOF_ROLES.filter((r) => !r.plus);
