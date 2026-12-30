import { requireAdmin } from '@/lib/admin/auth';
import { againOf } from '@/lib/ai-games/more-service';
import { errorResponse, json } from '@/lib/http';

/** What is kept of game `game` or of set `set`, to play it again. */
export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    const params = new URL(request.url).searchParams;
    return json(
      await againOf({
        game: Number(params.get('game')) || undefined,
        set: params.get('set') ?? undefined,
      }),
    );
  } catch (error) {
    return errorResponse(error, request);
  }
}
