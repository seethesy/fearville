import { UserError } from '../../http/response.ts';
import { storedClaim, type PublicClaim } from './claims.ts';
import { TEXT_PAGE, type TextMessage, type TextPage } from './text.ts';

// The Village Square's own storage: `square_messages` in D1, one row per
// public message, keyed by the game's transcript. It is not game state: no
// row is ever read into a Game, a recap, a rewind snapshot or a log.

type Row = {
  seq: number;
  id: string;
  seat: string;
  text: string;
  claim: string | null;
  at: number;
};
const COLUMNS = 'seq,id,seat,text,claim,at';
const message = (row: Row): TextMessage => {
  const claim = storedClaim(row.claim);
  return {
    id: row.id,
    seq: row.seq,
    from: row.seat,
    text: row.text,
    at: row.at,
    ...(claim && { claim }),
  };
};

/** Thrown when a message id comes back with another author or other words. */
export const TEXT_ID_USED = 'That message was already sent with other words.';

/**
 * Keep one message. Sending the same id again with the same author and
 * words, or the same claim, keeps nothing new and returns the first copy
 * (`fresh: false`); the same id with anything else fails.
 */
export async function keepSquareText(
  db: D1Database,
  entry: {
    transcript: string;
    id: string;
    code: string;
    seat: string;
    /** The author's account; null for a guest. */
    account: string | null;
    text: string;
    /** What it claims, when it was made as a claim; `text` says it in words. */
    claim?: PublicClaim;
    at: number;
  },
): Promise<{ message: TextMessage; fresh: boolean }> {
  const claim = entry.claim ? JSON.stringify(entry.claim) : null;
  const [kept, read] = await db.batch<Row>([
    db
      .prepare(
        'INSERT INTO square_messages (transcript,id,code,seat,account,text,claim,at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(transcript,id) DO NOTHING',
      )
      .bind(
        entry.transcript,
        entry.id,
        entry.code,
        entry.seat,
        entry.account,
        entry.text,
        claim,
        entry.at,
      ),
    db
      .prepare(
        `SELECT ${COLUMNS} FROM square_messages WHERE transcript=? AND id=?`,
      )
      .bind(entry.transcript, entry.id),
  ]);
  const row = read.results[0];
  // The words of a claim name players, who may be renamed between two tries.
  if (
    !row ||
    row.seat !== entry.seat ||
    row.claim !== claim ||
    (!claim && row.text !== entry.text)
  )
    throw new UserError(TEXT_ID_USED);
  return { message: message(row), fresh: kept.meta.changes > 0 };
}

/**
 * The words of the claim a seat may still take back: its own, in this
 * transcript, not itself a taking back, and not taken back by any message
 * but `retry`, which is the one asking. Null when there is none.
 */
export async function openClaim(
  db: D1Database,
  ask: { transcript: string; seat: string; of: string; retry: string },
): Promise<string | null> {
  const row = await db
    .prepare(
      "SELECT m.text,m.claim FROM square_messages m WHERE m.transcript=? AND m.id=? AND m.seat=? AND m.claim IS NOT NULL AND NOT EXISTS (SELECT 1 FROM square_messages r WHERE r.transcript=m.transcript AND r.seat=m.seat AND r.id<>? AND r.claim IS NOT NULL AND json_extract(r.claim,'$.of')=m.id)",
    )
    .bind(ask.transcript, ask.of, ask.seat, ask.retry)
    .first<{ text: string; claim: string }>();
  const claim = storedClaim(row?.claim ?? null);
  return row && claim && claim.kind !== 'retract' ? row.text : null;
}

/** Whose text a reader does not get. Applied before a page is cut. */
export type TextFilter = {
  /** Seats the reader blocked, at a table that is still open. */
  seats?: readonly string[];
  /**
   * After play: the reader's account and the finished game, so the seats
   * and accounts that account blocked are left out.
   */
  blockedBy?: { account: string; game: string };
};

/**
 * The conditions that leave out the authors a reader does not get text
 * from, with their bindings, for a query over `square_messages`.
 */
