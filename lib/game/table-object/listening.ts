import { readingEnabled, type Flags } from '../../flags/catalog.ts';
import { knownFlags } from '../../flags/flags';
import { logTableFault, requireThat } from '../../http/response.ts';
import {
  askUnder,
  enforceListening,
  INFLUENCE_TERMS,
  LISTENING_CLOSED,
  LISTENING_TERMS,
  LISTENING_TEST,
  listens,
  withdrawListening,
  type Standing,
} from '../online.ts';
import type { Influence } from '../signals/gate.ts';
import type { Actor, Command, Game } from '../types';
import type { TableContext } from './context.ts';
import type { SeatCache } from './seats.ts';

// The reading of public claims at the table object: what the table's own
// records say about the players who agreed to it. The game decides the rest
// (`lib/game/online/listening.ts`).

/** What the records say now of the seats at the table. */
export function listeningStanding(
  facts: Pick<SeatCache, 'rows' | 'blocks'>,
  g: Game,
  open: boolean,
): Standing {
  const now = Date.now();
  const here = new Set(g.players.filter((p) => !p.departed).map((p) => p.id));
  return {
    open,
    // A guest has no account to agree with, and a seat nobody is signed in
    // on, or whose account is gone, banned or no longer in the test, agrees
    // to nothing.
    eligible: [
      ...new Set(
        facts.rows
          .filter(
            (m) =>
              !m.host &&
              m.expires > now &&
              m.mode === null &&
              m.account_id !== null &&
              m.account_id === m.seat_account &&
              m.banned === null &&
              m.tester !== null,
          )
          .map((m) => m.player),
      ),
    ],
    blocked: facts.blocks.some((b) => here.has(b.viewer) && here.has(b.player)),
  };
}

/** What the players of a table are told, by how far what is read may go there. */
const noticeFor = (influence: Influence) =>
  influence === 'closed' ? LISTENING_TERMS : INFLUENCE_TERMS;
/**
 * The notice an offer is made under is the table's to state, whatever the
 * organizer's device sent. An answer names the one its player read.
 */
export function nameNotice(c: Command, influence: Influence) {
  if (c.action === 'automaticListening') c.terms = noticeFor(influence);
}

/**
 * Ends the reading in `g` when the table's records no longer allow it, and
 * in a lobby asked under another notice than this deployment's asks again.
 * Returns whether it did. Switches that cannot be read end nothing: nothing
 * is read while they are unknown either.
 */
async function checkListening(
  this: Pick<TableContext, 'tableFacts' | 'influence'>,
  g: Game,
): Promise<boolean> {
  if (askUnder(g, noticeFor(this.influence))) return true;
  if (!listens(g)) return false;
  const flags = await knownFlags();
  return enforceListening(
    g,
    listeningStanding(
      await this.tableFacts(g.code),
      g,
      !flags || readingEnabled(flags),
    ),
  );
}

/**
 * Ends the reading at this table when its records no longer allow it, or when
 * the player of seat `left` signed out, in a write of its own that D1
 * follows. It comes after whatever was due is saved, and a failure is logged
 * and ends nothing: play never waits for this and never stops over it.
 * Returns whether it ended.
 */
export async function endReading(
  this: TableContext,
  now: number,
  left?: string,
): Promise<boolean> {
  if (!this.game?.online?.listening) return false;
  const background = this.background;
  this.background = true;
  try {
    const next = structuredClone(this.game);
    const ended =
      (!!left && withdrawListening(next, left)) ||
      (await checkListening.call(this, next));
    if (ended) await this.commit(next, undefined, 'switches', now);
    return ended;
  } catch (error) {
    logTableFault(error, 'GameTable.listening', this.game.code);
    return false;
  } finally {
    this.background = background;
  }
}

/** The organizer offering the reading, or a player agreeing to it. */
export const asksToRead = (c: Command) =>
  (c.action === 'automaticListening' && c.enabled === true) ||
  (c.action === 'agreeListening' && c.agree === true);

/** Refuses either from an account that may not take part, or while it is off. */
export async function admitReading(
  this: Pick<TableContext, 'tableFacts'>,
  g: Game,
  actor: Actor,
  flags: Flags,
): Promise<void> {
  const { open, eligible } = listeningStanding(
    await this.tableFacts(g.code, actor.credentialHash),
    g,
    readingEnabled(flags),
  );
  requireThat(open, LISTENING_CLOSED);
  requireThat(eligible.includes(actor.id), LISTENING_TEST);
}
