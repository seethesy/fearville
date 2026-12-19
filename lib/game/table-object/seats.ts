import { UserError } from '../../http/response.ts';
import { allowlisted } from '../../admin/policy.ts';
import type { Actor } from '../types.ts';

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
  /** account_seats.account, null for a guest seat. */
  seat_account: string | null;
  /** accounts.id, null when the seat's account no longer exists. */
  account_id: string | null;
  role: string | null;
  banned: string | null;
  google_email: string | null;
  email: string | null;
  muted_until: number | null;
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
  'SELECT m.token_hash,m.player,m.host,m.expires,g.mode,s.account AS seat_account,a.id AS account_id,a.role,a.banned,a.google_email,a.email,a.muted_until FROM members m LEFT JOIN admin_table_grants g ON g.token=m.token_hash AND g.code=m.code LEFT JOIN account_seats s ON s.code=m.code AND s.player=m.player LEFT JOIN accounts a ON a.id=s.account WHERE m.code=?';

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
  if (
    !member ||
    member.player !== actor.id ||
    !!member.host !== actor.host ||
    !!actor.observer !== (member.mode === 'observe')
  )
    throw Error('AUTH');
  if (actor.observer || member.seat_account === null) return;
  if (member.account_id === null) throw Error('AUTH');
  if (member.banned !== null) throw Error('BANNED');
  if (
    member.role === 'admin' ||
    allowlisted(member.google_email || member.email || '', allowlist)
  )
    throw Error('ADMIN_GAMEPLAY');
  if (communication && member.muted_until && member.muted_until > now)
    throw new UserError('Communication is muted for this account.');
}

/** The per-socket check `broadcastMethod` runs before each push. */
export function pushAllowed(
  rows: SeatRow[],
  actor: Actor,
  now: number,
  allowlist: string,
) {
  const credentials = rows.filter((m) => m.token_hash === actor.credentialHash);
  return (
    credentials.length > 0 &&
    !credentials.some(
      (m) =>
        m.player !== actor.id ||
        !!m.host !== actor.host ||
        m.expires <= now ||
        m.banned !== null ||
        (m.role !== null && m.role !== 'player') ||
        allowlisted(m.google_email || m.email || '', allowlist),
    )
  );
}