export function hiddenAuthorsSQL(filter: TextFilter = {}): {
  where: string[];
  bindings: string[];
} {
  const where: string[] = [];
  const bindings: string[] = [];
  const seats = filter.seats ?? [];
  if (seats.length) {
    where.push(`seat NOT IN (${seats.map(() => '?').join(',')})`);
    bindings.push(...seats);
  }
  const blockedBy = filter.blockedBy;
  if (blockedBy) {
    const blocked =
      "SELECT addressee FROM friendships WHERE requester=? AND status='blocked'";
    where.push(
      `(account IS NULL OR account NOT IN (${blocked}))`,
      `seat NOT IN (SELECT player FROM game_players WHERE game=? AND account IN (${blocked}))`,
      `NOT (seat='host' AND EXISTS (SELECT 1 FROM games WHERE id=? AND host_account IN (${blocked})))`,
    );
    bindings.push(
      blockedBy.account,
      blockedBy.game,
      blockedBy.account,
      blockedBy.game,
      blockedBy.account,
    );
  }
  return { where, bindings };
}

/**
 * One page of a transcript, newest page first when `before` is unset,
 * each page oldest first. Hidden authors are left out before the page is
 * cut, so a page is always full while more remains and says nothing about
 * what was left out.
 */
export async function squarePage(
  db: D1Database,
  transcript: string,
  options: { before?: number; filter?: TextFilter; limit?: number } = {},
): Promise<TextPage> {
  const limit = options.limit ?? TEXT_PAGE;
  const where = ['transcript=?'];
  const bindings: (string | number)[] = [transcript];
  if (options.before !== undefined) {
    where.push('seq<?');
    bindings.push(options.before);
  }
  const hidden = hiddenAuthorsSQL(options.filter);
  where.push(...hidden.where);
  bindings.push(...hidden.bindings);
  const rows = (
    await db
      .prepare(
        `SELECT ${COLUMNS} FROM square_messages WHERE ${where.join(' AND ')} ORDER BY seq DESC LIMIT ?`,
      )
      .bind(...bindings, limit + 1)
      .all<Row>()
  ).results;
  const page = rows.slice(0, limit).reverse();
  return {
    items: page.map(message),
    before: rows.length > limit ? page[0].seq : null,
  };
}

/**
 * A finished game's Village Square for one account, under the permission
 * its recap has: the account was the Storyteller or held a seat in that
 * game. Returns null when the game is not in the account's history. A game
 * played in person, and a recap saved without a transcript, have no text.
 */
export async function recapSquarePage(
  db: D1Database,
  account: string,
  game: string,
  before?: number,
): Promise<(TextPage & { me: string }) | null> {
  const row = await db
    .prepare(
      "SELECT CASE WHEN json_valid(g.recap) THEN json_extract(g.recap,'$.square') END AS transcript,p.player FROM games g LEFT JOIN game_players p ON p.game=g.id AND p.account=? WHERE g.id=? AND (g.host_account=? OR p.account=?) LIMIT 1",
    )
    .bind(account, game, account, account)
    .first<{ transcript: string | null; player: string | null }>();
  if (!row) return null;
  const me = row.player ?? 'host';
  if (typeof row.transcript !== 'string' || !row.transcript)
    return { items: [], before: null, me };
  return {
    ...(await squarePage(db, row.transcript, {
      before,
      filter: { blockedBy: { account, game } },
    })),
    me,
  };
}

/**
 * Statements that remove everything an account said in any Village
 * Square, for the batch that deletes the account. Rows that name the
 * account also go with it by foreign key; the others cover a seat that was
 * linked to the account after it spoke, at an open table and in a finished
 * game. A table code is used again, and the Storyteller's seat has the same
 * id at every table, so the open table's rows are only those said since it
 * was created. They must run before the batch unlinks those seats.
 */
export function deleteAuthorStatements(db: D1Database, account: string) {
  const square =
    "CASE WHEN json_valid(g.recap) THEN json_extract(g.recap,'$.square') END";
  return [
    db.prepare('DELETE FROM square_messages WHERE account=?').bind(account),
    db
      .prepare(
        'DELETE FROM square_messages WHERE seq IN (SELECT m.seq FROM account_seats a JOIN sessions s ON s.code=a.code JOIN square_messages m ON m.code=a.code AND m.seat=a.player AND m.at>=s.created WHERE a.account=?)',
      )
      .bind(account),
    db
      .prepare(
        `DELETE FROM square_messages WHERE seq IN (SELECT m.seq FROM game_players p JOIN games g ON g.id=p.game JOIN square_messages m ON m.transcript=${square} AND m.seat=p.player WHERE p.account=?)`,
      )
      .bind(account),
    db
      .prepare(
        `DELETE FROM square_messages WHERE seq IN (SELECT m.seq FROM games g JOIN square_messages m ON m.transcript=${square} AND m.seat='host' WHERE g.host_account=?)`,
      )
      .bind(account),
  ];
}
