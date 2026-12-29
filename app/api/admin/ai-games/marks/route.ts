import { requireAdmin } from '@/lib/admin/auth';
import { MARKS_SIZE } from '@/lib/ai-games/marks';
import { loadMarks } from '@/lib/ai-games/service';
import {
  checkOrigin,
  errorResponse,
  json,
  limited,
  UserError,
} from '@/lib/http';

/** Loads a file of marks from a reader outside the app. */
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const admin = await requireAdmin(request);
    await limited(request, 'ai-games:' + admin.id, 20);
    const raw = await request.text();
    // The file is a string in it, whose quotes and lines are escaped.
    if (raw.length > 2 * MARKS_SIZE)
      throw new UserError(
        'The file is too large. Load at most 1 MB at a time.',
      );
    const body = (JSON.parse(raw) ?? {}) as Record<string, unknown>;
    return json(await loadMarks(admin, body));
  } catch (error) {
    return errorResponse(error, request);
  }
}
