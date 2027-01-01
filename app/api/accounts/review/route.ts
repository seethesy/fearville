// App Review sign-in, staging only: 404 unless the staging Worker has both of
// its secrets (docs/staging-sign-in-setup.md#app-review-sign-in).
import { env } from 'cloudflare:workers';
import { database } from '@/db';
import {
  accountCookie,
  cookie,
  createAccountSession,
} from '@/lib/accounts/service';
import {
  REVIEW_ACCOUNT,
  reviewAccountStatements,
  reviewCredentialsMatch,
  reviewLoginConfig,
} from '@/lib/accounts/review-login';
import {
  checkOrigin,
  errorResponse,
  json,
  limited,
  requireThat,
} from '@/lib/http';

export async function POST(r: Request) {
  try {
    const config = reviewLoginConfig(env as unknown as Record<string, unknown>);
    if (!config) return json({ error: 'Not found.' }, 404);
    checkOrigin(r);
    await limited(r, 'review-login', 5);
    const raw = await r.text();
    requireThat(raw.length <= 1000, 'Request is too large.');
    const body = JSON.parse(raw) as { username?: unknown; password?: unknown };
    if (!(await reviewCredentialsMatch(config, body.username, body.password)))
      return json({ error: 'Incorrect username or password.' }, 401);
    const db = database();
    await db.batch(
      reviewAccountStatements(Date.now()).map((sql) => db.prepare(sql)),
    );
    return json({ ok: true }, 200, {
      'Set-Cookie': cookie(
        accountCookie,
        await createAccountSession(REVIEW_ACCOUNT, 'review'),
      ),
    });
  } catch (e) {
    return errorResponse(e, r);
  }
}
