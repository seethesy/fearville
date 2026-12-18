import { adminAllowlist } from '@/lib/admin/access';
import { requireThat } from '../engine';
import { proofKey } from '../object-storage';
import {
  HOUSE_ID_USED,
  hearingVisit,
  sendingVisit,
} from '../online/house-text.ts';
import { newProofKey, proveDelivery, verifyDelivery } from '../online/proof.ts';
import type { TextDelivery, TextMessage, TextRequest } from '../online/text.ts';
import { commsContext } from './comms.ts';
import type { SocketSeat, TableContext } from './context.ts';
import { pushAllowed, type SeatCache } from './seats.ts';

// Text inside a Discovery house, at the table object. A house keeps
// nothing: a message is passed to the connections inside at the moment it
// is said and exists nowhere on the server afterwards. Nothing here writes
// a message, its id or a count of messages to storage, D1, the game or a
// log; the only thing kept is the table's proof key, which is not content.

/**
 * Pass a house message on. The caller has authorized the sender for the
 * channel on this connection, against the game as it is now; nothing has
 * been awaited since, so who hears it is decided for that same moment.
 * Each copy names the reader's own visit and carries the table's proof of
 * that delivery. Returns the message for the sender's answer.
 */
export async function relayHouseText(
  this: TableContext,
  sender: WebSocket,
  seat: SocketSeat,
  request: TextRequest,
  facts: SeatCache,
  now: number,
): Promise<TextMessage> {
  const game = this.game!;
  const visit = sendingVisit(game, seat.actor, request);
  const relay = this.houseRelay;
  relay.settle(game);
  const from = seat.actor.id;
  // A retry is the message it repeats: answered again, with the words the
  // retry itself carries, and passed on to nobody.
  const before = relay.sentAt(visit.id, request.id);
  if (before !== undefined)
    return {
      id: request.id,
      seq: before,
      from,
      text: request.text,
      at: before,
    };
  requireThat(!relay.taken(game, visit, request.id), HOUSE_ID_USED);
  const at = relay.next(now);
  const message: TextMessage = {
    id: request.id,
    seq: at,
    from,
    text: request.text,
    at,
  };
  // Who hears it: the connections inside now that have not blocked the
  // author. Never the sender's own, a seat's other tab, a held place, the
  // Village Square, another house or a Storyteller who is not inside.
  const allowlist = adminAllowlist();
  const readers: { socket: WebSocket; seat: string; visit: string }[] = [];
  for (const socket of this.ctx.getWebSockets()) {
    if (socket === sender) continue;
    try {
      const listener = socket.deserializeAttachment() as SocketSeat;
      if (!pushAllowed(facts.rows, listener.actor, now, allowlist)) continue;
      const hearing = hearingVisit(
        game,
        listener.actor,
        request.channel,
        from,
        commsContext(facts, listener.actor, listener.session, now),
      );
      if (hearing)
        readers.push({ socket, seat: listener.actor.id, visit: hearing.id });
    } catch {
      /* A closing socket is no longer inside. */
    }
  }
  if (readers.length) {
    const key = proofKey(this.ctx.storage, newProofKey)!;
    const copies = await Promise.all(
      readers.map(async (reader) =>
        JSON.stringify({
          type: 'text',
          channel: request.channel,
          transcript: request.transcript,
          message: {
            ...message,
            visit: reader.visit,
            proof: await proveDelivery(
              key,
              {
                transcript: request.transcript,
                channel: request.channel,
                ...message,
                visit: reader.visit,
              },
              reader.seat,
            ),
          },
        } satisfies TextDelivery),
      ),
    );
    // A reader who left while the proofs were made gets no late copy: one
    // goes out only while the visit it was made for is still the seat's.
    const visits = this.game?.online?.visits ?? {};
    readers.forEach((reader, i) => {
      if (visits[reader.seat]?.id !== reader.visit) return;
      try {
        reader.socket.send(copies[i]);
      } catch {
        /* The connection is gone, and its visit with it. */
      }
    });
  }
  relay.remember(visit.id, request.id, at);
  return message;
}

/**
 * Whether this table delivered a house message to the seat `reader`:
 * `delivered` is the `text` frame that reader received, with its proof.
 * The table kept nothing about the message, so the frame itself answers.
 */
export async function houseTextDeliveredMethod(
  this: TableContext,
  delivered: unknown,
  reader: string,
): Promise<boolean> {
  const key = proofKey(this.ctx.storage);
  return !!key && verifyDelivery(key, delivered, reader);
}
