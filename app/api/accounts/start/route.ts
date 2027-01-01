import { UserError } from '@/lib/http';
import { database } from '@/db';
import {
  json,
  hash,
  errorResponse,
  checkOrigin,
  limited,
  tokenOf,
} from '@/lib/http';
import { random, providerName } from '@/lib/accounts/oidc';
import { enabled, siteOrigin, accountAuth } from '@/lib/accounts/service';
export async function POST(r: Request) {
  try {
    checkOrigin(r);
    await limited(r, 'oauth-start', 20);
    const body = (await r.json()) as {
      provider?: unknown;
      link?: boolean;
      nativeChallenge?: string;
      /** The iPhone's own Apple sheet finishes it (`/api/accounts/apple`). */
      appleSheet?: boolean;
    };
    const provider = providerName(body.provider);
    if (!enabled(provider))
      return json(
        {
          error: `${provider === 'google' ? 'Google' : 'Apple'} sign-in is not available yet. You can continue as a guest.`,
        },
        503,
      );
    const account = body.link ? await accountAuth(r) : null;
    if (account?.role === 'admin')
      throw new UserError('Admin accounts cannot link another provider.');
    if (body.link && !account)
      throw new UserError('Sign in before connecting another provider.');
    if (
      body.nativeChallenge &&
      !/^[A-Za-z0-9_-]{43}$/.test(body.nativeChallenge)
    )
      throw new UserError('Invalid device challenge.');
    if (body.appleSheet && provider !== 'apple')
      throw new UserError('Only Apple has its own sign-in sheet.');
    const ticket = random(),
      nonce = random();
    await database()
      .prepare(
        'INSERT INTO oauth_flows (hash,provider,verifier,nonce,account,member,native_challenge,launched,expires) VALUES (?,?,?,?,?,?,?,0,?)',
      )
      .bind(
        await hash(ticket),
        provider,
        random(),
        nonce,
        account?.id || null,
        tokenOf(r) ? await hash(tokenOf(r)) : null,
        body.nativeChallenge || null,
        Date.now() + 600000,
      )
      .run();
    if (body.appleSheet) return json({ ticket, nonce });
    return json({
      url: siteOrigin(r) + '/api/accounts/authorize?ticket=' + ticket,
    });
  } catch (e) {
    return errorResponse(e, r);
  }
}
