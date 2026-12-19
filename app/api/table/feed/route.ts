import { UserError } from '@/lib/http';
import { authenticatedRead } from '@/lib/game/store';
import { json, errorResponse } from '@/lib/http';
import { feedPage, type FeedKind } from '@/lib/game/feed';
import { visibleGame } from '@/lib/game/visible-view';
import { povViewer } from '@/lib/game/pov';
export async function GET(r: Request) {
  try {
    const { actor, game, version } = await authenticatedRead(r);
    const params = new URL(r.url).searchParams;
    const kind = params.get('kind') as FeedKind;
    if (!['messages', 'log', 'history'].includes(kind))
      throw new UserError('Choose a feed.');
    // The seat this credential may look through, as `/api/game` resolves it.
    const viewer = povViewer(game, actor, params.get('pov'));
    return json({
      ...feedPage(
        await visibleGame(game, viewer.id),
        viewer,
        kind,
        params.get('before') || undefined,
      ),
      version,
      started: game.gameStartedAt,
    });
  } catch (e) {
    return errorResponse(e, r);
  }
}
