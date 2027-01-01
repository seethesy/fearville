// Signing in from a page. A browser goes to the provider and comes back
// signed in. The app shell cannot: Google refuses embedded web views, and a
// provider page opened in Safari returns to Safari. There the shell's own
// sign-in window returns a one-time code, which the page exchanges for the
// session cookie (docs/mobile-shell-decision.md, "Sign-in"). Apple is asked
// through the iPhone's own sheet instead, where the app has it.
import { hasCapability, openAppleSheet, openSignIn } from '../native/bridge.ts';
import { challenge, random } from './pkce.ts';

const FAILED = 'Could not finish sign-in. Please try again.';

/**
 * `leaving`: a browser is on its way to the provider. `closed`: the player
 * closed the app's sign-in window or sheet. `signed-in`: the session cookie is set.
 */
export type SignInOutcome = 'leaving' | 'closed' | 'signed-in';

const post = (path: string, body: Record<string, unknown>) =>
  fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

/** Asks the server to begin an attempt, or throws the reason it refused. */
async function start(body: Record<string, unknown>) {
  const response = await post('/api/accounts/start', body);
  const data = (await response.json()) as Record<string, string | undefined>;
  if (!response.ok) throw Error(data.error || 'Could not start sign-in.');
  return data;
}

/** Sends the server what the app brought back; its answer sets the cookie. */
async function finish(
  path: string,
  body: Record<string, unknown>,
): Promise<'signed-in'> {
  const response = await post(path, body).catch(() => null);
  if (response?.ok) return 'signed-in';
  const refusal = (await response?.json().catch(() => null)) as {
    error?: string;
  } | null;
  throw Error(refusal?.error || FAILED);
}

async function signInWithAppleSheet(link: boolean): Promise<SignInOutcome> {
  const { ticket, nonce } = await start({
    provider: 'apple',
    link,
    appleSheet: true,
  });
  if (!ticket || !nonce) throw Error('Could not start sign-in.');
  const sheet = await openAppleSheet(nonce);
  if (sheet.status === 'closed') return 'closed';
  if (sheet.status === 'failed') throw Error(FAILED);
  const { identityToken, code, name } = sheet;
  return finish('/api/accounts/apple', { ticket, identityToken, code, name });
}

/**
 * Signs in with a provider, or with `link` connects it to the signed-in
 * account. Throws an error whose message is shown to the player.
 */
export async function signIn(
  provider: 'google' | 'apple',
  link: boolean,
): Promise<SignInOutcome> {
  if (provider === 'apple' && hasCapability('appleSheet'))
    return signInWithAppleSheet(link);
  // Proves that the code is exchanged by the page that asked for it. It is
  // new for every attempt and exists only in this call: never store or log it.
  const verifier = hasCapability('auth') ? random() : null;
  const { url } = await start({
    provider,
    link,
    ...(verifier ? { nativeChallenge: await challenge(verifier) } : {}),
  });
  if (!url) throw Error('Could not start sign-in.');
  if (!verifier) {
    location.assign(url);
    return 'leaving';
  }
  const result = await openSignIn(url);
  if (result.status === 'closed') return 'closed';
  if (result.status === 'failed') throw Error(result.error || FAILED);
  return finish('/api/accounts/exchange', { code: result.code, verifier });
}
