import { type Team, HMS_ROLES, HOF_ROLES } from './roles.ts';
import { type Game } from './state.ts';
// Tables seat 5 players or more. The cap depends on the script (FEAR-35):
// Horrors of Fearville (Standard) 10, Horrors of Fearville Plus 20, Holy Moon
// and Stars 18. MAX_PLAYERS is the largest cap of any script.
export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 20;
export const COUNTS: Record<number, number[]> = {
  5: [3, 0, 1, 1],
  6: [3, 1, 1, 1],
  7: [5, 0, 1, 1],
  8: [5, 1, 1, 1],
  9: [5, 2, 1, 1],
  10: [7, 0, 2, 1],
  11: [7, 1, 2, 1],
  12: [7, 2, 2, 1],
  13: [9, 0, 3, 1],
  14: [9, 1, 3, 1],
  15: [9, 2, 3, 1],
  // The official sheet stops at 15 players; Fearville extends it to 18.
  16: [10, 2, 3, 1],
  17: [11, 2, 3, 1],
  18: [11, 2, 4, 1],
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
// Standard team sizes for a table, keyed by team. Holy Moon and Stars has no Travelers.
export function standardCounts(
  script: string | undefined,
  players: number,
): Record<Team, number> | null {
  if (script !== 'holyMoonStars') {
    const c =
      players >= minPlayers(script) && players <= maxPlayers(script)
        ? HOF_COUNTS[players]
        : undefined;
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
  const c = players <= maxPlayers(script) ? COUNTS[players] : undefined;
  return c
    ? {
        townsfolk: c[0],
        outsider: c[1],
        traveler: 0,
        minion: c[2],
        demon: c[3],
      }
    : null;
}
export function setupCounts(g: Game): Record<Team, number> | null {
  return g.roleDistribution ?? standardCounts(g.script, g.players.length);
}
// Horrors of Fearville: how many Villagers the Storyteller must curse. A
// custom distribution may set its own number (Game.cursed).
export function cursedCount(g: Game): number {
  if (g.script === 'holyMoonStars') return 0;
  const standard =
    g.players.length <= maxPlayers(g.script)
      ? HOF_COUNTS[g.players.length]?.[1]
      : 0;
  const villagers = setupCounts(g)?.townsfolk ?? 0;
  return Math.min(g.cursed ?? standard ?? 0, villagers);
}
// Listed in the order the lobby offers them. Horrors of Fearville is the
// Standard version; Plus is all of Standard plus the Plus-only roles.
export const SCRIPTS = {
  horrors: 'Horrors of Fearville',
  horrorsPlus: 'Horrors of Fearville Plus',
  holyMoonStars: 'Holy Moon and Stars',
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
