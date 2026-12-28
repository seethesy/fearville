import { database } from '@/db';
import { adminAllowlist } from '@/lib/admin/access';
import { state } from '@/lib/flags/catalog';
import { readFlags } from '@/lib/flags/flags';
import { enforceKills } from '@/lib/flags/game';
import { errorResponse, logTableFault } from '@/lib/http';
import { requireThat } from '../engine';
import { channelAccess, requireAccess } from '../online.ts';
import { CLAIM_GONE, claimText, requireClaim } from '../online/claims.ts';
import {
  keepSquareText,
  openClaim,
  squarePage,
} from '../online/square-store.ts';
import {
  keepsText,
  parseTextSend,
  textCursor,
  textID,
  type TextAck,
  type TextDelivery,
  type TextMessage,
  type TextPage,
  type TextRequest,
} from '../online/text.ts';
import type { Actor, Game } from '../types';
import { commsContext } from './comms.ts';
import type { SocketSeat, TableContext } from './context.ts';
import { relayHouseText } from './house-text.ts';
import { hiddenSenders, pushAllowed } from './seats.ts';
import { hear, momentNow } from './signals.ts';

// Text in an Online Play conversation, at the table object. It is not a
// game action: it never joins the table's commit queue, changes no version
// and writes nothing of the game to D1, so play never waits for it and a
// failure here leaves every action working. Only the Village Square keeps
// what was said, in its own D1 table; a house's text is only passed on
// (`house-text.ts`).

/**
 * The table's game as it is now. A table that has just woken loads it
 * through the commit queue, once; after that this never waits for play.
 */
export async function tableNow(
  this: TableContext,
  code: string,
): Promise<Game> {
  if (!this.game) await this.queue.run(() => this.current(code));
  requireThat(this.meta?.code === code, 'Session not found.');
  return this.game!;
}

/**
 * Online Play killed by its switch closes at this table before anything is
 * said or read here, in any phase: a lobby and an ended table have no timer
 * that would notice the switch. The usual refusal for a table without
 * Online Play follows.
 */
export async function closeIfKilled(
  this: TableContext,
  code: string,
): Promise<void> {
  if (!this.game?.online || state(await readFlags(), 'online') !== 'kill')
    return;
  await this.queue.run(async () => {
    const next = structuredClone(await this.current(code)),
      now = Date.now();
    if (!enforceKills(next, await readFlags(), now)) return;
    // Like a socket action: the table and its sockets first, D1 after.
    this.background = true;
    try {
      await this.commit(next, undefined, 'switches', now);
    } finally {
      this.background = false;
    }
  });
}

/**
 * Pass a message to every open connection whose seat hears the channel at
 * this moment: not one in a house or at night for the Village Square, not
 * one that blocked the author, never the connection that sent it.
 */
async function deliver(
  this: TableContext,
  code: string,
  request: TextRequest,
  message: TextMessage,
  sender: WebSocket,
): Promise<void> {
  const game = this.game;
  // The game moved on while the message was kept: nobody hears it live.
  if (game?.online?.transcript !== request.transcript) return;
  const facts = await this.tableFacts(code);
  const now = Date.now(),
    allowlist = adminAllowlist();
  const frame = JSON.stringify({
    type: 'text',
    channel: request.channel,
    transcript: request.transcript,
    message,
  } satisfies TextDelivery);
  for (const socket of this.ctx.getWebSockets()) {
    if (socket === sender) continue;
    try {
      const seat = socket.deserializeAttachment() as SocketSeat;
      if (
        !pushAllowed(facts.rows, seat.actor, now, allowlist) ||
        hiddenSenders(facts.blocks, seat.actor.id).includes(message.from) ||
        !channelAccess(
          game,
          seat.actor,
          request.channel,
          commsContext(facts, seat.actor, seat.session, now),
        ).receive
      )
        continue;
      socket.send(frame);
    } catch {
      /* A closing socket catches up when it reconnects. */
    }
  }
}

/**
 * The words of a deliberate claim, written by the table from the game as it
 * is now. Throws when this seat cannot claim that.
 */
async function claimWords(
  g: Game,
  actor: Actor,
  request: TextRequest,
): Promise<string> {
  const claim = request.claim!;
  requireClaim(g, actor, claim);
  const earlier =
    claim.kind === 'retract'
      ? await openClaim(database(), {
          transcript: request.transcript,
          seat: actor.id,
          of: claim.of,
          retry: request.id,
        })
      : '';
  requireThat(earlier !== null, CLAIM_GONE);
  return claimText(
    claim,
    actor.id,
    (seat) => g.players.find((p) => p.id === seat)?.name ?? 'A player',
    earlier!,
  );
}

