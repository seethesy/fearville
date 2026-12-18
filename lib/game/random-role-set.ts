// "Randomize" in the Storyteller's Roles step: a random legal role set (roles
// and the curses to place) for a script, its version and the table's counts.
// It chooses which roles and curses are in the game and nothing else: the
// browser saves the result with the `setRoleSet` command, which validates it,
// and the Storyteller still places every role on a seat and every curse on a
// player. Pure, so it runs in the browser and in tests.
import {
  CURSES,
  TEAM_ORDER,
  fitsTable,
  scriptRoles,
  type Team,
} from './types.ts';

export type RandomRoleSetInput = {
  /** The table's script (`horrors`, `horrorsPlus`, …). */
  script: string | undefined;
  /** Seated players. */
  players: number;
  /** Characters per team: the table's distribution, standard or custom. */
  counts: Record<Team, number>;
  /** How many curses the Storyteller places (the Cursed count). */
  cursed: number;
  /** A number in [0, 1); tests pass a seeded one. */
  random?: () => number;
};

export type RandomRoleSet = { roles: string[]; curses: string[] };

/**
 * A random role set with exactly `counts` characters per team from the
 * script's roles that fit the table, and `cursed` different curses. Null
 * when the counts don't add up to the players or a team has too few roles.
 * The set always leaves the setup picks possible: Fractured only while an
 * out-of-play Villager remains for its second role, and the Detective only
 * while an uncursed Villager remains for its Sinful Villager.
 */
export function randomRoleSet({
  script,
  players,
  counts,
  cursed,
  random = Math.random,
}: RandomRoleSetInput): RandomRoleSet | null {
  if (TEAM_ORDER.reduce((n, t) => n + counts[t], 0) !== players) return null;
  const shuffle = <T>(items: readonly T[]) => {
    const a = items.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const pool = (team: Team) =>
    scriptRoles(script)
      .filter((r) => r.team === team && fitsTable(r, players))
      .map((r) => r.id);
  const villagers = counts.townsfolk;
  const curseCount = Math.min(cursed, villagers, CURSES.length);
  const roles: string[] = [];
  for (const team of TEAM_ORDER) {
    let ids = pool(team);
    // Every Villager cursed leaves no Sinful Villager for a Detective.
    if (
      team === 'townsfolk' &&
      curseCount >= villagers &&
      ids.length > villagers
    )
      ids = ids.filter((id) => id !== 'detective');
    if (ids.length < counts[team]) return null;
    roles.push(...shuffle(ids).slice(0, counts[team]));
  }
  const outOfPlay = pool('townsfolk').some((id) => !roles.includes(id));
  const curses = shuffle(
    CURSES.map((k) => k.id).filter((id) => id !== 'fractured' || outOfPlay),
  ).slice(0, curseCount);
  return { roles, curses };
}
