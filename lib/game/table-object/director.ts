import { directorTurn } from '../storyteller/director.ts';
import type { TableContext } from './context.ts';

/** Server steps taken in one wake before the alarm continues the rest. */
export const DIRECTOR_STEPS_PER_WAKE = 12;

/**
 * Gives the server its turns at an automatic table. It runs inside the
 * table's queue, after a commit or on the alarm, so it always reads the
 * committed game. Each step is its own commit: the game, the server's
 * state and the receipt are written together, then the usual filtered
 * views are published. Work per wake is bounded; `schedule` sets the alarm
 * for whatever is left. A table people run is left alone.
 */
export async function directMethod(
  this: TableContext,
  now: number,
): Promise<boolean> {
  let moved = false;
  // Nobody waits on a reply to a server step, so its saved copy follows
  // the table object's own write, once for all the steps of this wake.
  const background = this.background;
  this.background = true;
  try {
    moved = await steps.call(this, now);
  } finally {
    this.background = background;
  }
  return moved;
}
async function steps(this: TableContext, now: number): Promise<boolean> {
  let moved = false;
  for (let i = 0; i < DIRECTOR_STEPS_PER_WAKE; i++) {
    if (!this.game?.director || !this.meta) break;
    const turn = directorTurn(
      this.game,
      this.meta.director,
      this.meta.version,
      now,
    );
    if (!turn) break;
    await this.commit(
      turn.game,
      undefined,
      'director',
      now,
      undefined,
      undefined,
      undefined,
      turn.director,
    );
    moved = true;
  }
  return moved;
}
