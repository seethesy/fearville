import { UserError } from '@/lib/http';
import { requireAdmin } from '@/lib/admin/auth';
import { puzzleTuningOverview, tunePuzzles } from '@/lib/admin/service/puzzles';
import { checkOrigin, errorResponse, json, limited } from '@/lib/http';

export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    return json(await puzzleTuningOverview());
  } catch (error) {
    return errorResponse(error, request);
  }
}
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const admin = await requireAdmin(request);
    await limited(request, 'puzzle-tuning:' + admin.id, 20);
    const raw = await request.text();
    if (raw.length > 12000) throw new UserError('Request is too large.');
    const body: unknown = JSON.parse(raw);
    if (!body || typeof body !== 'object' || Array.isArray(body))
      throw new UserError('Choose valid tuning settings.');
    return json(await tunePuzzles(admin, body as Record<string, unknown>));
  } catch (error) {
    return errorResponse(error, request);
  }
}
