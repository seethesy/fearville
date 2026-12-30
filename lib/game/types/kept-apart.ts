import { ALL_ROLES } from './roles.ts';

/** Two roles that spoil a game together. Randomize never picks both, and to
 * play with both the Storyteller overrides the check that says why
 * (`RoleSet.together`). */
type Apart = { roles: readonly [string, string]; why: string };
const KEPT_APART: readonly Apart[] = [
  {
    roles: ['blackhole', 'celestial'],
    why: 'The Celestial brings 2 more curses and the Black Hole makes more Villagers Sinful, so Good would have too few players to trust.',
  },
];
const pairsIn = (roles: readonly string[]) =>
  KEPT_APART.filter((x) => x.roles.every((id) => roles.includes(id)));

/** What to tell the Storyteller about each such pair in a role set. */
export const keptApart = (roles: readonly string[]): string[] =>
  pairsIn(roles).map(({ roles: pair, why }) => {
    const [a, b] = pair.map((id) => ALL_ROLES.find((r) => r.id === id)!.name);
    return `The ${a} and the ${b} are kept apart. ${why} Take one of them out, or override the rules in the Roles step.`;
  });

/** The role set with one role of each such pair swapped for a spare one.
 * `order` says which of the two goes first, `spare` who takes its place. A pair
 * that has no spare role stays. */
export function takenApart(
  roles: readonly string[],
  order: (pair: readonly string[]) => readonly string[],
  spare: (id: string) => string | undefined,
): string[] {
  const out = [...roles];
  for (const { roles: pair } of pairsIn(roles))
    for (const id of order(pair)) {
      const other = spare(id);
      if (!other) continue;
      out[out.indexOf(id)] = other;
      break;
    }
  return out;
}
