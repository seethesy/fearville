// The iPhone app's notifications: it registers the phone of this sign-in, or
// takes it off the list again.
import { requirePlayerAccount } from '@/lib/admin/access';
import { accountAuth, accountToken } from '@/lib/accounts/service';
import {
  checkOrigin,
  errorResponse,
  hash,
  json,
  limitedBy,
  requireThat,
} from '@/lib/http';
import { forgetSession, saveDevice } from '@/lib/push/devices';
import { pushOn } from '@/lib/push/send';

export async function POST(r: Request) {
  try {
    checkOrigin(r);
    const account = await accountAuth(r, true);
    if (!account) return json({ error: 'Sign in to get notifications.' }, 401);
    await requirePlayerAccount(account.id);
    await limitedBy(account.id, 'push-device', 20);
    const text = await r.text();
    requireThat(text.length <= 1000, 'Request is too large.');
    const body = JSON.parse(text) as { action?: string; token?: unknown };
    const session = await hash(accountToken(r));
    if (body.action === 'forget') {
      await forgetSession(session);
      return json({ ok: true });
    }
    requireThat(body.action === 'register', 'Unknown notification action.');
    requireThat(await pushOn(), 'Notifications are paused right now.');
    await saveDevice(account.id, session, body.token, Date.now());
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e, r);
  }
}
