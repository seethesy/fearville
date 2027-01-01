import { logTableFault, UserError } from '../../http/response.ts';
import { database } from '@/db';
import { readD1, saveD1 } from '../store';
import { inheritStored } from '../part-store';
import { decidedOn } from '../concurrency';
import { type ActionAck } from '../socket-protocol';
import { effectful, settleEffects } from '../../social/records';
import { callPlayers } from '../../push/send';
import { pendingSnapshots, type TableMeta } from '../object-storage';
import {
  withdrawConsent,
  type DirectorState,
} from '../storyteller/director.ts';
import { listens } from '../online.ts';
import { listeningScope } from '../signals/hearing.ts';
import type { Actor, Game } from '../types';
import { type TableContext, TABLE_RETENTION } from './context.ts';
import { withReceipt } from './receipts.ts';
import { owedEnds } from './voice.ts';
type Projection = NonNullable<TableMeta['projection']>;
/** Credentials whose revocation rejects the projection, one entry per seat. */
function projectionCredentials(p: Projection) {
  return (
    p.credentials ??
    (p.credentialHash
      ? [{ hash: p.credentialHash, communication: !!p.communication }]
      : [])
  );
}
export async function flushProjectionMethod(this: TableContext): Promise<void> {
  const projection = this.meta?.projection;
  if (!projection) return;
  if (this.d1PartsUnknown) {
    // After a wake, learn which parts D1 holds so only changed
    // parts are written. This read is off the action path.
    inheritStored((await readD1(this.meta!.code)).game, this.game!);
    this.d1PartsUnknown = false;
  }
  const target = projection.target ?? projection.version + 1;
  const indexed = await database()
    .prepare('SELECT write_id,version FROM sessions WHERE code=?')
    .bind(this.meta!.code)
    .first<{ write_id: string | null; version: number }>();
  // The D1 transaction may have committed immediately before an eviction.
  // Its durable operation id makes replay (including revocation) idempotent.
  // A projection keeps its id while later commits join it, so D1 can
  // hold an earlier state of this same projection. That row is ours: write
  // the rest over it, replacing every part.
  const applied = indexed?.write_id === projection.id;
  try {
    if (!applied || indexed.version !== target) {
      // A reloaded table holds its history without the snapshot text.
      this.parts.restore(this.game!, projection.snapshots);
      const game = applied ? structuredClone(this.game!) : this.game!;
      if (
        !(await saveD1(
          game,
          applied ? indexed.version : projection.version,
          projection.syncRanked,
          // Our row already passed these guards when it was first written.
          applied ? [] : projectionCredentials(projection),
          (guard, bindings) =>
            projection.removed
              ? ['members', 'account_seats'].map((name) =>
                  database()
                    .prepare(
                      `DELETE FROM ${name} WHERE code=? AND player=? AND ${guard}`,
                    )
                    .bind(this.meta!.code, projection.removed!, ...bindings),
                )
              : [],
          projection.id,
          target,
        ))
      ) {
        // A concurrent admin revocation wins. Never publish a rejected write.
        // importD1 pushes the reloaded table to every connected seat.
        await this.importD1(this.meta!.code, true);
        throw new UserError(
          'The table was updated by administration. Refresh before continuing.',
        );
      }
      if (game !== this.game) inheritStored(game, this.game!);
    }
  } catch (error) {
    // A competing table may acquire a ranked account after eligibility was
    // checked. This is a rejected start, not a transient projection outage:
    // discard its durable intent so it cannot start later on a retry.
    if (
      error instanceof Error &&
      error.message.includes('already playing another ranked game')
    )
      await this.importD1(this.meta!.code, true);
    throw error;
  }
  // A removed seat's credentials are gone from D1 now; reload them.
  if (projection.removed) this.dropSeats();
  delete this.meta!.projection;
  this.parts.save(this.game!, this.meta!);
  for (const entry of this.game!.history) entry.before = '';
  // On D1 outage the projection intent remains durable for alarm/request retry.
}
export async function flushEffectsMethod(this: TableContext): Promise<void> {
  const effects = this.meta?.effects;
  if (!effects) return;
  await settleEffects(
    database(),
    this.game!,
    effects,
    this.meta!.created,
    this.meta!.version,
  );
  delete this.meta!.effects;
  this.parts.save(this.game!, this.meta!);
}
/**
 * Why a commit waits for D1 before it replies, or undefined when it
 * replies after the Durable Object storage commit and D1 follows.
 */
