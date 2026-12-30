// What the town is told at dawn beside who died. Pure, so the engine and
// everyone's phone say the same.
import type { CometNews } from './comet.ts';

export type DawnNews = {
  comets?: CometNews[];
  /** Nobody played the night: the table came here straight from the day. */
  skipped?: true;
};

/** What everyone sees of a night that is skipped. It names nobody. */
export const NIGHT_SKIPPED = 'The night passes in a moment.';
