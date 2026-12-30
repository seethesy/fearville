import { requireAdmin } from '@/lib/admin/auth';
import { readFilters } from '@/lib/ai-games/filters';
import { downloadGame, downloadRecord } from '@/lib/ai-games/service';
import { errorResponse } from '@/lib/http';

/**
 * One game as a zip, or the whole record under the page's filters, without
 * what finished after `by`. With `questions`, the ones for a reader outside
 * the app are in it.
 */
export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    const params = new URL(request.url).searchParams;
    const game = params.get('game');
    const questions = params.has('questions');
    const body =
      game === null
        ? downloadRecord(
            readFilters(params),
            questions,
            Number(params.get('by')) || undefined,
          )
        : await downloadGame(Number(game), questions);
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
