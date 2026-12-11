// Credential readers shared by table and account routes. Imports nothing.

/** Cookie that holds a table member credential. */
export const cookieName = 'ct_session';

/** Lowercase hex SHA-256. Credentials are stored and compared as hashes. */
export async function hash(token: string) {
  const data = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(token),
  );
  return Array.from(new Uint8Array(data), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}

/** Value of cookie `name`, or `''`. */
export function readCookie(r: Request, name: string) {
  return (
    r.headers
      .get('cookie')
      ?.split(';')
      .map((x) => x.trim())
      .find((x) => x.startsWith(name + '='))
      ?.slice(name.length + 1) || ''
  );
}

/** Table member credential: `Authorization: Bearer` header, else the `ct_session` cookie. */
export function tokenOf(r: Request) {
  return (
    r.headers.get('authorization')?.replace(/^Bearer /, '') ||
    readCookie(r, cookieName)
  );
}
