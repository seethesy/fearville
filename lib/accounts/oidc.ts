import { UserError } from '../http/response.ts';
import {
  createRemoteJWKSet,
  jwtVerify,
  SignJWT,
  importPKCS8,
  CompactEncrypt,
  compactDecrypt,
  base64url,
  type JWTVerifyGetKey,
} from 'jose';
export { challenge, random } from './pkce.ts';
export type Provider = 'google' | 'apple';
export function providerName(value: unknown): Provider {
  if (value !== 'google' && value !== 'apple')
    throw new UserError('Choose Google or Apple.');
  return value;
}
const keysets = {
  google: createRemoteJWKSet(
    new URL('https://www.googleapis.com/oauth2/v3/certs'),
  ),
  apple: createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys')),
};
export async function validateIdentity(
  token: string,
  provider: Provider,
  audience: string,
  nonce: string,
  keys: JWTVerifyGetKey = keysets[provider],
) {
  const { payload } = await jwtVerify(token, keys, {
    issuer:
      provider === 'google'
        ? ['https://accounts.google.com', 'accounts.google.com']
        : 'https://appleid.apple.com',
    audience,
    algorithms: ['RS256'],
    requiredClaims: ['sub', 'exp', 'iat', 'nonce'],
    maxTokenAge: '10m',
    clockTolerance: 15,
  });
  if (payload.nonce !== nonce || !payload.sub)
    throw new UserError('The sign-in response did not match this request.');
  if (
    payload.email &&
    payload.email_verified !== true &&
    payload.email_verified !== 'true'
  )
    throw new UserError('Your provider has not verified this email.');
  return {
    verified:
      payload.email_verified === true || payload.email_verified === 'true',
    subject: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : '',
    name: typeof payload.name === 'string' ? payload.name : '',
  };
}
const TOKENS = {
  google: 'https://oauth2.googleapis.com/token',
  apple: 'https://appleid.apple.com/auth/token',
};
/** Exchanges an authorization code for the provider's tokens. */
export async function exchangeCode(
  provider: Provider,
  form: Record<string, string>,
) {
  const response = await fetch(TOKENS[provider], {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', ...form }),
    signal: AbortSignal.timeout(10000),
  });
  const tokens = (await response.json()) as {
    id_token?: string;
    refresh_token?: string;
  };
  if (!response.ok || !tokens.id_token)
    throw new UserError(
      'Your provider could not complete sign-in. Please start again.',
    );
  return { id_token: tokens.id_token, refresh_token: tokens.refresh_token };
}
export async function appleSecret(
  client: string,
  team: string,
  keyID: string,
  pem: string,
) {
  const key = await importPKCS8(pem.replace(/\\n/g, '\n'), 'ES256');
  return new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: keyID })
    .setIssuer(team)
    .setSubject(client)
    .setAudience('https://appleid.apple.com')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(key);
}
export async function encryptToken(token: string, key: string) {
  return new CompactEncrypt(new TextEncoder().encode(token))
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .encrypt(base64url.decode(key));
}
export async function decryptToken(token: string, key: string) {
  const { plaintext } = await compactDecrypt(token, base64url.decode(key));
  return new TextDecoder().decode(plaintext);
}
