// Signing in from a page. A browser goes to the provider and comes back
// signed in. The app shell cannot: Google refuses embedded web views, and a
// provider page opened in Safari returns to Safari. There the shell's own
// sign-in window returns a one-time code, which the page exchanges for the
// session cookie (docs/mobile-shell-decision.md, "Sign-in").
import { hasCapability, openSignIn } from '../native/bridge.ts';
import { challenge, random } from './pkce.ts';

const FAILED = 'Could not finish sign-in. Please try again.';

/**
 * `leaving`: a browser is on its way to the provider. `closed`: the player
 * closed the app's sign-in window. `signed-in`: the session cookie is set.
 */
export type SignInOutcome = 'leaving' | 'closed' | 'signed-in';

const post = (path: string, body: Record<string, unknown>) =>
  fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

/**
 * Signs in with a provider, or with `link` connects it to the signed-in
 * account. Throws an error whose message is shown to the player.
 */
export async function signIn(
  provider: 'google' | 'apple',
  link: boolean,
): Promise<SignInOutcome> {
  // Proves that the code is exchanged by the page that asked for it. It is
  // new for every attempt and exists only in this call: never store or log it.
  const verifier = hasCapability('auth') ? random() : null;
  const response = await post('/api/accounts/start', {
    provider,
    link,
    ...(verifier ? { nativeChallenge: await challenge(verifier) } : {}),
  });
  const data = (await response.json()) as { url?: string; error?: string };
  if (!response.ok || !data.url)
    throw Error(data.error || 'Could not start sign-in.');
  if (!verifier) {
    location.assign(data.url);
    return 'leaving';
  }
  const result = await openSignIn(data.url);
  if (result.status === 'closed') return 'closed';
  if (result.status === 'failed') throw Error(result.error || FAILED);
  const exchanged = await post('/api/accounts/exchange', {
    code: result.code,
    verifier,
  }).catch(() => null);
  if (!exchanged?.ok) {
    const refusal = (await exchanged?.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw Error(refusal?.error || FAILED);
  }
  return 'signed-in';
}
