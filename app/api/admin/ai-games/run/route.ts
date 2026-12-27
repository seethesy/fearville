import { requireAdmin } from '@/lib/admin/auth';
import { orderRun, runView } from '@/lib/ai-games/service';
import {
  checkOrigin,
  errorResponse,
  json,
  limited,
  UserError,
} from '@/lib/http';

/** A running AI game, with the events after `after` of game `game`. */
export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    const params = new URL(request.url).searchParams;
    return json(
      await runView(
        params.get('id') ?? '',
        Number(params.get('game')) || 0,
        Number(params.get('after')) || 0,
      ),
    );
  } catch (error) {
    return errorResponse(error, request);
  }
}
/** Pauses, resumes, stops or changes the speed. */
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const admin = await requireAdmin(request);
    await limited(request, 'ai-games:' + admin.id, 60);
    const raw = await request.text();
    if (raw.length > 1000) throw new UserError('Request is too large.');
    const body = (JSON.parse(raw) ?? {}) as Record<string, unknown>;
    return json(await orderRun(admin, String(body.id), body));
  } catch (error) {
    return errorResponse(error, request);
  }
}
