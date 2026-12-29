// The order every list of roles is shown in, and each role's main category.
// Both are worked out from the ratings when the app is built
// (lib/game/hof/role-ranks.ts), and the ratings themselves are for the
// Storyteller alone: a page a player opens takes them from here. Sort where a
// list is shown, never the script's own arrays, which the deals read.
import type { RankedRole } from './hof/role-ranks.ts';

declare const __FEARVILLE_ROLE_ORDER__: readonly RankedRole[] | undefined;

let ranks: Map<string, { rank: number; category: string }> | undefined;

// Unit tests set the list on the global object instead.
function rankOf(id: string) {
  ranks ??= new Map(
    (typeof __FEARVILLE_ROLE_ORDER__ === 'undefined'
      ? []
      : __FEARVILLE_ROLE_ORDER__
    ).map(([role, category], rank) => [role, { rank, category }]),
  );
  return ranks.get(id);
}

/** A copy of a list of roles in the order lists show, those the scripts no
 * longer have last. */
export const inRoleOrder = <T>(
  roles: readonly T[],
  idOf: (role: T) => string,
) =>
  [...roles].sort(
    (a, b) =>
      (rankOf(idOf(a))?.rank ?? Infinity) -
        (rankOf(idOf(b))?.rank ?? Infinity) || 0,
  );

/** "Knowledge", "Killing"…, or '' for a Traveler and a retired role. */
export const roleCategory = (id: string) => rankOf(id)?.category ?? '';
