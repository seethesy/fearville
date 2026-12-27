import { requireAdmin } from '@/lib/admin/auth';
import { deleteGame, gameLog } from '@/lib/ai-games/service';
import {
  checkOrigin,
  errorResponse,
  json,
  limited,
  UserError,
} from '@/lib/http';

/** A finished AI game: its row and its log. */
export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    const id = Number(new URL(request.url).searchParams.get('id'));
    return new Response(await gameLog(id), {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store, private',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return errorResponse(error, request);
  }
}
/** Deletes it for good. */
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const admin = await requireAdmin(request);
    await limited(request, 'ai-games:' + admin.id, 60);
    const raw = await request.text();
    if (raw.length > 1000) throw new UserError('Request is too large.');
    const body = (JSON.parse(raw) ?? {}) as Record<string, unknown>;
    if (body.action !== 'delete')
      throw new UserError('Choose what to do with this AI game.');
    return json(await deleteGame(admin, Number(body.id)));
  } catch (error) {
    return errorResponse(error, request);
  }
}
