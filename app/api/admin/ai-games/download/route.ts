import { requireAdmin } from '@/lib/admin/auth';
import {
  downloadGame,
  downloadRecord,
  readFilters,
} from '@/lib/ai-games/service';
import { errorResponse } from '@/lib/http';

/** One game as a zip, or the whole record under the page's filters. */
export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    const params = new URL(request.url).searchParams;
    const game = params.get('game');
    const body =
      game === null
        ? downloadRecord(readFilters(params))
        : await downloadGame(Number(game));
    const name =
      game === null
        ? 'fearville-ai-games'
        : `fearville-ai-game-${Number(game)}`;
    return new Response(body, {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${name}.zip"`,
        'Cache-Control': 'no-store, private',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return errorResponse(error, request);
  }
}
