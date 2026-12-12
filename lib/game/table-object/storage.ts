import { database } from '@/db';
import { adminAllowlist } from '@/lib/admin/access';
import { readD1 } from '../store';
import { requireThat, nextDeadline } from '../engine';
import { ObjectParts } from '../object-storage';
import type { Actor, Game } from '../types';
import { type TableContext, TABLE_RETENTION } from './context.ts';
import {
  BLOCKS_SQL,
  cacheFresh,
  checkSeat,
  SEATS_SQL,
  type BlockRow,
  type SeatCache,
  type SeatRow,
} from './seats.ts';
/**
 * FEAR-78/FEAR-81: the table's seats and chat blocks, from the in-memory cache
 * when it is fresh and holds the credential. Two D1 queries in parallel
 * (members with admin grants, account seats and accounts; blocks) refresh it;
 * `notify` drops it when D1 changes outside the object.
 */
export async function tableFactsMethod(
  this: TableContext,
  code: string,
  credentialHash?: string,
): Promise<SeatCache> {
  const now = Date.now();
  if (
    cacheFresh(this.seats, code, now) &&
    (!credentialHash ||
      this.seats.rows.some((r) => r.token_hash === credentialHash))
  )
    return this.seats;
  const db = database();
  const [rows, blocks] = await Promise.all([
    db.prepare(SEATS_SQL).bind(code).all<SeatRow>(),
    db.prepare(BLOCKS_SQL).bind(code).all<BlockRow>(),
  ]);
  this.seats = { code, at: now, rows: rows.results, blocks: blocks.results };
  return this.seats;
}
export async function authenticateMethod(
  this: TableContext,
  actor: Actor,
  code: string,
  communication = false,
): Promise<void> {
  requireThat(actor.credentialHash, 'AUTH');
  // FEAR-158: an admin credential must arrive with the matching observer flag.
  checkSeat(
    (await this.tableFacts(code, actor.credentialHash)).rows,
    actor,
    Date.now(),
    adminAllowlist(),
    communication,
  );
  if (actor.observer) return;
  requireThat(
    actor.host ||
      this.game?.players.some((p) => p.id === actor.id && !p.departed),
    'AUTH',
  );
}
export async function importD1Method(
  this: TableContext,
  code: string,
  reset = false,
): Promise<void> {
  const loaded = await readD1(code);
  this.seats = undefined;
  this.d1PartsUnknown = false;
  if (reset) this.parts.reset();
  this.game = loaded.game;
  this.meta = {
    code,
    version: loaded.version,
    created: loaded.created,
    retainAt: this.meta?.retainAt ?? Date.now() + TABLE_RETENTION,
    receipts:
      reset && this.meta?.projection
        ? Object.fromEntries(
            Object.entries(this.meta.receipts ?? {}).map(([seat, receipts]) => [
              seat,
              receipts.filter(
                (ack) => !ack.ok || ack.version !== this.meta!.version,
              ),
            ]),
          )
        : this.meta?.receipts,
  };
  // Compatibility admin/account transactions can redact snapshots in D1.
  // Import them on an external revision, so a rewind cannot restore PII.
  const snapshots = await database()
    .prepare('SELECT id,state FROM session_snapshots WHERE code=?')
    .bind(code)
    .all<{ id: string; state: string }>();
  const byID = new Map(snapshots.results.map((s) => [s.id, s.state]));
  for (const entry of this.game.history)
    entry.before ||= byID.get(entry.id) ?? '';
  this.parts.save(this.game, this.meta);
  for (const entry of this.game.history) entry.before = '';
  await this.schedule();
  this.publish();
}
/**
 * The table's game, loaded from Durable Object storage. FEAR-78: an ordinary
 * socket action trusts the object's copy and cached seats. `verify` re-reads
 * the D1 revision (HTTP requests, connects, `hello`, `notify`), importing an
 * admin revision; a revision that arrives without `notify` is still caught by
 * the version guard on the next D1 projection, which re-imports it.
 * FEAR-79: only `verify` and `flush` (the alarm) write a pending projection
 * and result sync first; socket actions leave them to `settleLater`.
 */
export async function currentMethod(
  this: TableContext,
  code: string,
  actor?: Actor,
  options: { communication?: boolean; verify?: boolean; flush?: boolean } = {},
): Promise<Game> {
  const flush = options.verify || options.flush;
  if (!this.game) {
    const restored = this.parts.load();
    if (restored) {
      // FEAR-84: waking reads only Durable Object storage. The D1 part
      // revisions the projection diffs against load when it next writes.
      this.game = restored.game;
      this.meta = restored.meta;
      this.d1PartsUnknown = true;
    } else await this.importD1(code);
  }
  requireThat(this.meta?.code === code, 'Session not found.');
  if (flush && this.meta!.projection) await this.flushProjection();
  if (options.verify) {
    // HTTP requests, connects and `hello` see D1 as it is now, as before FEAR-78.
    this.seats = undefined;
    // D1 remains the account/admin compatibility projection during migration.
    // This loads only the small revision, never all the parts.
    const indexed = await database()
      .prepare('SELECT version FROM sessions WHERE code=?')
      .bind(code)
      .first<{ version: number }>();
    if (!indexed) {
      await this.destroy();
      throw Error('Session not found.');
    }
    if (indexed.version !== this.meta!.version) await this.importD1(code, true);
  }
  if (actor) await this.authenticate(actor, code, options.communication);
  if (flush) await this.flushEffects();
  return this.game!;
}
export async function scheduleMethod(this: TableContext): Promise<void> {
  if (this.meta)
    await this.ctx.storage.setAlarm(
      Math.min(
        this.meta.retainAt,
        nextDeadline(this.game!, this.meta.timerThrough ?? 0) ??
          this.meta.retainAt,
        this.meta.projection || this.meta.effects
          ? Date.now() + 2000
          : this.meta.retainAt,
      ),
    );
}
export async function destroyMethod(this: TableContext): Promise<void> {
  for (const socket of this.ctx.getWebSockets())
    socket.close(1001, 'Table closed.');
  await this.ctx.storage.deleteAlarm();
  await this.ctx.storage.deleteAll();
  this.parts = new ObjectParts(this.ctx.storage);
  this.game = undefined;
  this.meta = undefined;
  this.seats = undefined;
  this.d1PartsUnknown = false;
}
