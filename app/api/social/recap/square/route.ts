import { database } from '@/db';
import { accountAuth } from '@/lib/accounts/service';
import { errorResponse, json } from '@/lib/http';
import { recapSquarePage } from '@/lib/game/online/square-store';
import { textCursor } from '@/lib/game/online/text';

/**
 * The Village Square of a finished game, for an account that took part in
 * it: the same permission as the game's recap, one page at a time.
 */
export async function GET(r: Request) {
  try {
    const me = await accountAuth(r);
    if (!me) return json({ error: 'Sign in to view your game recaps.' }, 401);
    const params = new URL(r.url).searchParams;
    const page = await recapSquarePage(
      database(),
      me.id,
      params.get('id') ?? '',
      textCursor(params.get('before')),
    );
    if (!page)
      return json({ error: 'This recap is not in your game history.' }, 404);
    return json(page);
  } catch (error) {
    return errorResponse(error, r);
  }
}
