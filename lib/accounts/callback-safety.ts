// Limits and error text for the OAuth sign-in routes. Imports only the
// shared response module, so unit tests load it directly.
import { UserError } from '../http/response.ts';

/**
 * Sign-in requests per client IP and minute, shared by `authorize` and the
 * provider callbacks. Counted before any `oauth_flows` write.
 */
export const OAUTH_LIMIT = 30;
/** Apple's form post: a code, an ID token, the state and a short user JSON. */
export const CALLBACK_BODY_LIMIT = 16 * 1024;
const GENERIC_FAILURE = 'Sign-in failed. Please start again.';
const IDENTITY_FAILURE =
  'Your provider identity could not be verified. Please start again.';
// `jose` codes for an ID token that fails verification: the provider's
// answer was wrong, not the server. Key-set fetch failures are faults.
const IDENTITY_CODES = new Set([
  'ERR_JWT_CLAIM_VALIDATION_FAILED',
  'ERR_JWT_EXPIRED',
  'ERR_JWT_INVALID',
  'ERR_JWS_INVALID',
  'ERR_JWS_SIGNATURE_VERIFICATION_FAILED',
  'ERR_JWKS_NO_MATCHING_KEY',
  'ERR_JWKS_MULTIPLE_MATCHING_KEYS',
]);

/** Reads a form body, refusing one over `limit` bytes before buffering it. */
export async function boundedText(r: Request, limit: number) {
  const tooLarge = () =>
    new UserError('The sign-in response is too large.', 413);
  if (Number(r.headers.get('content-length') ?? 0) > limit) throw tooLarge();
  if (!r.body) return '';
  const reader = r.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

/**
 * What a sign-in failed with: an ID token that fails verification becomes a
 * refusal with a fixed text, and everything else stays as it is.
 */
export function signInFailure(e: unknown) {
  const code = (e as { code?: unknown } | null)?.code;
  return typeof code === 'string' && IDENTITY_CODES.has(code)
    ? new UserError(IDENTITY_FAILURE)
    : e;
}

/**
 * The text a failed sign-in redirects with. Deliberate refusals keep their
 * message; an ID token that fails verification gets a fixed one; anything
 * else (a network, key-set, database or crypto fault) is logged and hidden.
 */
export function callbackFailure(thrown: unknown, where: string) {
  const e = signInFailure(thrown);
  if (e instanceof UserError || (e instanceof Error && e.name === 'UserError'))
    return e.message;
  console.error({
    event: 'server_error',
    requestId: crypto.randomUUID(),
    path: where,
    name: e instanceof Error ? e.name : typeof e,
    message: e instanceof Error ? e.message : undefined,
    stack: e instanceof Error ? e.stack : undefined,
  });
  return GENERIC_FAILURE;
}
