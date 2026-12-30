// What the coming night still waits for, whichever way the day ends.
import { rulesFor } from '../engine/script.ts';
import type { Game } from '../types.ts';
import { missingNextRoles } from './curses.ts';
import { missingTarget } from './target.ts';

/** Nobody plays the coming night. */
export const skipsNight = (g: Game) => g.hms?.skipNight === g.night + 1;
/** What the Storyteller settles in a step of its own before the night, or ''. */
export const nightWaits = (g: Game) =>
  skipsNight(g) ? '' : (rulesFor(g).nightWaits?.(g) ?? '');
/** Why the night can't begin yet, or ''. A night nobody plays needs only what
 * its dawn does. */
export const missingForNight = (g: Game) =>
  skipsNight(g) ? dawnWaits(g) : missingNextRoles(g) || nightWaits(g);
/** Why the next dawn can't come yet, or ''. */
export const dawnWaits = (g: Game) => rulesFor(g).dawnWaits?.(g) ?? '';
/** The same with a new target an Executioner still waits for. */
export const missingForDawn = (g: Game) => missingTarget(g) || dawnWaits(g);
