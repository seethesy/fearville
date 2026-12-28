import { logTableFault } from '../../http/response.ts';
import { directorTurn, withoutScoring } from '../storyteller/director.ts';
import type { TableContext } from './context.ts';
import { evidenceNow } from './evidence.ts';

/** Server steps taken in one wake before the alarm continues the rest. */
export const DIRECTOR_STEPS_PER_WAKE = 12;

/**
 * Gives the server its turns at an automatic table. It runs inside the
 * table's queue, after a commit or on the alarm, so it always reads the
 * committed game. Each step is its own commit: the game, the server's
 * state and the receipt are written together, then the usual filtered
 * views are published. Work per wake is bounded; `schedule` sets the alarm
 * for whatever is left. A table people run is left alone.
 *
 * `scored` is false when scored choices are known to be switched off: a
 * game still played with them changes to neutral picks, in a commit of its
 * own, before any step is taken. Anything else leaves the game's policy as
 * it is, so switches that could not be read never change a game.
 *
 * `evidence` is true only when the switches were read and let public talk
 * break a near tie between clues; see `evidenceNow`.
 */
export async function directMethod(
  this: TableContext,
  now: number,
  scored?: boolean | null,
  evidence?: boolean,
): Promise<boolean> {
  let moved = false;
  // Nobody waits on a reply to a server step, so its saved copy follows
  // the table object's own write, once for all the steps of this wake.
  const background = this.background;
  this.background = true;
  try {
    const neutral =
      scored === false && this.game && this.meta
        ? withoutScoring(this.game, this.meta.director)
        : null;
    if (neutral)
      await this.commit(
        neutral.game,
        undefined,
        'director',
        now,
        undefined,
        undefined,
        undefined,
        neutral.director,
      );
    moved = (await steps.call(this, now, evidence)) || !!neutral;
  } finally {
    this.background = background;
  }
  return moved;
}
async function steps(
  this: TableContext,
  now: number,
  evidence?: boolean,
): Promise<boolean> {
  let moved = false;
  for (let i = 0; i < DIRECTOR_STEPS_PER_WAKE; i++) {
    if (!this.game?.director || !this.meta) break;
    const turn = directorTurn(
      this.game,
      this.meta.director,
      this.meta.version,
      now,
      evidenceNow.call(this, evidence),
    );
    if (!turn) break;
    // The turn is worked out by pure game code, which hands back what went
    // wrong on the way instead of logging it.
    for (const { at, error } of turn.faults ?? [])
      logTableFault(error, 'GameTable.director.' + at, this.game.code);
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
