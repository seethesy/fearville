import { authenticatedRead } from '@/lib/game/store';
import { json, errorResponse } from '@/lib/http';
import { view } from '@/lib/game/view';
import { povViewer } from '@/lib/game/pov';
export async function GET(r: Request) {
  try {
    const { game, actor, version } = await authenticatedRead(r);
    const params = new URL(r.url).searchParams;
    // The seat this credential may look through, as `/api/game` resolves it.
    const viewer = povViewer(game, actor, params.get('pov'));
    const recap = view(game, viewer, version, Date.now()).recaps.find(
      (entry) => entry.id === params.get('id'),
    );
    if (!recap)
      return json(
        { error: 'This recap is no longer available at your table.' },
        404,
      );
    return json({ recap });
  } catch (e) {
    return errorResponse(e, r);
  }
}
