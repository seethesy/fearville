// POST /api/reports — report a player profile, a chat message, a
// Storyteller rating comment, or something at an Online Play table.
//   { kind: 'player', handle, reason, note? }   signed-in account
//   { kind: 'chat', messageId, reason, note? }  seated player or Storyteller
//   { kind: 'rating', ref, reason, note? }      the rated Storyteller
//   { kind: 'square', transcript, messageId, reason, note? }
//       a seat: one Village Square message of the game in progress
//   { kind: 'square', game, messageId, reason, note? }
//       a signed-in account: one Village Square message of a finished game
//   { kind: 'house', frame, reason, note? }
//       a seat: one house message, as the `text` frame the seat received
//   { kind: 'conduct', player, reason, note? }
//       a seat: another seat's conduct at an Online Play table, no content
// reason: harassment | hate | sexual | spam | cheating | other
import { UserError } from '@/lib/http';
import { database } from '@/db';
import { authenticatedRead, authMember } from '@/lib/game/store';
import { json, errorResponse, checkOrigin, limited } from '@/lib/http';
import { accountAuth } from '@/lib/accounts/service';
import { reportChat, reportPlayer, reportRating } from '@/lib/social/reports';
import {
  fileOnlineReport,
  recapSquareEvidence,
  reportFields,
} from '@/lib/game/online/reports';
import { table } from '@/lib/game/table-client';

/** The largest request: a 1,000-character message, escaped, and a note. */
const LARGEST = 12_000;

export async function POST(r: Request) {
  try {
    checkOrigin(r);
    await limited(r, 'report', 10);
    const raw = await r.text();
    if (raw.length > LARGEST) throw new UserError('Request is too large.');
    const body = JSON.parse(raw) as Record<string, unknown>;
    const now = Date.now();
    const account = await accountAuth(r);
    if (body.kind === 'chat') {
      const { game, actor } = await authenticatedRead(r);
      return json(
        await reportChat(
          game,
          actor,
          account?.id ?? null,
          body.messageId,
          body.reason,
          body.note,
          now,
        ),
      );
    }
    // A finished game's Village Square, under the permission of its recap.
    if (body.kind === 'square' && body.game !== undefined) {
      if (!account)
        return json({ error: 'Sign in to report this message.' }, 401);
      const fields = reportFields(body);
      return json(
        await fileOnlineReport(
          database(),
          await recapSquareEvidence(
            database(),
            account.id,
            body.game,
            body.messageId,
          ),
          fields,
          now,
        ),
      );
    }
    // An Online Play table: the reporter is the authenticated seat, and the
    // table decides what that seat may report.
    if (
      body.kind === 'square' ||
      body.kind === 'house' ||
      body.kind === 'conduct'
    ) {
      const { actor, code } = await authMember(r);
      return json(
        await table(code).report(code, actor, {
          kind: body.kind,
          transcript: body.transcript,
          messageId: body.messageId,
          frame: body.frame,
          player: body.player,
          reason: body.reason,
          note: body.note,
        }),
      );
    }
    if (!account) return json({ error: 'Sign in to report a player.' }, 401);
    if (body.kind === 'player')
      return json(
        await reportPlayer(
          account.id,
          body.handle,
          body.reason,
          body.note,
          now,
        ),
      );
    if (body.kind === 'rating')
      return json(
        await reportRating(account.id, body.ref, body.reason, body.note, now),
      );
    throw new UserError('Choose what to report.');
  } catch (e) {
    return errorResponse(e, r);
  }
}
