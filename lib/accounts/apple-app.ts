// Sign in with Apple through the iPhone's own sheet. The app hands the page
// what Apple gave it: an identity token for the app's bundle ID and a one-time
// code. The page sends both here with the ticket of the attempt it started.
import { decodeJwt } from 'jose';
import { database } from '@/db';
import { hash, UserError } from '@/lib/http';
import { finishSignIn } from './complete';
import { exchangeCode, validateIdentity } from './oidc';
import { accountAuth, appleAppID, clientSecret } from './service';

const text = (value: unknown, limit: number) =>
  typeof value === 'string' && value.length <= limit ? value : '';

/**
 * Checks Apple's answer and returns the account it signs in. The ticket works
 * once, and only with an identity token that carries its nonce.
 */
export async function appleAppSignIn(
  r: Request,
  body: Record<string, unknown>,
) {
  const ticket = text(body.ticket, 43),
    token = text(body.identityToken, 8000),
    code = text(body.code, 2000);
  if (!/^[A-Za-z0-9_-]{43}$/.test(ticket) || !token || !code)
    throw new UserError('Invalid sign-in response.');
  const flow = await database()
    .prepare(
      "DELETE FROM oauth_flows WHERE hash=? AND provider='apple' AND launched=0 AND expires>? RETURNING nonce,account,member",
    )
    .bind(await hash(ticket), Date.now())
    .first<{ nonce: string; account: string | null; member: string | null }>();
  if (!flow)
    throw new UserError('This sign-in request expired or was already used.');
  if (flow.account && (await accountAuth(r))?.id !== flow.account)
    throw new UserError('Sign in before connecting another provider.');
  const client = appleAppID();
  const identity = await validateIdentity(token, 'apple', client, flow.nonce);
  // The code is what deleting the account revokes, so it must be this player's.
  const tokens = await exchangeCode('apple', {
    code,
    client_id: client,
    client_secret: await clientSecret('apple', client),
  });
  if (decodeJwt(tokens.id_token).sub !== identity.subject)
    throw new UserError('The sign-in response did not match this request.');
  return finishSignIn({
    provider: 'apple',
    identity,
    // Apple gives the name to the app alone, and only the first time.
    name: text(body.name, 200).trim(),
    link: flow.account,
    member: flow.member,
    refresh: tokens.refresh_token
      ? { column: 'app_refresh_token', token: tokens.refresh_token }
      : undefined,
  });
}
