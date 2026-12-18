import { authMember } from '@/lib/game/store';
import { errorResponse, json } from '@/lib/http';
import { SQUARE } from '@/lib/game/online';
import { table } from '@/lib/game/table-client';

/**
 * What was said in an Online Play conversation of the game in progress, one
 * page at a time, newest page first. The table decides whether this seat
 * may read it now.
 */
export async function GET(r: Request) {
  try {
    const { actor, code } = await authMember(r);
    const params = new URL(r.url).searchParams;
    return json(
      await table(code).textHistory(code, actor, {
        channel: params.get('channel') ?? SQUARE,
        transcript: params.get('transcript'),
        before: params.get('before'),
      }),
    );
  } catch (e) {
    return errorResponse(e, r);
  }
}
