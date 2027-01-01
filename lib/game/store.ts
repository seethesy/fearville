import { UserError } from '../http/response.ts';
import { checkSeatAccount } from '@/lib/admin/access';
import { accountAuth, requirePlayerRequest } from '@/lib/accounts/service';
import { OBSERVER_READ_ONLY } from './pov';
import { database } from '@/db';
import { hash, tokenOf } from '@/lib/http';
import type { Actor, Command, Game } from './types';
import type { ScopedUpdate } from './scoped-update';
import { closureOf, type Closure } from './closures';
import { table } from './table-client';
import { isRated } from '@/lib/social/progression';
import {
  SESSION_COLUMNS,
  loadStored,
  prepareWrite,
  runWrite,
  saveIndependentParts,
  type SessionRow,
} from './part-store';
// Checked in the same SQLite write as the game change. Revocation cannot race
// a previously authenticated request into committing after a ban/host transfer.
const communicationGuard = `NOT EXISTS (SELECT 1 FROM members m JOIN account_seats seat ON seat.code=m.code AND seat.player=m.player JOIN accounts a ON a.id=seat.account WHERE m.token_hash=? AND a.muted_until>?)`;
const credentialGuard = `EXISTS (SELECT 1 FROM members m WHERE m.token_hash=? AND m.code=sessions.code AND m.expires>? AND NOT EXISTS (SELECT 1 FROM account_seats seat JOIN accounts a ON a.id=seat.account WHERE seat.code=m.code AND seat.player=m.player AND (a.role<>'player' OR a.banned IS NOT NULL)))`;

export async function authMember(
  r: Request,
): Promise<{ actor: Actor; code: string }> {
  const token = tokenOf(r);
  if (!token || token.length > 200) throw Error('AUTH');
  const member = await database()
    .prepare(
      'SELECT m.code, m.player, m.host, g.mode, g.admin FROM members m LEFT JOIN admin_table_grants g ON g.token = m.token_hash AND g.code = m.code WHERE m.token_hash = ? AND m.expires > ?',
    )
    .bind(await hash(token), Date.now())
    .first<{
      code: string;
      player: string;
      host: number;
      mode: string | null;
      admin: string | null;
    }>();
  if (!member) throw Error('AUTH');
  // Admin table credentials work only with that admin's own valid
  // session. Everyone else keeps the player-only rule.
  const observer = member.mode === 'observe';
  if (member.mode) {
    const admin = await accountAuth(r, true);
    if (admin?.role !== 'admin' || admin.id !== member.admin)
      throw Error('AUTH');
    if (observer && r.method !== 'GET' && r.method !== 'HEAD')
      throw new UserError(OBSERVER_READ_ONLY);
  } else {
    await requirePlayerRequest(r);
    await checkSeatAccount(member.code, member.player);
  }
  return {
    actor: {
      id: member.player,
      host: !!member.host,
      credentialHash: await hash(token),
      ...(observer ? { observer: true } : {}),
    },
    code: member.code,
  };
}
export async function auth(
  r: Request,
): Promise<{ actor: Actor; code: string }> {
  const { actor, code } = await authMember(r);
  if (actor.observer) throw new UserError(OBSERVER_READ_ONLY);
  const { game } = await read(code);
  if (
    !actor.host &&
    !game.players.some((p) => p.id === actor.id && !p.departed)
  )
    throw Error('AUTH');
  return { actor, code };
}
/**
 * Why the table of the credential that `auth` refused is gone, or null when
 * it was not closed. Never throws: the refusal itself is the answer then.
 */
