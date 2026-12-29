import { isGroup, type Cell } from '../boards/mask.ts';
import { fits, shapesLeft, type Seal } from './rules.ts';
import { wardsOf, type Ward } from './solver.ts';

/**
 * What a group of stones is on its way to:
 *   invalid   no ward has all of these stones, however it goes on
 *   growing   no ward yet, and it can become one, perhaps once another is lifted
 *   ready     a ward that can also go on to a larger one: the player says when
 *   formed    a ward that nothing can be added to, so it is finished
 *   unsure    too many ways to look at; nothing is decided
 */
export type WardState = 'invalid' | 'growing' | 'ready' | 'formed' | 'unsure';

/** A board's wards, listed once and asked about while it is played. */
export type Wards = { seal: Seal; wards: readonly Ward[] | undefined };
export const wardsFor = (seal: Seal, most?: number): Wards => ({
  seal,
  wards: wardsOf(seal, most),
});

/**
 * Judges a group beside the wards that are formed. Those take their stones and
 * their shapes, but the room they leave is not held against the group: a ward
 * that could only grow over another one still asks whether it is finished, as
 * the other may be lifted again.
 */
export function wardState(
  { seal, wards }: Wards,
  group: readonly Cell[],
  formed: readonly (readonly Cell[])[] = [],
): WardState {
  const { grid } = seal;
  if (!isGroup(grid, group)) return 'invalid';
  if (formed.some((ward) => ward.some((cell) => group.includes(cell))))
    return 'invalid';
  if (!wards) return 'unsure';
  const shapes = shapesLeft(seal, formed);
  const around = wards.filter(
    ({ cells, shape }) =>
      (!shapes || shapes.has(shape)) &&
      group.every((cell) => cells.includes(cell)),
  );
  if (!around.length) return 'invalid';
  const larger = around.some(({ cells }) => cells.length > group.length);
  const whole =
    fits(seal, group) && (!shapes || shapes.has(seal.shapeOf(group)));
  if (!whole) return 'growing';
  return larger ? 'ready' : 'formed';
}
