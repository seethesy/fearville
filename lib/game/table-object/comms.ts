import { logTableFault } from '../../http/response.ts';
import { endSessions, type CommsContext } from '../online.ts';
import type { Actor } from '../types';
import type { SeatCache } from './seats.ts';
import type { SocketSeat, TableContext } from './context.ts';

// Online Play at the table object: which live connection a request arrived
// on, and what the table's own records say about the account behind it.
// The engine decides access from these; a client never states them.

/** The connections open at the table now, without one that is closing. */
export function liveSessions(
  ctx: DurableObjectState,
  closing?: WebSocket,
): Set<string> {
  const live = new Set<string>();
  for (const socket of ctx.getWebSockets()) {
    if (socket === closing) continue;
    const session = (socket.deserializeAttachment() as SocketSeat | null)
      ?.session;
    if (session) live.add(session);
  }
  return live;
}

/** What the table knows about a request beyond its seat. */
export function commsContext(
  facts: SeatCache,
  actor: Actor,
  session: string | undefined,
  now: number,
): CommsContext {
  const account = facts.rows.find((r) => r.token_hash === actor.credentialHash);
  return {
    session,
    muted: !!account?.muted_until && account.muted_until > now,
    blocks: facts.blocks,
  };
}

/**
 * A connection closed, or the table woke without the connections it had:
 * end every visit, knock and place in voice whose connection is gone, and
 * hold each visit's place for its return. Never throws; the next action or alarm
 * settles whatever this could not.
 */
export function sessionsEndedMethod(
  this: TableContext,
  closing?: WebSocket,
): Promise<void> {
  return this.queue
    .run(async () => {
      const code = (this.meta ?? this.parts.load()?.meta)?.code;
      if (!code) return;
      const game = await this.current(code);
      // Only a visit, a knock or a place in voice belongs to a connection.
      if (
        !game.online ||
        (!Object.keys(game.online.visits).length &&
          !game.online.requests?.length &&
          !game.online.voice?.grants.length)
      )
        return;
      const next = structuredClone(game),
        now = Date.now();
      if (!endSessions(next, liveSessions(this.ctx, closing), now)) return;
      // Like a socket action: the table and its sockets first, D1 after.
      this.background = true;
      try {
        await this.commit(next, undefined, 'online', now);
      } finally {
        this.background = false;
      }
    })
    .catch((error) =>
      logTableFault(error, 'GameTable.sessionsEnded', this.meta?.code),
    );
}
