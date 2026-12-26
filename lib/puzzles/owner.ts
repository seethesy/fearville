import { database } from '@/db';
import { accountAuth } from '@/lib/accounts/service';
import { hash, readCookie } from '@/lib/http';
import { claimAttempts, GUEST_MS, type Owner } from './attempts';

/** Names a browser that plays without an account; nothing else uses it. */
const GUEST_COOKIE = 'ct_puzzles';

const cookie = (request: Request, value: string, seconds: number) =>
  `${GUEST_COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=/api/puzzles; Max-Age=${seconds}${new URL(request.url).protocol === 'https:' ? '; Secure' : ''}`;
async function guestOf(request: Request) {
  const token = readCookie(request, GUEST_COOKIE);
  return /^[\w-]{36}$/.test(token) ? hash(token) : null;
}

/** Who is reading: the account, or this browser. `guest` is the browser. */
export async function reader(request: Request) {
  const [account, guest] = await Promise.all([
    accountAuth(request),
    guestOf(request),
  ]);
  const owner: Owner = account
    ? { account: account.id, guest: null }
    : { account: null, guest };
  return { owner, guest };
}

/**
 * Who is playing. What the browser played as a guest moves to the account
 * first, and a browser without a name gets one: `headers` go on the answer.
 * With `renew` the browser's name lasts a full year again.
 */
export async function player(request: Request, renew = false) {
  const { owner, guest } = await reader(request);
  if (owner.account) {
    if (guest) await claimAttempts(database(), owner.account, guest);
    return {
      owner,
      headers: guest ? { 'Set-Cookie': cookie(request, '', 0) } : undefined,
    };
  }
  if (guest)
    return {
      owner,
      headers: renew
        ? {
            'Set-Cookie': cookie(
              request,
              readCookie(request, GUEST_COOKIE),
              GUEST_MS / 1000,
            ),
          }
        : undefined,
    };
  const token = crypto.randomUUID();
  return {
    owner: { account: null, guest: await hash(token) },
    headers: { 'Set-Cookie': cookie(request, token, GUEST_MS / 1000) },
  };
}
/** The one string that names the player, for a rate limit. */
export const ownerKey = (owner: Owner) => owner.account ?? owner.guest ?? '';
