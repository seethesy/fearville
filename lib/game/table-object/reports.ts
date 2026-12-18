import { database } from '@/db';
import { proofKey } from '../object-storage';
import {
  conductEvidence,
  fileOnlineReport,
  houseEvidence,
  reportFields,
  squareEvidence,
} from '../online/reports.ts';
import type { Actor } from '../types';
import { commsContext } from './comms.ts';
import type { TableContext } from './context.ts';
import { closeIfKilled, tableNow } from './square.ts';

// Reports from a seat at an Online Play table, at the table object: the
// table knows who is seated, whom they blocked and, for a house message,
// whether it delivered the copy the reporter hands back. The caller has
// authenticated the seat and counted the request against its rate limit.

/** What a seat's report names: one message, or a seat's conduct. */
export type SeatReport = {
  kind?: unknown;
  /** A Village Square message: the game's transcript and the message's id. */
  transcript?: unknown;
  messageId?: unknown;
  /** A house message: the `text` frame the reporter received, with its proof. */
  frame?: unknown;
  /** Conduct: the reported seat. */
  player?: unknown;
  reason?: unknown;
  note?: unknown;
};

/**
 * Keep one report from the seat `actor`. The reporter is that seat, never
 * a field of the request. A house message is kept only when this table
 * confirms it delivered that very copy to the reporter; then its words,
 * author and time are written to the moderation queue and nowhere else.
 */
export async function reportMethod(
  this: TableContext,
  code: string,
  actor: Actor,
  request: SeatReport,
): Promise<{ already: boolean }> {
  const fields = reportFields(request);
  await tableNow.call(this, code);
  await closeIfKilled.call(this, code);
  // The seat as the table knows it now: a removed player and a revoked or
  // banned credential report nothing here.
  await this.authenticate(actor, code);
  const game = this.game!,
    now = Date.now();
  let evidence;
  if (request.kind === 'house')
    evidence = await houseEvidence(
      game,
      actor,
      request.frame,
      proofKey(this.ctx.storage),
    );
  else if (request.kind === 'square')
    evidence = await squareEvidence(
      database(),
      game,
      actor,
      request,
      // No connection stands behind an HTTP request.
      commsContext(await this.tableFacts(code), actor, undefined, now),
    );
  else evidence = conductEvidence(game, actor, request.player);
  return fileOnlineReport(database(), evidence, fields, now);
}
