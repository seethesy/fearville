import { database } from '@/db';
import {
  checkOrigin,
  errorResponse,
  json,
  limitedBy,
  UserError,
} from '@/lib/http';
import { player } from '@/lib/puzzles/owner';
import { idFrom } from '@/lib/puzzles/request';
import { savePuzzle, unsavePuzzle } from '@/lib/puzzles/saves';

// POST /api/puzzles/saves   { action: 'save', attempt }
//                            { action: 'remove', attempt } or { ..., save }

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const { owner, headers } = await player(request);
    if (!owner.account) return json({ error: 'Sign in to save puzzles.' }, 401);
    await limitedBy(owner.account, 'puzzle-saves', 60);
    const raw = await request.text();
    if (raw.length > 1000) throw new UserError('Request is too large.');
    const body = (JSON.parse(raw) ?? {}) as Record<string, unknown>;
    const db = database();
    if (body.action === 'save')
      await savePuzzle(db, owner.account, idFrom(body.attempt), Date.now());
    else if (body.action === 'remove')
      await unsavePuzzle(
        db,
        owner.account,
        body.save === undefined
          ? { attempt: idFrom(body.attempt) }
          : { save: idFrom(body.save) },
      );
    else throw new UserError('Unknown puzzle action.');
    return json({ saved: body.action === 'save' }, 200, headers);
  } catch (error) {
    return errorResponse(error, request);
  }
}
