// Every role in the order that role lists show, with its main category.
// vite.config.ts works it out from the ratings when it builds (or starts the
// dev server) and passes it to lib/game/role-order.ts, so the pages players
// open hold the finished order and the category, never a rating.
import { HMS_ROLES, HOF_ROLES, type RoleDef } from '../types/roles.ts';
import { TEAM_ORDER } from '../types/setup.ts';
import {
  mainCategory,
  roleRating,
  subcategoriesOf,
  SUBCATEGORY_LABELS,
} from './strength.ts';

/** A role's id and its main category's word, '' for a Traveler. */
export type RankedRole = readonly [id: string, category: string];

/** Teams in table order; in each, the Standard roles before the Plus roles,
 * then by main category, then from the lowest to the highest strength, then by
 * name. */
export function rankedRoles(): RankedRole[] {
  const key = (r: RoleDef) => {
    const rating = roleRating(r.id);
    const main = mainCategory(r.id);
    return {
      id: r.id,
      name: r.name,
      team: TEAM_ORDER.indexOf(r.team),
      plus: Number(!!r.plus),
      category: rating && main ? subcategoriesOf(rating.team).indexOf(main) : 0,
      label: main ? SUBCATEGORY_LABELS[main] : '',
      strength: rating?.strength ?? 0,
    };
  };
  return [...HOF_ROLES, ...HMS_ROLES]
    .map(key)
    .sort(
      (a, b) =>
        a.team - b.team ||
        a.plus - b.plus ||
        a.category - b.category ||
        a.strength - b.strength ||
        a.name.localeCompare(b.name, 'en'),
    )
    .map(({ id, label }) => [id, label] as const);
}
