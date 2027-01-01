// Finishes a sign-in of the iPhone's own Apple sheet (lib/accounts/apple-app.ts).
// The session is the HttpOnly cookie alone, as in /api/accounts/exchange.
import { checkOrigin, errorResponse, json, limited } from '@/lib/http';
import { appleAppSignIn } from '@/lib/accounts/apple-app';
import {
  boundedText,
  CALLBACK_BODY_LIMIT,
  OAUTH_LIMIT,
  signInFailure,
} from '@/lib/accounts/callback-safety';
import {
  accountCookie,
  cookie,
  createAccountSession,
} from '@/lib/accounts/service';

export async function POST(r: Request) {
  try {
    checkOrigin(r);
    await limited(r, 'oauth', OAUTH_LIMIT);
    const body = JSON.parse(
      await boundedText(r, CALLBACK_BODY_LIMIT),
    ) as Record<string, unknown>;
    const { account, verifiedEmail } = await appleAppSignIn(r, body);
    return json({ ok: true }, 200, {
      'Set-Cookie': cookie(
        accountCookie,
        await createAccountSession(account, 'apple', verifiedEmail),
      ),
    });
  } catch (e) {
    return errorResponse(signInFailure(e), r);
  }
}