export async function closedSeat(r: Request): Promise<Closure | null> {
  const token = tokenOf(r);
  if (!token || token.length > 200) return null;
  try {
    return await closureOf(database(), await hash(token), Date.now());
  } catch {
    return null;
  }
}
export async function authenticatedRead(r: Request) {
  const { actor, code } = await authMember(r);
  const { game, version, created } = await table(code).read(code, actor);
  return { actor, code, game, version, created };
}
export async function read(code: string) {
  return table(code).read(code);
}
export async function readD1(code: string) {
  const row = await database()
    .prepare(`SELECT ${SESSION_COLUMNS} FROM sessions s WHERE s.code = ?`)
    .bind(code)
    .first<SessionRow>();
  if (!row) throw new UserError('Session not found.');
  return converted(row);
}
// Older single-blob rows are split into parts the first time they load.
// If another request wins the race, that request converts it instead.
async function converted(row: SessionRow) {
  const { game, version, created, legacy } = loadStored(row);
  if (legacy && (await saveD1(game, version, false)))
    return { game, version: version + 1, created };
  return { game, version, created };
}
/** A seat credential whose revocation must reject a D1 write. */
export type WriteCredential = { hash: string; communication: boolean };
export async function saveD1(
  g: Game,
  version: number,
  syncRanked = true,
  credentials: WriteCredential[] = [],
  extra?: (guard: string, bindings: [string, string]) => D1PreparedStatement[],
  writeId?: string,
  nextVersion?: number,
) {
  const db = database();
  const now = Date.now();
  const write = prepareWrite(
    db,
    g,
    version,
    credentials
      .map(
        (c) =>
          ' AND ' +
          credentialGuard +
          (c.communication ? ' AND ' + communicationGuard : ''),
      )
      .join(''),
    credentials.flatMap((c) =>
      c.communication ? [c.hash, now, c.hash, now] : [c.hash, now],
    ),
    writeId,
    nextVersion,
  );
  // Puzzle moves cannot change ranked membership. Keep their CAS write small
  // instead of rebuilding locks for every seat on every move.
  const guard = write.guard;
  const lockStatements: D1PreparedStatement[] = [];
  if (syncRanked && (g.phase === 'lobby' || !g.ranked)) {
    lockStatements.push(
      db
        .prepare(`DELETE FROM ranked_seats WHERE code=? AND ${guard}`)
        .bind(g.code, ...write.guardBindings),
    );
  } else if (syncRanked && g.progression?.ranked) {
    for (const seat of g.progression.seats) {
      // Only seats whose Elo can change hold a rated-game lock.
      if (!seat.account || !isRated(seat)) continue;
      lockStatements.push(
        db
          .prepare(
            `INSERT INTO ranked_seats (account,code,game) SELECT ?,?,? WHERE ${guard} AND (?<>'ended' OR NOT EXISTS (SELECT 1 FROM games WHERE id=?)) ON CONFLICT(account) DO UPDATE SET game=excluded.game WHERE ranked_seats.code=excluded.code`,
          )
          .bind(
            seat.account,
            g.code,
            `${g.code}:${g.gameStartedAt}`,
            ...write.guardBindings,
            g.phase,
            `${g.code}:${g.gameStartedAt}`,
          ),
      );
      // A conflicting account must fail the entire batch, including the CAS.
      lockStatements.push(
        db
          .prepare(
            `INSERT INTO ranked_seats (account,code,game) SELECT ?,?,? WHERE ${guard} AND EXISTS (SELECT 1 FROM ranked_seats WHERE account=? AND code<>?)`,
          )
          .bind(
            seat.account,
            g.code,
            `${g.code}:${g.gameStartedAt}`,
            ...write.guardBindings,
            seat.account,
            g.code,
          ),
      );
    }
  }
  try {
    const results = await runWrite(
      db,
      write,
      [],
      [...lockStatements, ...(extra?.(write.guard, write.guardBindings) ?? [])],
    );
    return !!results && results[0].meta.changes === 1;
  } catch (error) {
    if (String(error).includes('ranked_seats.account'))
      throw new UserError(
        'A participant is already playing another ranked game. Finish that game first.',
      );
    throw error;
  }
}
export async function loadDecision(g: Game, command: Command) {
  if (command.action !== 'undo' && command.action !== 'rewind') return;
  const entry =
    command.action === 'undo'
      ? g.history.at(-1)
      : g.history.find((h) => h.id === command.history);
  if (!entry || entry.before) return;
  const row = await database()
    .prepare('SELECT state FROM session_snapshots WHERE code=? AND id=?')
    .bind(g.code, entry.id)
    .first<{ state: string }>();
  if (!row) throw new UserError('This saved decision is no longer available.');
  entry.before = row.state;
}
/** Save a chat message, notebook or vigil move as its own stored part. */
export async function saveIndependent(
  g: Game,
  update: ScopedUpdate,
  credentialHash?: string,
) {
  return saveIndependentParts(
    database(),
    g,
    update,
    credentialHash
      ? ' AND ' +
          credentialGuard +
          (update.append ? ' AND ' + communicationGuard : '')
      : '',
    credentialHash
      ? [
          credentialHash,
          Date.now(),
          ...(update.append ? [credentialHash, Date.now()] : []),
        ]
      : [],
  );
}
/**
 * At most 600 table actions a minute per player credential. Socket
 * actions and `POST /api/game` / `POST /api/rite` share one bucket; each
 * transport counts its own actions once. The table's Durable Object
 * counts them in memory (`ActionLimiter`), with no D1 write.
 */
export const TABLE_ACTION_LIMIT = 600;
/**
 * At most 120 of those may mark messages as read. A page sends one for each
 * private conversation it opens and each message that arrives in it.
 */
export const READ_MARK_LIMIT = 120;
/** Requests to join or leave voice, for one seat in one minute. */
export const VOICE_LIMIT = 60;
export async function limitTableAction(actor: Actor, code: string) {
  if (!actor.credentialHash) throw Error('AUTH');
  await table(code).limitAction(actor);
}
