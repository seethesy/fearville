import { UserError } from '../../http/response.ts';
import { allowlisted } from '../../admin/policy.ts';
import type { Actor, Game } from '../types.ts';
import type { SocketSeat, TableContext } from './context.ts';

/**
 * The table object keeps its seats' credentials, account
 * facts and chat blocks in memory, so an ordinary action or push needs no D1
 * read. The cache
 * is dropped by `notify(code)` whenever D1 changes outside the object (bans,
 * mutes, seat removal, sign-out, account deletion, blocks, admin revisions) and
 * reloaded on connect, `hello`, an unknown credential, or after
 * `SEAT_CACHE_MS` as a backstop for a missed notification.
 */
export const SEAT_CACHE_MS = 30_000;

export type SeatRow = {
  token_hash: string;
  player: string;
  host: number;
  expires: number;
  mode: string | null;
  /**
   * The admin account behind `mode`, while it is still an admin and not
   * banned; null otherwise, and for a credential no admin granted.
   */
  grantor: string | null;
  /** account_seats.account, null for a guest seat. */
  seat_account: string | null;
  /** accounts.id, null when the seat's account no longer exists. */
  account_id: string | null;
  role: string | null;
  banned: string | null;
  google_email: string | null;
  email: string | null;
  muted_until: number | null;
  /** The account is in the test of reading public claims; null when not. */
  tester: number | null;
};

/** `viewer` blocks `player`: the viewer's views hide that player's chat. */
export type BlockRow = { viewer: string; player: string };

export type SeatCache = {
  code: string;
  at: number;
  rows: SeatRow[];
  blocks: BlockRow[];
};

export const SEATS_SQL =
  "SELECT m.token_hash,m.player,m.host,m.expires,g.mode,ga.id AS grantor,s.account AS seat_account,a.id AS account_id,a.role,a.banned,a.google_email,a.email,a.muted_until,t.granted AS tester FROM members m LEFT JOIN admin_table_grants g ON g.token=m.token_hash AND g.code=m.code LEFT JOIN accounts ga ON ga.id=g.admin AND ga.role='admin' AND ga.banned IS NULL LEFT JOIN account_seats s ON s.code=m.code AND s.player=m.player LEFT JOIN accounts a ON a.id=s.account LEFT JOIN claim_testers t ON t.account=a.id WHERE m.code=?";

export const BLOCKS_SQL =
  "SELECT me.player AS viewer,b.player FROM account_seats me JOIN friendships f ON f.requester=me.account AND f.status='blocked' JOIN account_seats b ON b.account=f.addressee AND b.code=me.code WHERE me.code=?";

/** The players whose chat `viewer` has blocked (as `hiddenChatSenders`). */
export function hiddenSenders(blocks: BlockRow[], viewer: string) {
  return blocks.filter((b) => b.viewer === viewer).map((b) => b.player);
}

export function cacheFresh(
  cache: SeatCache | undefined,
  code: string,
  now: number,
): cache is SeatCache {
  return !!cache && cache.code === code && now - cache.at < SEAT_CACHE_MS;
}

/**
 * Why one credential row no longer lets `actor` in, or null while it does.
 * Every check on a seat goes through this, so an action, a connect and a
 * push agree on who holds a place at the table.
 */
function refusal(
  m: SeatRow,
  actor: Actor,
  now: number,
  allowlist: string,
): 'AUTH' | 'BANNED' | 'ADMIN_GAMEPLAY' | null {
  if (
    m.expires <= now ||
    m.player !== actor.id ||
    !!m.host !== actor.host ||
    !!actor.observer !== (m.mode === 'observe') ||
    // An admin's credential lasts only while that admin is one.
    (m.mode !== null && m.grantor === null)
  )
    return 'AUTH';
  if (actor.observer || m.seat_account === null) return null;
  if (m.account_id === null) return 'AUTH';
  if (m.banned !== null) return 'BANNED';
  if (
    (m.role !== null && m.role !== 'player') ||
    allowlisted(m.google_email || m.email || '', allowlist)
  )
    return 'ADMIN_GAMEPLAY';
  return null;
}

/**
 * The same checks `authenticateMethod` makes against D1
 * (members, admin grant, `checkSeatAccount`), applied to cached rows.
 * Throws the same errors.
 */
export function checkSeat(
  rows: SeatRow[],
  actor: Actor,
  now: number,
  allowlist: string,
  communication = false,
) {
  const member = rows.find(
    (r) => r.token_hash === actor.credentialHash && r.expires > now,
  );
  const refused = member ? refusal(member, actor, now, allowlist) : 'AUTH';
  if (refused) throw Error(refused);
  if (
    communication &&
    !actor.observer &&
    member!.muted_until &&
    member!.muted_until > now
  )
    throw new UserError('Communication is muted for this account.');
}

/**
 * The per-socket check before each push, and when D1 changed outside the
 * table: whether the socket's credential still passes `checkSeat`. A mute
 * stops chat, not the seat, so it is not part of this.
 */
export function pushAllowed(
  rows: SeatRow[],
  actor: Actor,
  now: number,
  allowlist: string,
) {
  const credentials = rows.filter((m) => m.token_hash === actor.credentialHash);
  return (
    credentials.length > 0 &&
    credentials.every((m) => refusal(m, actor, now, allowlist) === null)
  );
}

/** Whether a socket's credential and place at the table still stand. */
export function seated(
  rows: SeatRow[],
  actor: Actor,
  game: Game,
  now: number,
  allowlist: string,
) {
  return (
    pushAllowed(rows, actor, now, allowlist) &&
    (!!actor.observer ||
      // A table the server runs seats no Storyteller.
      (actor.host
        ? !game.automatic
        : game.players.some((p) => p.id === actor.id && !p.departed)))
  );
}

/**
 * Whether a credential is the organizer's own at a table the server runs:
 * it is a player's credential for the organizer's seat, and that seat still
 * belongs to the account the organizer's rights were given to. A seat
 * whose account is gone, or was never that account, organizes nothing.
 */
export function organizerCredential(
  rows: SeatRow[],
  actor: Actor,
  game: Game,
  now: number,
) {
  const table = game.automatic;
  return (
    !!table?.organizer &&
    !actor.host &&
    !actor.observer &&
    actor.id === table.organizer &&
    rows.some(
      (m) =>
        m.token_hash === actor.credentialHash &&
        m.expires > now &&
        m.player === table.organizer &&
        !m.host &&
        m.mode === null &&
        m.seat_account === table.account &&
        m.account_id === table.account,
    )
  );
}

/**
 * Close every socket whose credential or seat is gone, with 1008, against
 * seats read from D1 now. `notify` awaits this, so a ban, a removal, a
 * revoked observer or an unlinked account is out of the table by the time
 * the change that caused it is reported as done. The same rows then answer
 * the next action, which is how a mute stops chat at once.
 */
export async function closeRevokedMethod(
  this: Pick<TableContext, 'ctx' | 'game' | 'dropSeats' | 'tableFacts'>,
  code: string,
  allowlist: string,
): Promise<void> {
  if (!this.game) return;
  this.dropSeats();
  const facts = await this.tableFacts(code),
    now = Date.now();
  for (const socket of this.ctx.getWebSockets())
    try {
      const seat = socket.deserializeAttachment() as SocketSeat;
      if (!seated(facts.rows, seat.actor, this.game, now, allowlist))
        socket.close(1008, 'Session expired.');
    } catch {
      /* socket already closed */
    }
}
