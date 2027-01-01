import { UserError } from '../http/response.ts';
import {
  boundedText,
  callbackFailure,
  CALLBACK_BODY_LIMIT,
  OAUTH_LIMIT,
} from './callback-safety.ts';
import { database } from '@/db';
import { errorResponse, hash, limited, readCookie } from '@/lib/http';
import { finishSignIn } from './complete';
import { exchangeCode, random, validateIdentity, type Provider } from './oidc';
import {
  accountCookie,
  cookie,
  clientID,
  clientSecret,
  callbackURL,
  siteOrigin,
  createAccountSession,
} from './service';
type Flow = {
  provider: Provider;
  verifier: string;
  nonce: string;
  browser: string;
  account: string | null;
  member: string | null;
  native_challenge: string | null;
};
export async function callback(r: Request, provider: Provider) {
  try {
    await limited(r, 'oauth', OAUTH_LIMIT);
  } catch (e) {
    return errorResponse(e, r);
  }
  let native = false;
  try {
    const params =
      r.method === 'POST'
        ? new URLSearchParams(await boundedText(r, CALLBACK_BODY_LIMIT))
        : new URL(r.url).searchParams;
    const state = params.get('state') || '';
    if (!/^[A-Za-z0-9_-]{43}$/.test(state))
      throw new UserError('Invalid sign-in response.');
    const browser = readCookie(r, 'ct_oauth');
    if (!browser)
      throw new UserError(
        'Sign-in cookie missing. Start again in the same browser.',
      );
    const flow = await database()
      .prepare(
        'DELETE FROM oauth_flows WHERE hash=? AND provider=? AND browser=? AND launched=1 AND expires>? RETURNING provider,verifier,nonce,browser,account,member,native_challenge',
      )
      .bind(await hash(state), provider, await hash(browser), Date.now())
      .first<Flow>();
    if (!flow)
      throw new UserError('This sign-in request expired or was already used.');
    native = !!flow.native_challenge;
    if (params.get('error'))
      throw new UserError('Sign-in was canceled or declined.');
    const code = params.get('code');
    if (!code) throw new UserError('No authorization code was returned.');
    const tokens = await exchangeCode(provider, {
      code,
      client_id: clientID(provider),
      client_secret: await clientSecret(provider),
      redirect_uri: callbackURL(provider, r),
      ...(provider === 'google' ? { code_verifier: flow.verifier } : {}),
    });
    const identity = await validateIdentity(
      tokens.id_token,
      provider,
      clientID(provider),
      flow.nonce,
    );
    let displayName = identity.name;
    if (provider === 'apple' && params.get('user')) {
      try {
        const user = JSON.parse(params.get('user')!) as {
          name?: { firstName?: string; lastName?: string };
        };
        displayName = [user.name?.firstName, user.name?.lastName]
          .filter((x) => typeof x === 'string')
          .join(' ');
      } catch {
        /* The name is optional display data, never identity. */
      }
    }
    const signedIn = await finishSignIn({
      provider,
      identity,
      name: displayName,
      link: flow.account,
      member: flow.member,
      refresh:
        provider === 'apple' && tokens.refresh_token
          ? { column: 'refresh_token', token: tokens.refresh_token }
          : undefined,
    });
    if (flow.native_challenge) {
      const code = random();
      await database()
        .prepare(
          'INSERT INTO native_codes (hash,account,challenge,expires,provider,verified_email) VALUES (?,?,?,?,?,?)',
        )
        .bind(
          await hash(code),
          signedIn.account,
          flow.native_challenge,
          Date.now() + 60000,
          provider,
          signedIn.verifiedEmail,
        )
        .run();
      return new Response(null, {
        status: 302,
        headers: {
          Location: 'fearville://signin?code=' + code,
          'Cache-Control': 'no-store',
          'Referrer-Policy': 'no-referrer',
          'Set-Cookie': cookie('ct_oauth', '', 0, true),
        },
      });
    }
    const accountToken = await createAccountSession(
      signedIn.account,
      provider,
      signedIn.verifiedEmail,
    );
    const headers = new Headers({
      Location: siteOrigin(r) + '/',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    });
    headers.append('Set-Cookie', cookie(accountCookie, accountToken));
    headers.append('Set-Cookie', cookie('ct_oauth', '', 0, true));
    return new Response(null, { status: 303, headers });
  } catch (e) {
    const safe = callbackFailure(e, new URL(r.url).pathname);
    return new Response(null, {
      status: 303,
      headers: {
        Location:
          (native
            ? 'fearville://signin?error='
            : siteOrigin(r) + '/account?error=') + encodeURIComponent(safe),
        'Cache-Control': 'no-store',
        'Set-Cookie': cookie('ct_oauth', '', 0, true),
      },
    });
  }
}
