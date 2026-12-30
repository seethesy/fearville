import { requireAdmin } from '@/lib/admin/auth';
import { allTemplates, changeTemplate } from '@/lib/ai-games/more-service';
import {
  checkOrigin,
  errorResponse,
  json,
  limited,
  UserError,
} from '@/lib/http';

/** Every template there is, the same for every admin. */
export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    return json(await allTemplates());
  } catch (error) {
    return errorResponse(error, request);
  }
}
/** Saves, renames, updates or deletes one. */
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const admin = await requireAdmin(request);
    await limited(request, 'ai-games:' + admin.id, 60);
    const raw = await request.text();
    if (raw.length > 12_000) throw new UserError('Request is too large.');
    const body = (JSON.parse(raw) ?? {}) as Record<string, unknown>;
    return json(await changeTemplate(admin, body));
  } catch (error) {
    return errorResponse(error, request);
  }
}
