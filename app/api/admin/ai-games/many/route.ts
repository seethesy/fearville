import { requireAdmin } from '@/lib/admin/auth';
import { readFilters } from '@/lib/ai-games/filters';
import { doMany, pickAll } from '@/lib/ai-games/service';
import {
  checkOrigin,
  errorResponse,
  json,
  limited,
  UserError,
} from '@/lib/http';

/** The numbers of every finished game the filters leave. */
export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    const params = new URL(request.url).searchParams;
    return json(await pickAll(readFilters(params)));
  } catch (error) {
    return errorResponse(error, request);
  }
}
/** Does one thing to all the games in the body, step by step. */
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const admin = await requireAdmin(request);
    await limited(request, 'ai-games-many:' + admin.id, 90);
    const raw = await request.text();
    if (raw.length > 500_000) throw new UserError('Request is too large.');
    return json(
      await doMany(admin, (JSON.parse(raw) ?? {}) as Record<string, unknown>),
    );
  } catch (error) {
    return errorResponse(error, request);
  }
}
