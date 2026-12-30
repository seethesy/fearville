import { requireAdmin } from '@/lib/admin/auth';
import { changeQueue } from '@/lib/ai-games/queue-service';
import {
  checkOrigin,
  errorResponse,
  json,
  limited,
  UserError,
} from '@/lib/http';

/** Changes how the queue is played, its order or what is in it. */
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const admin = await requireAdmin(request);
    await limited(request, 'ai-games:' + admin.id, 60);
    const raw = await request.text();
    if (raw.length > 1000) throw new UserError('Request is too large.');
    const body = (JSON.parse(raw) ?? {}) as Record<string, unknown>;
    return json(await changeQueue(admin, body));
  } catch (error) {
    return errorResponse(error, request);
  }
}
