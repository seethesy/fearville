import { UserError } from '../../http/response.ts';
import {
  noteOf,
  reasonOf,
  type ReportReason,
} from '../../social/report-fields.ts';
import type { Actor, Game } from '../types.ts';
import {
  participant,
  requireAccess,
  SQUARE,
  type CommsContext,
} from './access.ts';
import { verifyDelivery } from './proof.ts';
import { hiddenAuthorsSQL } from './square-store.ts';
import { textID, type TextDelivery } from './text.ts';

// Reports from an Online Play table. A report keeps one thing: the single
// message its reporter chose, or, for a report about conduct, no content at
// all. It lands in `player_reports`, which only moderators read. Nothing
// here reads a second message, counts messages or writes anywhere a player
// can read, and no refusal or log line repeats what was said.

/** The one refusal for a house message that cannot be reported, whatever the cause. */
export const REPORT_REFUSED = 'That message cannot be reported.';
/** A Village Square message this reader cannot report: gone, or hidden from them. */
export const REPORT_GONE = 'That message is no longer available.';
export const REPORT_OWN = 'You cannot report your own message.';

/** Everything a report from an Online Play table keeps beside why. */
export type OnlineEvidence = {
  kind: 'square' | 'house' | 'conduct';
  /** The table. */
  code: string;
  /** The game's conversation the report belongs to. */
  transcript: string;
  /** The reporter's seat. */
  reporter: string;
  /** The reported seat, and its name for a moderator. */
  target: string;
  targetName: string;
  /** The reported seat's account, where the evidence itself names one. */
  targetAccount?: string | null;
  /** The reporter's account, where the request itself proved one. */
  reporterAccount?: string;
  /** The one message. A report about conduct has none. */
  message?: { id: string; at: number; text: string; visit?: string };
};

function need(ok: unknown, message: string): asserts ok {
  if (!ok) throw new UserError(message);
}

/** How a moderator reads a seat's name. */
const seatName = (g: Game, seat: string) =>
  seat === 'host'
    ? `${g.hostName} (Storyteller)`
    : (g.players.find((p) => p.id === seat)?.name ?? '');

/**
 * A written report about a seat's conduct at an Online Play table: who,
 * and nothing that was said or heard. It needs no message and no microphone.
 */
export function conductEvidence(
  g: Game,
  actor: Actor,
  player: unknown,
): OnlineEvidence {
  need(g.online, 'Online Play is off at this table.');
  need(participant(g, actor), 'Only someone at this table can report here.');
  need(
    typeof player === 'string' &&
      (player === 'host' || g.players.some((p) => p.id === player)),
    'Choose who to report.',
  );
  need(player !== actor.id, 'You cannot report yourself.');
  return {
    kind: 'conduct',
    code: g.code,
    transcript: g.online.transcript,
    reporter: actor.id,
    target: player,
    targetName: seatName(g, player),
  };
}

/**
 * One house message, from the copy its reader hands back. A house keeps
 * nothing, so the copy is the only one there is: it counts only when this
 * table's proof shows the table delivered exactly this message, from this
 * author, to this seat, in the game in progress. The proof names the visit
 * the copy was delivered on, and that visit need not still be open: a
 * reader who chose the message before leaving still reports it. A changed
 * word, author, time or house, another seat's copy, a sender's own answer,
 * another table's or an earlier game's copy and anything made up all fail
 * the same way.
 */
export async function houseEvidence(
  g: Game,
  actor: Actor,
  delivered: unknown,
  key: string | null,
): Promise<OnlineEvidence> {
  const frame = (delivered ?? {}) as Partial<TextDelivery>;
  const m = (frame.message ?? {}) as Partial<TextDelivery['message']>;
  need(
    g.online &&
      participant(g, actor) &&
      key &&
      frame.transcript === g.online.transcript &&
      m.from !== actor.id &&
      (await verifyDelivery(key, delivered, actor.id)),
    REPORT_REFUSED,
  );
  return {
    kind: 'house',
    code: g.code,
    transcript: g.online.transcript,
    reporter: actor.id,
    target: m.from!,
    targetName: seatName(g, m.from!),
    message: { id: m.id!, at: m.at!, text: m.text!, visit: m.visit! },
  };
}

type SquareRow = {
  id: string;
  seat: string;
  account: string | null;
  text: string;
  at: number;
};

/**
 * One Village Square message of the game in progress, read from the
 * table's own record by its id. The reporter must be able to read the
 * Square now, and must not have blocked the author: a message a reader
 * never got answers like one that does not exist. Only that row is read.
 */
export async function squareEvidence(
  db: D1Database,
  g: Game,
  actor: Actor,
  request: { transcript?: unknown; messageId?: unknown },
  context: CommsContext = {},
): Promise<OnlineEvidence> {
  requireAccess(
    g,
    actor,
    { channel: SQUARE, transcript: request.transcript },
    'history',
    context,
  );
  need(textID(request.messageId), REPORT_GONE);
  const row = await db
    .prepare(
      'SELECT id,seat,account,text,at FROM square_messages WHERE transcript=? AND id=?',
    )
    .bind(g.online!.transcript, request.messageId)
    .first<SquareRow>();
  need(
    row &&
      !context.blocks?.some(
        (block) => block.viewer === actor.id && block.player === row.seat,
      ),
    REPORT_GONE,
  );
  need(row.seat !== actor.id, REPORT_OWN);
  return {
    kind: 'square',
    code: g.code,
    transcript: g.online!.transcript,
    reporter: actor.id,
    target: row.seat,
    targetName: seatName(g, row.seat),
    targetAccount: row.account,
    message: { id: row.id, at: row.at, text: row.text },
  };
}

