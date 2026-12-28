import { readingEnabled } from '../../flags/catalog.ts';
import { knownFlags } from '../../flags/flags';
import { logTableFault } from '../../http/response.ts';
import { mayListen } from '../online.ts';
import { heardAt, hearingNow } from '../signals/hearing.ts';
import { observe, type Heard, type Hearing } from '../signals/observe.ts';
import type { TableContext } from './context.ts';
import { listeningStanding } from './listening.ts';
import type { SeatCache } from './seats.ts';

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
 * said in and `facts` what the table's records say of its seats: when the
 * agreement has ended since, or the records no longer allow it, the message
 * is not read. Never fails the message.
 */
export async function hear(
  this: Table,
  before: Hearing | null,
  message: Heard,
  facts: SeatCache,
): Promise<void> {
  if (!before) return;
  try {
    const flags = await knownFlags();
    const at = heardAt(before, momentNow(this));
    if (!at) return;
    // Switches that cannot be read allow nothing. What may not be read could
    // take something back, so what its author said before counts no longer.
    const open = !!flags && readingEnabled(flags);
    if (!mayListen(this.game!, listeningStanding(facts, this.game!, open)))
      return this.signals.forget(message.from);
    this.signals.add(
      at,
      observe(this.game!, at, message, this.signals.of(at)),
    );
  } catch (error) {
    this.signals.forget(message.from);
    logTableFault(error, 'GameTable.signals', this.game?.code);
  }
}
