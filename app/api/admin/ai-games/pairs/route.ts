import { database } from '@/db';
import { requireAdmin } from '@/lib/admin/auth';
import { ANSWERS } from '@/lib/ai-games/pairs';
import { answerPair, pairAt, resultsOf } from '@/lib/ai-games/pairs-store';
import {
  checkOrigin,
  errorResponse,
  json,
  limited,
  UserError,
} from '@/lib/http';

/**
 * The next pair of games to compare, or the one at place `n`. With
 * `results`, what the answers say: `mine`, or those of `all` admins.
 */
export async function GET(request: Request) {
  try {
    const admin = await requireAdmin(request);
    const params = new URL(request.url).searchParams;
    const results = params.get('results');
    if (results)
      return json(
        await resultsOf(database(), results === 'all' ? undefined : admin.id),
      );
    const n = Number(params.get('n'));
    return json(await pairAt(database(), admin.id, n || undefined));
  } catch (error) {
    return errorResponse(error, request);
  }
}

/** Keeps an answer, and asks the next pair. */
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const admin = await requireAdmin(request);
    await limited(request, 'ai-games:' + admin.id, 60);
    const raw = await request.text();
    if (raw.length > 1000) throw new UserError('Request is too large.');
    const body = (JSON.parse(raw) ?? {}) as Record<string, unknown>;
    const answer = ANSWERS.find((a) => a === body.answer);
    const [n, first, second] = [body.n, body.first, body.second].map(Number);
    if (!answer) throw new UserError('Choose an answer.');
    if (![n, first, second].every(Number.isSafeInteger))
      throw new UserError('Open the pair again.');
    await answerPair(
      database(),
      admin.id,
      { n, first, second, answer },
      Date.now(),
    );
    return json(await pairAt(database(), admin.id));
  } catch (error) {
    return errorResponse(error, request);
  }
}
