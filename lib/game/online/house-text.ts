import { UserError } from '../../http/response.ts';
import type { Actor, Game, HouseVisit } from '../types.ts';
import { channelAccess, houseChannel, type CommsContext } from './access.ts';
import type { TextRequest } from './text.ts';

// Text inside a Discovery house. A house keeps nothing: a message exists in
// the frames the table sends at the moment it is said, to the connections
// that are inside at that moment, and nowhere on the server afterwards.
// These are the decisions the table makes for one message; none of them
// reads or writes anything but who is where.

/** The refusal for text written in a visit that is no longer the seat's. */
export const VISIT_ENDED =
  'That message was written in an earlier visit and was not sent.';
/** The refusal for an id another occupant's message already has. */
export const HOUSE_ID_USED = 'That message could not be sent. Write it again.';

/**
 * The visit a seat's house message goes out on: the seat's current one,
 * which the frame must name. A frame that names another visit (a late
 * packet, a retry queued before the seat left and came back) is refused, so
 * nothing written for one audience lands in another. Call it after
 * `requireAccess(..., 'send', context)`, which has placed the seat inside
 * the house on this connection.
 */
export function sendingVisit(
  g: Game,
  actor: Actor,
  request: TextRequest,
): HouseVisit {
  const visit = g.online?.visits[actor.id];
  if (
    !visit ||
    houseChannel(visit.house) !== request.channel ||
    request.visit !== visit.id
  )
    throw new UserError(VISIT_ENDED);
  return visit;
}

/**
 * The visit on which one connection hears what `from` says in a house at
 * this moment, or undefined when it does not: the seat is elsewhere, its
 * visit belongs to another connection, its place is only held, or it has
 * blocked the author. `context` is that connection's, as the table states
 * it.
 */
export function hearingVisit(
  g: Game,
  listener: Actor,
  channel: string,
  from: string,
  context: CommsContext,
): HouseVisit | undefined {
  if (!channelAccess(g, listener, channel, context).receive) return undefined;
  if (
    context.blocks?.some(
      (block) => block.viewer === listener.id && block.player === from,
    )
  )
    return undefined;
  return g.online!.visits[listener.id];
}

/** Ids remembered for one visit before the oldest are dropped. */
const REMEMBERED = 200;

/**
 * What the table remembers about house text, in memory only and never the
 * words: the ids each current visit has sent, so a retry is acknowledged
 * without being passed on twice, and the time of the last message, so each
 * one is later than the one before. It is gone when the table sleeps, and
 * nothing is lost with it: a retry then goes out as the message it is.
 */
export class HouseRelay {
  /** Visit id to the ids sent on it, each with the time it went out. */
  private sent = new Map<string, Map<string, number>>();
  private last = 0;

  /** A time for the next message, later than every one before it. */
  next(now: number): number {
    this.last = Math.max(now, this.last + 1);
    return this.last;
  }

  /** Forget the visits that have ended. */
  settle(g: Game) {
    const current = new Set(
      Object.values(g.online?.visits ?? {}).map((visit) => visit.id),
    );
    for (const visit of this.sent.keys())
      if (!current.has(visit)) this.sent.delete(visit);
  }

  /** When this visit sent this id, if it did. */
  sentAt(visit: string, id: string): number | undefined {
    return this.sent.get(visit)?.get(id);
  }

  /** Another visit to the same house has sent this id. */
  taken(g: Game, visit: HouseVisit, id: string): boolean {
    return Object.values(g.online?.visits ?? {}).some(
      (other) =>
        other.id !== visit.id &&
        other.house === visit.house &&
        this.sent.get(other.id)?.has(id),
    );
  }

  remember(visit: string, id: string, at: number) {
    const ids = this.sent.get(visit) ?? new Map<string, number>();
    ids.set(id, at);
    if (ids.size > REMEMBERED) ids.delete(ids.keys().next().value!);
    this.sent.set(visit, ids);
  }
}