/**
 * One Village Square message of a finished game, for an account that reads
 * that game's transcript under its recap: the game's Storyteller or one of
 * its seats. The same blocks apply as when the transcript is read.
 */
export async function recapSquareEvidence(
  db: D1Database,
  account: string,
  game: unknown,
  messageId: unknown,
): Promise<OnlineEvidence> {
  need(typeof game === 'string' && textID(messageId), REPORT_GONE);
  const recap = await db
    .prepare(
      "SELECT g.code,g.host_name,CASE WHEN json_valid(g.recap) THEN json_extract(g.recap,'$.square') END AS transcript,p.player FROM games g LEFT JOIN game_players p ON p.game=g.id AND p.account=? WHERE g.id=? AND (g.host_account=? OR p.account=?) LIMIT 1",
    )
    .bind(account, game, account, account)
    .first<{
      code: string;
      host_name: string;
      transcript: string | null;
      player: string | null;
    }>();
  need(recap && typeof recap.transcript === 'string', REPORT_GONE);
  const hidden = hiddenAuthorsSQL({ blockedBy: { account, game } });
  const row = await db
    .prepare(
      `SELECT id,seat,account,text,at FROM square_messages WHERE ${['transcript=?', 'id=?', ...hidden.where].join(' AND ')}`,
    )
    .bind(recap.transcript, messageId, ...hidden.bindings)
    .first<SquareRow>();
  need(row, REPORT_GONE);
  const me = recap.player ?? 'host';
  need(row.seat !== me, REPORT_OWN);
  const author =
    row.seat === 'host'
      ? await db
          .prepare(
            'SELECT host_name AS name,host_account AS account FROM games WHERE id=?',
          )
          .bind(game)
          .first<{ name: string; account: string | null }>()
      : await db
          .prepare(
            'SELECT name,account FROM game_players WHERE game=? AND player=?',
          )
          .bind(game, row.seat)
          .first<{ name: string; account: string | null }>();
  return {
    kind: 'square',
    code: recap.code,
    transcript: recap.transcript,
    reporter: me,
    reporterAccount: account,
    target: row.seat,
    targetName: author
      ? author.name + (row.seat === 'host' ? ' (Storyteller)' : '')
      : '',
    targetAccount: row.account ?? author?.account ?? null,
    message: { id: row.id, at: row.at, text: row.text },
  };
}

/** Why, and the optional note, as a request states them. */
export const reportFields = (body: { reason?: unknown; note?: unknown }) => ({
  reason: reasonOf(body.reason),
  note: noteOf(body.note),
});

/**
 * Keep a report. A seat is recorded as `code:seat`, as a guest has no
 * account; the accounts are those the evidence names, else the ones linked
 * to the two seats now. The same reporter reporting the same message again
 * keeps nothing new and answers `already`.
 */
export async function fileOnlineReport(
  db: D1Database,
  evidence: OnlineEvidence,
  fields: { reason: ReportReason; note: string },
  now: number,
): Promise<{ already: boolean }> {
  const seat = (id: string) => `${evidence.code}:${id}`;
  const linked = '(SELECT account FROM account_seats WHERE id=?)';
  const kept = await db
    .prepare(
      `INSERT INTO player_reports (id,kind,reason,note,reporter_account,reporter_seat,target_account,target_seat,target_name,code,transcript,message_id,message_at,visit,content,created) VALUES (?,?,?,?,COALESCE(?,${linked}),?,COALESCE(?,${linked}),?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`,
    )
    .bind(
      crypto.randomUUID(),
      evidence.kind,
      fields.reason,
      fields.note,
      evidence.reporterAccount ?? null,
      seat(evidence.reporter),
      seat(evidence.reporter),
      evidence.targetAccount ?? null,
      seat(evidence.target),
      seat(evidence.target),
      evidence.targetName.slice(0, 64),
      evidence.code,
      evidence.transcript,
      evidence.message?.id ?? null,
      evidence.message?.at ?? null,
      evidence.message?.visit ?? null,
      evidence.message?.text ?? '',
      now,
    )
    .run();
  return { already: kept.meta.changes === 0 };
}

/**
 * Statements for the batch that deletes an account: every report about a
 * seat the account holds or held loses the reported words, the seat, the
 * name, the note and the resolution, also where the seat was linked to
 * the account only after the report. Reports that name the account itself
 * are handled by the account's own statements. A table code is used again,
 * so an open table's reports are those made since it was created, and a
 * finished game's are those of its own transcript. They must run before
 * the batch unlinks those seats.
 */
export function reportedSeatStatements(
  db: D1Database,
  account: string,
  formerName: string,
) {
  const square =
    "CASE WHEN json_valid(g.recap) THEN json_extract(g.recap,'$.square') END";
  const blank =
    "UPDATE player_reports SET target_account=NULL,target_seat=NULL,target_name=?,content='',note='',resolution=NULL WHERE target_seat IS NOT NULL AND ";
  return [
    db
      .prepare(
        `${blank}EXISTS (SELECT 1 FROM account_seats a JOIN sessions s ON s.code=a.code WHERE a.account=? AND a.code || ':' || a.player=player_reports.target_seat AND player_reports.created>=s.created)`,
      )
      .bind(formerName, account),
    db
      .prepare(
        `${blank}EXISTS (SELECT 1 FROM game_players p JOIN games g ON g.id=p.game WHERE p.account=? AND g.code || ':' || p.player=player_reports.target_seat AND ${square}=player_reports.transcript)`,
      )
      .bind(formerName, account),
    db
      .prepare(
        `${blank}EXISTS (SELECT 1 FROM games g WHERE g.host_account=? AND g.code || ':host'=player_reports.target_seat AND ${square}=player_reports.transcript)`,
      )
      .bind(formerName, account),
  ];
}
