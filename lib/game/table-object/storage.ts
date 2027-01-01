import { UserError } from '../../http/response.ts';
import { database } from '@/db';
import { adminAllowlist } from '@/lib/admin/access';
import { readD1 } from '../store';
import { decidedOn } from '../concurrency';
import { requireThat, nextDeadline } from '../engine';
import { ObjectParts } from '../object-storage';
import {
  directorAfterReload,
  directorWake,
  withdrawConsent,
} from '../storyteller/director.ts';
import { closeListening, silenceVoice } from '../online.ts';
import { Presence, presenceWake } from './presence.ts';
import { endAllVoice, nextEnd, owedEnds } from './voice.ts';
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
 * The table's seats and chat blocks, from the in-memory cache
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
  const db = database(),
    epoch = this.seatEpoch;
  const [rows, blocks] = await Promise.all([
    db.prepare(SEATS_SQL).bind(code).all<SeatRow>(),
    db.prepare(BLOCKS_SQL).bind(code).all<BlockRow>(),
  ]);
  const facts = { code, at: now, rows: rows.results, blocks: blocks.results };
  // Dropped while loading: these rows may predate the change. Use them for
  // this caller only; the next one reloads.
  if (epoch === this.seatEpoch) this.seats = facts;
  return facts;
}
export async function authenticateMethod(
  this: TableContext,
  actor: Actor,
  code: string,
  communication = false,
): Promise<void> {
  requireThat(actor.credentialHash, 'AUTH');
  // An admin credential must arrive with the matching observer flag.
  checkSeat(
    (await this.tableFacts(code, actor.credentialHash)).rows,
    actor,
    Date.now(),
    adminAllowlist(),
    communication,
  );
  if (actor.observer) return;
  // A table the server runs has no Storyteller: a Storyteller's credential
  // opens nothing there, however it came to exist.
  requireThat(
    (actor.host && !this.game?.automatic) ||
      (!actor.host &&
        this.game?.players.some((p) => p.id === actor.id && !p.departed)),
    'AUTH',
  );
}
export async function importD1Method(
  this: TableContext,
  code: string,
  reset = false,
): Promise<void> {
  const loaded = await readD1(code);
  const previous = this.meta;
  const shown = this.game;
  // A table that lost its own copy, or whose copy was refused, starts voice
  // anew: whoever the loaded copy has in it is asked to join again.
  const voiced = shown ?? structuredClone(loaded.game);
  if (reset || !shown) silenceVoice(loaded.game);
  this.dropSeats();
  this.d1PartsUnknown = false;
  if (reset) this.parts.reset();
  this.game = loaded.game;
  // A copy from outside may be older than an answer a player took back, so
  // no agreement to being read survives it: the game plays on unread, and a
  // lobby asks everyone again.
  const unread = reset && closeListening(loaded.game);
  // A refused background projection was already pushed, so sockets
  // can hold versions above D1's. Move on past them instead of back, so every
  // client takes the reloaded view, and write that version to D1 too.
  const ahead = reset && !!previous && previous.version >= loaded.version;
  const version = ahead ? previous!.version + 1 : loaded.version;
  // Receipts of the discarded commits must not report them as applied.
  const discarded = previous?.projection?.version;
  // The server's steps on revisions that were thrown away go with them.
  const director = directorAfterReload(
    loaded.game,
    previous?.director,
    reset ? discarded : undefined,
  );
  this.meta = {
    code,
    version,
    voiceEnds: owedEnds(previous?.voiceEnds, voiced, loaded.game, Date.now()),
    // Setup commands sent before the load need review, unless it brought
    // back the table their sender was shown.
    revised:
      !reset && shown && decidedOn(shown) === decidedOn(loaded.game)
        ? previous?.revised
        : version,
    created: loaded.created,
    retainAt: previous?.retainAt ?? Date.now() + TABLE_RETENTION,
    receipts:
      reset && discarded !== undefined
        ? Object.fromEntries(
            Object.entries(previous!.receipts ?? {}).map(([seat, receipts]) => [
              seat,
              receipts.filter(
                (ack) => !ack.ok || (ack.version ?? 0) <= discarded,
              ),
            ]),
          )
        : previous?.receipts,
    director: unread && director ? withdrawConsent(director) : director,
    projection: ahead
      ? {
          id: crypto.randomUUID(),
          version: loaded.version,
          target: version,
          credentials: [],
          syncRanked: false,
        }
      : undefined,
  };
  // A game from outside was not listened to by this object.
  this.signals.clear();
  // Views sent before the reload are no base for deltas.
  if (reset) this.sentViews = new WeakMap();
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
  this.flushVoice();
  await this.schedule();
  this.publish();
}
/**
 * The table's game, loaded from Durable Object storage. An ordinary
 * socket action trusts the object's copy and cached seats. `verify` re-reads
 * the D1 revision (HTTP requests, connects, `hello`, `notify`), importing an
 * admin revision; a revision that arrives without `notify` is still caught by
 * the version guard on the next D1 projection, which re-imports it.
 * Only `verify` and `flush` (the alarm) write a pending projection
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
      // Waking reads only Durable Object storage. The D1 part
      // revisions the projection diffs against load when it next writes.
      this.game = restored.game;
      this.meta = restored.meta;
      this.d1PartsUnknown = true;
    } else await this.importD1(code);
  }
  requireThat(this.meta?.code === code, 'Session not found.');
  if (flush && this.meta!.projection) await this.flushProjection();
  if (options.verify) {
    // HTTP requests, connects and `hello` see D1 as it is now.
    this.dropSeats();
    // D1 remains the account/admin compatibility projection during migration.
    // This loads only the small revision, never all the parts.
    const indexed = await database()
      .prepare('SELECT version FROM sessions WHERE code=?')
      .bind(code)
      .first<{ version: number }>();
    if (!indexed) {
      await this.destroy();
      throw new UserError('Session not found.');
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
        // When everyone has left, the end of the countdown.
        presenceWake(this, Date.now()),
        nextDeadline(this.game!, this.meta.timerThrough ?? 0) ??
          this.meta.retainAt,
        // An automatic game's next server turn, when it is due on the clock.
        directorWake(this.game!, this.meta.director, Date.now()) ??
          this.meta.retainAt,
        this.meta.projection || this.meta.effects
          ? Date.now() + 2000
          : this.meta.retainAt,
        nextEnd(this.meta.voiceEnds, this.voice.ending, Date.now()) ??
          this.meta.retainAt,
      ),
    );
}
export async function destroyMethod(this: TableContext): Promise<void> {
  this.ctx.waitUntil(
    endAllVoice(this.voice.provider, this.game, this.meta?.voiceEnds),
  );
  for (const socket of this.ctx.getWebSockets())
    socket.close(1001, 'Table closed.');
  await this.ctx.storage.deleteAlarm();
  await this.ctx.storage.deleteAll();
  this.parts = new ObjectParts(this.ctx.storage);
  this.presence = new Presence(this.ctx.storage);
  this.game = undefined;
  this.meta = undefined;
  this.signals.clear();
  this.dropSeats();
  this.d1PartsUnknown = false;
}