async function say(
  this: TableContext,
  socket: WebSocket,
  seat: SocketSeat,
  request: TextRequest,
  refusal: { muted?: boolean },
): Promise<TextMessage> {
  const code = seat.code ?? this.meta?.code ?? this.parts.load()?.meta.code;
  requireThat(code, 'AUTH');
  await tableNow.call(this, code!);
  await closeIfKilled.call(this, code!);
  // The seat as the table knows it now: a removed player, a revoked or
  // banned credential and an observer say nothing.
  await this.authenticate(seat.actor, code!);
  const facts = await this.tableFacts(code!),
    now = Date.now();
  const context = commsContext(facts, seat.actor, seat.session, now);
  refusal.muted = !!context.muted;
  requireAccess(this.game!, seat.actor, request, 'send', context);
  refusal.muted = false;
  // A house keeps nothing: what is said there is passed on and not kept.
  if (!keepsText(request.channel))
    return relayHouseText.call(this, socket, seat, request, facts, now);
  // The moment it is said in, before anything is waited for.
  const heard = momentNow(this);
  const text = request.claim
    ? await claimWords(this.game!, seat.actor, request)
    : request.text;
  // The author is the authenticated seat. Nothing the client sent names it.
  const { message, fresh } = await keepSquareText(database(), {
    transcript: request.transcript,
    id: request.id,
    code: code!,
    seat: seat.actor.id,
    account:
      facts.rows.find((r) => r.token_hash === seat.actor.credentialHash)
        ?.account_id ?? null,
    text,
    ...(request.claim && { claim: request.claim }),
    at: now,
  });
  // A retry is the message it repeats: acknowledged again, passed on once.
  // The message is kept by now, so a failure to pass it on never fails the
  // sender: the others read it when they next catch up.
  if (fresh) {
    try {
      await deliver.call(this, code!, request, message, socket);
    } catch (error) {
      // Logged as any other fault of the table is; the sender gets its answer.
      logTableFault(error, 'GameTable.text.deliver', code);
    }
    await hear.call(
      this,
      heard,
      {
        id: message.id,
        from: seat.actor.id,
        text,
        ...(request.claim && { claim: request.claim }),
      },
      facts,
    );
  }
  return message;
}

/**
 * A `text` frame from a socket: authorize the seat, keep the message (the
 * Village Square) or only pass it on (a house), and answer the sender.
 * Failures answer the sender and nothing else.
 */
export async function textMethod(
  this: TableContext,
  socket: WebSocket,
  frame: unknown,
): Promise<void> {
  const id = (frame as { id?: unknown } | null)?.id;
  if (!textID(id)) {
    socket.close(1008, 'Invalid table message.');
    return;
  }
  const refusal: { muted?: boolean } = {};
  let ack: TextAck;
  try {
    const seat = socket.deserializeAttachment() as SocketSeat;
    requireThat(seat.actor.credentialHash, 'AUTH');
    // Its own count: text is not a table action and is far rarer than one.
    this.textLimiter.count(seat.actor.credentialHash!);
    const request = parseTextSend(frame);
    // One at a time, so the order kept is the order passed on.
    const message = await this.texts.run(() =>
      say.call(this, socket, seat, request, refusal),
    );
    ack = { type: 'textAck', id, ok: true, message };
  } catch (error) {
    const response = errorResponse(error, 'GameTable.text');
    const body = (await response.json()) as { error: string };
    ack = {
      type: 'textAck',
      id,
      ok: false,
      error: body.error,
      status: response.status,
      ...(refusal.muted ? { muted: true } : {}),
    };
  }
  try {
    socket.send(JSON.stringify(ack));
  } catch {
    /* The sender is gone; sending again with the same id repeats nothing. */
  }
}

/**
 * One page of what was said in a channel, for a seat's request over HTTP,
 * with what the seat may do there now. A seat in a house, a request for an
 * earlier game's transcript and a house channel get nothing.
 */
export async function textHistoryMethod(
  this: TableContext,
  code: string,
  actor: Actor,
  request: { channel?: unknown; transcript?: unknown; before?: unknown },
): Promise<TextPage & { send: boolean; muted: boolean }> {
  const before = textCursor(request.before);
  await tableNow.call(this, code);
  await closeIfKilled.call(this, code);
  await this.authenticate(actor, code);
  const facts = await this.tableFacts(code);
  // No connection stands behind an HTTP request.
  const context = commsContext(facts, actor, undefined, Date.now());
  const access = requireAccess(this.game!, actor, request, 'history', context);
  const page = await squarePage(database(), request.transcript as string, {
    before,
    filter: { seats: hiddenSenders(facts.blocks, actor.id) },
  });
  return { ...page, send: access.send, muted: !!context.muted };
}