export function waitReason(change: {
  syncRanked: boolean;
  removed?: string;
  effectful: boolean;
}): string | undefined {
  // D1 can still refuse it: ranked seat locks conflict with another table.
  if (change.syncRanked) return 'ranked seats';
  // Removing a seat deletes its credentials in the same D1 write.
  if (change.removed) return 'seat removal';
  // Results, ratings and MVP are recorded in D1 and read at once elsewhere.
  if (change.effectful) return 'game results';
  return undefined;
}
export async function commitMethod(
  this: TableContext,
  next: Game,
  actor: Actor | undefined,
  action: string,
  now: number,
  removed?: string,
  cause?: string,
  receipt?: { seat: string; ack: ActionAck },
  director?: DirectorState,
): Promise<void> {
  const before = this.game!;
  const syncRanked =
    JSON.stringify([
      before.ranked,
      before.progression,
      before.gameStartedAt,
      before.phase === 'lobby',
      before.phase === 'ended',
    ]) !==
    JSON.stringify([
      next.ranked,
      next.progression,
      next.gameStartedAt,
      next.phase === 'lobby',
      next.phase === 'ended',
    ]);
  const change = {
    syncRanked,
    removed,
    effectful: effectful(before, next, action),
  };
  // HTTP actions, alarms and notifications keep writing D1 before replying.
  const wait =
    waitReason(change) ?? (this.background ? undefined : 'not a socket action');
  // A waiting commit writes D1 on its own: first finish what is pending, so a
  // refusal (ranked conflict, admin revision) discards only this commit.
  if (wait) {
    await this.flushProjection();
    await this.flushEffects();
  }
  inheritStored(before, next);
  const oldMeta = this.meta!;
  // A commit made while the previous projection is still pending
  // joins it, so D1 is written once, in order, with the newest state.
  const pending = oldMeta.projection;
  const credentials = pending
    ? projectionCredentials(pending).map((c) => ({ ...c }))
    : [];
  // A background commit adds no credential guard: it is already applied and
  // pushed, and revocations reach the object through `notify`, so
  // one revoked seat cannot void the other commits that joined it in D1.
  if (wait && actor?.credentialHash) {
    const seen = credentials.find((c) => c.hash === actor.credentialHash);
    if (seen) seen.communication ||= action === 'chat';
    else
      credentials.push({
        hash: actor.credentialHash,
        communication: action === 'chat',
      });
  }
  const meta: TableMeta = {
    ...oldMeta,
    version: oldMeta.version + 1,
    ...(decidedOn(before) === decidedOn(next)
      ? {}
      : { revised: oldMeta.version + 1 }),
    retainAt: now + TABLE_RETENTION,
    projection: {
      id: pending?.id ?? crypto.randomUUID(),
      version: pending?.version ?? oldMeta.version,
      target: oldMeta.version + 1,
      credentials,
      removed: removed || pending?.removed,
      syncRanked: syncRanked || !!pending?.syncRanked,
      snapshots: pendingSnapshots(pending?.snapshots, next),
    },
    // Effects are a no-op for other commits; a pending one is kept.
    effects: change.effectful
      ? {
          before: before.phase,
          started: before.gameStartedAt ?? oldMeta.created,
          action,
          now,
        }
      : oldMeta.effects,
  };
  // The server's state changes only with the step it belongs to, in this
  // one write. A game that is no longer automatic keeps none.
  if (director) meta.director = director;
  if (!next.director) delete meta.director;
  // Whatever ended the reading of public claims (a player's own answer, a
  // seat that left, the switch), this is where it takes hold: from this
  // write on nothing worked out from what was said can be applied.
  if (meta.director && listens(before) && !listens(next))
    meta.director = withdrawConsent(meta.director);
  // Whoever this change takes out of a voice room is out at the service too:
  // the intent is part of this write, so not even a restart can lose it.
  meta.voiceEnds = owedEnds(oldMeta.voiceEnds, before, next, now);
  if (receipt)
    meta.receipts = withReceipt(oldMeta.receipts, receipt.seat, receipt.ack);
  this.parts.save(next, meta);
  const committedAt = Date.now();
  // The kept receipt is the one a reconnecting socket is answered from.
  const kept = receipt
    ? meta.receipts![receipt.seat].find((ack) => ack.id === receipt.ack.id)
    : undefined;
  if (kept) kept.committedAt = committedAt;
  this.game = next;
  this.meta = meta;
  // What was observed goes with the agreement or the round it was made in.
  this.signals.settle(listeningScope(next, meta.director));
  this.flushVoice();
  await this.schedule();
  if (wait) {
    await this.flushProjection();
    await this.flushEffects();
    await this.schedule();
  } else this.settleLater();
  this.publish(cause, committedAt, actor?.credentialHash);
  // The players whose phones are in a pocket. The game never waits for it.
  this.ctx.waitUntil(callPlayers(before, next, meta.code));
}
/**
 * Write the pending projection and effects after the reply. It runs
 * in the table's queue, so it never overlaps a commit; commits that arrive
 * first join the projection. A failure leaves the durable intents for the
 * 2-second alarm; an admin revision was imported and pushed by the flush.
 */
export function settleLaterMethod(this: TableContext): void {
  if (this.settling) return;
  this.settling = true;
  this.ctx.waitUntil(
    new Promise((resolve) => setTimeout(resolve, 0)).then(() =>
      this.queue.run(async () => {
        this.settling = false;
        if (!this.meta?.projection && !this.meta?.effects) return;
        try {
          await this.flushProjection();
          await this.flushEffects();
          await this.schedule();
        } catch (error) {
          // Retried by the alarm; see flushProjectionMethod.
          logTableFault(error, 'GameTable.save', this.meta?.code);
        }
      }),
    ),
  );
}
