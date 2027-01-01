import { database } from '@/db';
import { adminAllowlist } from '@/lib/admin/access';
import { logTableFault } from '../../http/response.ts';
import { missingRecaps } from '../../social/records';
import { syncResult } from '../../social/results';
import { closeLeftStatements } from '../closures.ts';
import type { Actor } from '../types.ts';
import { TABLE_RETENTION, type TableContext } from './context.ts';
import { connectedSeats, leftUntil } from './presence.ts';
import { closeRevokedMethod } from './seats.ts';

// A table that everyone has left is deleted by its own object: on its alarm,
// or when the hourly cleanup asks it to look (`lib/runtime/expiry.ts`).

/** A page asked for the table, or acted at it, over HTTP. */
export async function pageAskedMethod(
  this: Pick<TableContext, 'presence' | 'schedule'>,
  actor: Actor,
  now: number,
): Promise<void> {
  if (actor.observer) return;
  if (!this.presence.ask(now, actor.id)) await this.schedule();
}

/** A page connected. The first one stops the countdown. */
export async function pageConnectedMethod(
  this: Pick<TableContext, 'presence' | 'schedule'>,
  actor: Actor,
): Promise<void> {
  if (!actor.observer && !this.presence.held()) await this.schedule();
}

/**
 * A page's connection closed at `now`. The last one starts the countdown.
 * Never throws: a table that is asked later finds nobody connected, and
 * counts from then.
 */
export function pageClosedMethod(
  this: TableContext,
  socket: WebSocket,
  now: number,
): Promise<void> {
  return this.queue
    .run(async () => {
      if (!this.presence.held() || connectedSeats(this.ctx, socket).size)
        return;
      const code = (this.meta ?? this.parts.load()?.meta)?.code;
      if (!code) return;
      this.presence.left(false, now);
      await this.current(code);
      await this.schedule();
    })
    .catch((error) =>
      logTableFault(error, 'GameTable.pageClosed', this.meta?.code),
    );
}

/**
 * Delete the table if its time is up, and say whether it was. What it still
 * owes D1 must be written first (`current` with `flush`), which throws and so
 * keeps the table while D1 cannot be reached.
 */
export async function closeIfLeftMethod(
  this: TableContext,
  now: number,
): Promise<boolean> {
  const until = leftUntil(this, now);
  if (until === null || now < until) return false;
  const { code, created, version } = this.meta!,
    game = this.game!;
  // A finished game belongs to its players' history. It was recorded when it
  // ended; one that somehow was not is recorded while its table exists.
  if (game.phase === 'ended')
    await syncResult(game, game.gameStartedAt ?? created, now, version);
  const db = database();
  await db.batch([
    ...(await missingRecaps(db, game)),
    ...closeLeftStatements(db, code, now),
  ]);
  await this.destroy();
  return true;
}

/**
 * Nothing changed here for as long as a seat's credential lasts. A page that
 * is still connected may have outlived its own: it is closed like every other
 * page whose seat is gone, and no longer keeps the table.
 */
export async function closeOutlivedMethod(
  this: TableContext,
  now: number,
): Promise<void> {
  if (now < this.meta!.retainAt) return;
  await closeRevokedMethod.call(this, this.meta!.code, adminAllowlist());
  this.meta!.retainAt = now + TABLE_RETENTION;
}

/**
 * The hourly cleanup found this table in D1. It goes if its time is up;
 * otherwise its countdown runs from now on, if it did not already. Asking
 * again changes nothing.
 */
export function lookIfLeftMethod(
  this: TableContext,
  code: string,
): Promise<void> {
  return this.queue.run(async () => {
    try {
      await this.current(code, undefined, { verify: true });
    } catch (error) {
      // Deleted since D1 was read.
      if (error instanceof Error && error.message === 'Session not found.')
        return;
      throw error;
    }
    if (!(await closeIfLeftMethod.call(this, Date.now())))
      await this.schedule();
  });
}
