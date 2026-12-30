// What the coming night still waits for, whichever way the day ends.
import { rulesFor } from '../engine/script.ts';
import type { Game } from '../types.ts';
import { missingNextRoles } from './curses.ts';

/** What the Storyteller settles in a step of its own before the night, or ''. */
export const nightWaits = (g: Game) => rulesFor(g).nightWaits?.(g) ?? '';
/** Why the night can't begin yet, or ''. */
export const missingForNight = (g: Game) =>
  missingNextRoles(g) || nightWaits(g);
