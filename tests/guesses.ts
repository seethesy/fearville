// What a player could send with an open night choice, for tests that play
// random games.
import { HMS_ROLES } from '../lib/game/types.ts';

type Choice = {
  guesses: 'free' | 'members' | 'roles' | null;
  guessRoles?: { count: number; roles: string[] };
  options: { id: string; eligible?: boolean }[];
};

/** Where a Vayu sends tonight's visitors: each to the first player on offer. */
export const someSends = (
  choice: { visitors?: { id: string; to: string[] }[] } | null,
) =>
  choice?.visitors?.flatMap((v) =>
    v.to.slice(0, 1).map((to) => ({ visitor: v.id, to })),
  );

/** As many roles as they are to name, or one guess about a player. Null
 * where they can only pass. */
export function someGuesses(choice: Choice, pick: () => number) {
  const one = <T>(list: T[]) => list[Math.floor(pick() * list.length)];
  if (choice.guessRoles) {
    const { count, roles } = choice.guessRoles;
    const named = new Set<string>();
    while (named.size < count) named.add(one(roles));
    return [...named].map((role) => ({ player: '', role }));
  }
  const player = one(choice.options.filter((o) => o.eligible !== false))?.id;
  return choice.guesses === 'free' && player
    ? [{ player, role: one([...HMS_ROLES]).id }]
    : null;
}
