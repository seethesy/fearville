import type { CaseScope, Triple } from '../types.ts';
import { EVERYTHING } from './solver.ts';
import { KILLING } from './vocabulary.ts';

const KINDS = ['character', 'location', 'activity'] as const;
const inPlay = ({ suspects, places, activities }: CaseScope) => ({
  character: suspects,
  location: places,
  activity: activities,
});
/** The five rows of a street nobody has touched: only the killing is there. */
export const openStreet = (scope?: CaseScope): Triple[] =>
  EVERYTHING.places.map((location) => ({
    location,
    character: -1,
    activity: scope?.scene === location ? KILLING : -1,
  }));
/** Whether the killing, and nothing else, is where the case says it was. */
const killingStands = (rows: Triple[], scope: CaseScope) =>
  rows.every(
    (row) => (row.activity === KILLING) === (row.location === scope.scene),
  );
/** A whole answer: everyone and everything in the case, each used once. */
export function validTriples(
  value: unknown,
  scope: CaseScope = EVERYTHING,
): value is Triple[] {
  const play = inPlay(scope);
  return (
    Array.isArray(value) &&
    value.length === scope.places.length &&
    KINDS.every(
      (k) =>
        new Set(value.map((t) => t?.[k])).size === value.length &&
        value.every((t) => play[k].includes(t?.[k])),
    ) &&
    killingStands(value, scope)
  );
}
/** An answer in the making: a row for each of the five places, some empty. */
export function validPlacements(
  value: unknown,
  scope: CaseScope = EVERYTHING,
): value is Triple[] {
  const play = inPlay(scope);
  return (
    Array.isArray(value) &&
    value.length === EVERYTHING.places.length &&
    value.every(
      (t, i) =>
        t?.location === i &&
        (['character', 'activity'] as const).every(
          (k) =>
            t[k] === -1 || (play[k].includes(t[k]) && scope.places.includes(i)),
        ),
    ) &&
    (['character', 'activity'] as const).every((k) => {
      const used = value.map((t) => t[k]).filter((x) => x >= 0);
      return new Set(used).size === used.length;
    }) &&
    killingStands(value, scope)
  );
}
/** Whether `a` is the answer `b`, whatever order its rows are in. */
export const sameSolution = (a: Triple[], b: Triple[]) =>
  a.length === b.length &&
  b.every((s) =>
    a.some(
      (t) =>
        t.character === s.character &&
        t.location === s.location &&
        t.activity === s.activity,
    ),
  );
