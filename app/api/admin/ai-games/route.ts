import { requireAdmin } from '@/lib/admin/auth';
import { readFilters } from '@/lib/ai-games/filters';
import { addRun } from '@/lib/ai-games/queue-service';
import { aiRecord } from '@/lib/ai-games/service';
import {
  checkOrigin,
  errorResponse,
  json,
  limited,
  UserError,
} from '@/lib/http';

export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    const params = new URL(request.url).searchParams;
    const before = Number(params.get('before')) || undefined;
    return json(await aiRecord(readFilters(params), before));
  } catch (error) {
    return errorResponse(error, request);
  }
}
/** Adds AI games with the settings in the body to the queue. */
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const admin = await requireAdmin(request);
    await limited(request, 'ai-games:' + admin.id, 20);
    const raw = await request.text();
    if (raw.length > 12_000) throw new UserError('Request is too large.');
    return json(await addRun(admin, JSON.parse(raw)));
  } catch (error) {
    return errorResponse(error, request);
  }
}
