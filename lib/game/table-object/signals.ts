import { readingEnabled } from '../../flags/catalog.ts';
import { knownFlags } from '../../flags/flags';
import { logTableFault } from '../../http/response.ts';
import { hearingNow, sameMoment } from '../signals/hearing.ts';
import { observe, type Heard, type Hearing } from '../signals/observe.ts';
import type { TableContext } from './context.ts';

// Listening at the table object: a message kept in the Village Square is
// turned into observations (`lib/game/signals/`) only while every player
// agreed to it and every one of them could read it. The observations live in
// the object's memory alone. Nothing here writes, sends or changes the
// game, so a message is said and heard the same with and without it.
// The one way out of it is `evidenceNow` (`evidence.ts`).

type Table = Pick<TableContext, 'game' | 'meta' | 'signals'>;

/** The moment something is said in, for `hear` once it is kept. */
export const momentNow = (t: Table) => hearingNow(t.game, t.meta?.director);

/**
 * Takes in one message that was just kept. `before` is the moment it was
 * said in: when the game, the audience or the agreement has moved on while
 * it was being kept or the switch was being looked up, it is left out.
 * Never fails the message.
 */
export async function hear(
  this: Table,
  before: Hearing | null,
  message: Heard,
): Promise<void> {
  if (!before) return;
  try {
    const flags = await knownFlags();
    // Switches that cannot be read allow nothing.
    if (!flags || !readingEnabled(flags)) return;
    if (!sameMoment(before, momentNow(this))) return;
    this.signals.add(
      before,
      observe(this.game!, before, message, this.signals.of(before)),
    );
  } catch (error) {
    logTableFault(error, 'GameTable.signals', this.game?.code);
  }
}
