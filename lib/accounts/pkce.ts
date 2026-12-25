// Random secrets and PKCE challenges, computed the same way by the server
// (./oidc.ts) and by the page inside the app shell (./sign-in.ts).
import { encode } from 'jose/base64url';

/** The base64url SHA-256 of a verifier: always 43 characters. */
export async function challenge(value: string) {
  return encode(
    new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)),
    ),
  );
}
export function random() {
  return encode(crypto.getRandomValues(new Uint8Array(32)));
}
