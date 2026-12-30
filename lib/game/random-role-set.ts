// "Randomize" in the Storyteller's Roles step: a random legal role set (roles
// and the curses to place) for a script, its version and the table's counts.
// It chooses which roles and curses are in the game and nothing else: the
// browser saves the result with the `setRoleSet` command, which validates it,
// and the Storyteller still places every role on a seat and every curse on a
// player. Pure, so it runs in the browser and in tests.
import {
  CURSES,
  cursesWith,
  takeCurses,
  TEAM_ORDER,
  fitsTable,
  role,
  scriptRoles,
  takenApart,
  type Team,
} from './types.ts';

export type RandomRoleSetInput = {
  /** The table's script (`horrors`, `horrorsPlus`, …). */
  script: string | undefined;
  /** Seated players. */
  players: number;
  /** Characters per team: the table's distribution, standard or custom. */
  counts: Record<Team, number>;
  /** The table's own number of curses. A Celestial in the set adds two. */
  cursed: number;
  /** A number in [0, 1); tests pass a seeded one. */
  random?: () => number;
};

export type RandomRoleSet = { roles: string[]; curses: string[] };

/**
 * A random role set with exactly `counts` characters per team from the
 * script's roles that fit the table, and the curses to place: the table's
 * number, two more with a Celestial, all different while there are enough
 * (`takeCurses`). Null when the counts don't add up to the players or a team
 * has too few roles.
 * The set always leaves the setup picks possible: a Fractured player only
 * while an out-of-play Villager remains for their second role, and the Detective only
 * while an uncursed Villager remains for its Sinful Villager.
 * Of two roles that are kept apart it holds one at most.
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
  const drawn: string[] = [];
  for (const team of TEAM_ORDER) {
    let ids = pool(team);
    // Every Villager cursed leaves no Sinful Villager for a Detective.
    if (team === 'townsfolk' && cursed >= villagers && ids.length > villagers)
      ids = ids.filter((id) => id !== 'detective');
    if (ids.length < counts[team]) return null;
    drawn.push(...shuffle(ids).slice(0, counts[team]));
  }
  const roles = takenApart(
    drawn,
    shuffle,
    (id) => shuffle(pool(role(id)!.team).filter((r) => !drawn.includes(r)))[0],
  );
  const spare = pool('townsfolk').filter((id) => !roles.includes(id)).length;
  const curses = takeCurses(
    shuffle(
      CURSES.map((k) => k.id).filter((id) => id !== 'fractured' || spare > 0),
    ),
    cursed,
    cursesWith(cursed, roles, villagers),
    spare > 1 ? [] : ['fractured'],
  );
  return { roles, curses };
}
