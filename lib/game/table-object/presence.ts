import type { TableStorage } from '../object-storage.ts';
import type { Game } from '../types.ts';
import type { SocketSeat, TableContext } from './context.ts';

// Who has the table open now, and since when nobody has. A page that is open
// holds a socket, or asks over HTTP every 30 seconds while it has none
// (`FALLBACK_POLL_MS`). An admin who watches is not at the table and never
// counts, and neither does anything the table does by itself: a timer, a turn
// of the AI Storyteller, a write that follows.

/** A lobby, or a table whose game is over, goes this long after the last page. */
export const LEFT_IDLE = 30 * 60 * 1000;
/** A game in progress waits longer: a dinner break with every phone locked. */
export const LEFT_GAME = 3 * 60 * 60 * 1000;
/**
 * A page that asked less than this long ago is still there: it asks again
 * sooner. It is also how far the kept mark may lag behind the last request,
 * so pages without a socket cost one write in this time, however many they are.
 */
export const ASKED_LATELY = 45_000;
/**
 * How often a table that is open looks again. A page that closes says so at
 * once; only a restart of the object can end a connection without a word.
 */
export const LOOK_AGAIN = 5 * 60 * 1000;

/**
 * When a table that was left at `left` is deleted. A game that ends while
 * nobody is there keeps the half hour from its end, within its three hours.
 */
export function goneAt(
  game: Pick<Game, 'phase' | 'gameEndedAt'>,
  left: number,
): number {
  if (game.phase === 'lobby') return left + LEFT_IDLE;
  if (game.phase !== 'ended') return left + LEFT_GAME;
  return Math.min(
    left + LEFT_GAME,
    Math.max(left, game.gameEndedAt ?? 0) + LEFT_IDLE,
  );
}

type Mark = {
  /** The last moment somebody is known to have had the table open. */
  at: number;
  /** A page was connected then, so it was open from then on, until noted. */
  held: boolean;
};

/**
 * The table's mark of who was last there, in a table of its own in the
 * object's storage: reading the game changes nothing of it, no view or D1 row
 * holds the mark, and it goes when the object's storage is deleted. It is
 * written when the first page connects, when the last one goes and at most
 * once in `ASKED_LATELY` for pages that ask over HTTP.
 */
export class Presence {
  private storage: TableStorage;
  private mark?: Mark | null;
  // Exact, and lost when the object leaves memory: the kept mark is near it.
  private asked = new Map<string, number>();
  private last = 0;
  constructor(storage: TableStorage) {
    this.storage = storage;
  }
  private kept(): Mark | null {
    if (this.mark !== undefined) return this.mark;
    const known =
      this.storage.sql
        .exec(
          'SELECT name FROM sqlite_master WHERE type=? AND name=?',
          'table',
          'presence',
        )
        .toArray().length > 0;
    const row = known
      ? this.storage.sql
          .exec<{ at: number; held: number }>(
            'SELECT at,held FROM presence WHERE id=1',
          )
          .toArray()[0]
      : undefined;
    return (this.mark = row ? { at: row.at, held: !!row.held } : null);
  }
  private keep(mark: Mark): Mark {
    this.storage.transactionSync(() => {
      this.storage.sql.exec(
        'CREATE TABLE IF NOT EXISTS presence (id INTEGER PRIMARY KEY CHECK(id=1), at INTEGER NOT NULL, held INTEGER NOT NULL)',
      );
      this.storage.sql.exec(
        'INSERT INTO presence(id,at,held) VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET at=excluded.at,held=excluded.held',
        mark.at,
        Number(mark.held),
      );
    });
    return (this.mark = mark);
  }
  /** Whether the mark says that a page is connected. */
  held(): boolean {
    return !!this.kept()?.held;
  }
  /**
   * Since when nobody has the table open, or null while a page is connected.
   * When that is not known (a table without a mark, or connections that a
   * restart ended without a word) it counts from `now`: never too early.
   */
  left(connected: boolean, now: number): number | null {
    const kept = this.kept();
    if (connected) {
      if (!kept?.held) this.keep({ at: now, held: true });
      return null;
    }
    const mark =
      !kept || kept.held ? this.keep({ at: now, held: false }) : kept;
    return Math.max(mark.at, this.last);
  }
  /**
   * A page without a socket asked for the table, from a seat that may not
   * have been given yet. Returns whether the table had a mark, and so has an
   * alarm for its countdown.
   */
  ask(now: number, seat?: string): boolean {
    if (seat) this.asked.set(seat, now);
    this.last = now;
    const kept = this.kept();
    if (kept && !kept.held && now - kept.at >= ASKED_LATELY)
      this.keep({ at: now, held: false });
    return !!kept;
  }
  askedLately(seat: string, now: number): boolean {
    return now - (this.asked.get(seat) ?? -Infinity) < ASKED_LATELY;
  }
}

/** `WebSocket.CLOSING`; from here on a connection is no page any more. */
const CLOSING = 2;

/** The seats with a connected page, without an admin's and one that closes. */
export function connectedSeats(
  ctx: Pick<DurableObjectState, 'getWebSockets'>,
  closing?: WebSocket,
): Set<string> {
  const seats = new Set<string>();
  for (const socket of ctx.getWebSockets()) {
    if (socket === closing || socket.readyState >= CLOSING) continue;
    const actor = (socket.deserializeAttachment() as SocketSeat | null)?.actor;
    if (actor && !actor.observer) seats.add(actor.id);
  }
  return seats;
}

/**
 * Whether a seat (`host` for the Storyteller) has the table open now, on any
 * device. A page that asks over HTTP is forgotten when the object leaves
 * memory, so the answer may then be no for up to 30 seconds.
 */
export const isHere = (
  t: Pick<TableContext, 'ctx' | 'presence'>,
  seat: string,
  now = Date.now(),
) => connectedSeats(t.ctx).has(seat) || t.presence.askedLately(seat, now);

/** When the table is deleted unless somebody opens it; null while it is open. */
export function leftUntil(
  t: Pick<TableContext, 'ctx' | 'presence' | 'game'>,
  now: number,
): number | null {
  const left = t.presence.left(connectedSeats(t.ctx).size > 0, now);
  return left === null ? null : goneAt(t.game!, left);
}

/** When the alarm next has to look who is there. */
export const presenceWake = (
  t: Pick<TableContext, 'ctx' | 'presence' | 'game'>,
  now: number,
) => leftUntil(t, now) ?? now + LOOK_AGAIN;
