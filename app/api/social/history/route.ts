import { json, errorResponse, UserError } from '@/lib/http';
import { accountAuth } from '@/lib/accounts/service';
import { recentGames } from '@/lib/social/stats';
import {
  accountByHandle,
  relations,
  relationStatus,
} from '@/lib/social/friends';
import { normalizeHandle } from '@/lib/social/derive';
import { canView, privacyFor } from '@/lib/social/privacy';

export async function GET(r: Request) {
  try {
    const me = await accountAuth(r);
    if (!me) return json({ error: 'Sign in to view match history.' }, 401);
    const query = new URL(r.url).searchParams;
    const handle = query.get('handle');
    let account = me.id;
    if (handle) {
      const target = await accountByHandle(normalizeHandle(handle));
      const relation =
        target &&
        (target.id === me.id
          ? 'self'
          : relationStatus(me.id, await relations(me.id, target.id)));
      // A block either way reads as no such player.
      if (!target || !relation || relation === 'unavailable')
        return json({ error: 'Player not found.' }, 404);
      if (!canView((await privacyFor(target.id)).history, relation))
        return json({ error: 'This match history is private.' }, 403);
      account = target.id;
    }
    const offset = Number(query.get('offset') ?? 0);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1_000_000)
      throw new UserError('Choose a valid history page.');
    const rows = await recentGames(account, {
      limit: 21,
      offset,
      ...(account === me.id && { ratingsAt: Date.now() }),
    });
    return json({
      games: rows.slice(0, 20),
      nextOffset: rows.length > 20 ? offset + 20 : null,
    });
  } catch (error) {
    return errorResponse(error, r);
  }
}
