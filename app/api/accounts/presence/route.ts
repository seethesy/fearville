import { markLeft, markSeen } from '@/lib/accounts/presence';
import { accountAuth } from '@/lib/accounts/service';
import { checkOrigin, errorResponse, json, limited } from '@/lib/http';
export async function POST(r: Request) {
  try {
    checkOrigin(r);
    // The admin's own session even while it browses as another viewer.
    const account = await accountAuth(r, true);
    if (!account) return json({ error: 'Sign in first.' }, 401);
    if (account.role === 'admin') return json({ ok: true });
    await limited(r, 'presence', 120);
    const body = (await r.json()) as { online?: boolean };
    const mark = body.online === false ? markLeft : markSeen;
    await mark(account.id, Date.now()).run();
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error, r);
  }
}
