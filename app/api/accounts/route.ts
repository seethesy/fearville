import { requirePlayerAccount } from '@/lib/admin/access';
import { database } from '@/db';
import { TABLE_LEFT, wasLeft } from '@/lib/game/closures';
import { table } from '@/lib/game/table-client';
import { deleteAccountData } from '@/lib/accounts/deletion';
import {
  json,
  errorResponse,
  checkOrigin,
  hash,
  tokenOf,
  cookieName,
  limitedBy,
  UserError,
} from '@/lib/http';
import {
  accountAuth,
  accountView,
  adminViewState,
  accountToken,
  accountCookie,
  cookie,
  attachSeat,
  revokeApple,
} from '@/lib/accounts/service';
import { random } from '@/lib/accounts/oidc';
import { markLeft } from '@/lib/accounts/presence';
import {
  savePreferences,
  saveProfile,
  saveRoleTipsPreference,
  saveSettings,
  saveSoundPreferences,
} from '@/lib/accounts/profile';
import { setHandle } from '@/lib/social/friends';
export async function GET(r: Request) {
  try {
    const adminView = await adminViewState(r);
    return json({
      ...(await accountView(r)),
      ...(adminView ? { adminView } : {}),
    });
  } catch (e) {
    return errorResponse(e, r);
  }
}
export async function POST(r: Request) {
  try {
    checkOrigin(r);
    // The signed-in account itself, also while an admin browses as another.
    const own = await accountAuth(r, true);
    if (!own) return json({ error: 'Sign in to access your account.' }, 401);
    // 60 account writes a minute per account.
    await limitedBy(own.id, 'account-write', 60);
    const raw = await r.text();
    if (raw.length > 24000) throw new UserError('Request is too large.');
    const body = JSON.parse(raw) as {
      action?: string;
      seat?: string;
      confirm?: string;
      handle?: string;
      settings?: unknown;
      [key: string]: unknown;
    };
    // Signing out ends a browsing admin's own session. Everything else acts
    // as the account in view, which refuses writes while an admin browses.
    const a = body.action === 'signout' ? own : await accountAuth(r);
    if (!a) return json({ error: 'Sign in to access your account.' }, 401);
    if (body.action !== 'signout') await requirePlayerAccount(a.id);
    const db = database();
    if (body.action === 'profile') {
      await saveProfile(a.id, body);
      return json(await accountView(r));
    }
    if (body.action === 'preferences') {
      await savePreferences(a.id, body.settings);
      return json(await accountView(r));
    }
    // One setting, or a few, by name. The whole object (`preferences`) and
    // `roleTips` stay for clients that send those.
    if (body.action === 'settings')
      return json({ settings: await saveSettings(a.id, body.settings) });
    if (body.action === 'sound')
      return json({ sound: await saveSoundPreferences(a.id, body.sound) });
    if (body.action === 'roleTips') {
      await saveRoleTipsPreference(a.id, body.enabled);
      return json(await accountView(r));
    }
    if (body.action === 'handle') {
      await setHandle(a.id, body.handle);
      return json(await accountView(r));
    }
    if (body.action === 'attach') {
      // Live tables cache their seats until notified.
      await Promise.allSettled(
        (await attachSeat(r, a.id)).map((code) => table(code).notify(code)),
      );
      return json(await accountView(r));
    }
    if (body.action === 'resume') {
      const seat = await db
        .prepare(
          'SELECT code,player,host FROM account_seats WHERE id=? AND account=?',
        )
        .bind(body.seat || '', a.id)
        .first<{ code: string; player: string; host: number }>();
      if (!seat)
        // A list shown before the table closed still has its seat, which is
        // named by the table's code and the player.
        throw new UserError(
          (await wasLeft(db, String(body.seat).split(':')[0], Date.now()))
            ? TABLE_LEFT.error
            : 'That seat is not saved to your account.',
        );
      const token = random();
      await db
        .prepare(
          'INSERT INTO members (token_hash,code,player,host,expires) VALUES (?,?,?,?,?)',
        )
        .bind(
          await hash(token),
          seat.code,
          seat.player,
          seat.host,
          Date.now() + 30 * 86400000,
        )
        .run();
      return json({ code: seat.code, token }, 200, {
        'Set-Cookie': cookie(cookieName, token),
      });
    }
    if (body.action === 'signout') {
      // One batch: the session, any admin view it holds and its table seat
      // end together, or none of them does.
      const sessionHash = await hash(accountToken(r));
      const seatToken = tokenOf(r);
      const results = await db.batch([
        markLeft(a.id, Date.now()),
        db
          .prepare('DELETE FROM account_sessions WHERE hash=?')
          .bind(sessionHash),
        db.prepare('DELETE FROM admin_views WHERE session=?').bind(sessionHash),
        ...(seatToken
          ? [
              db
                .prepare(
                  'DELETE FROM members WHERE token_hash=? RETURNING code,player',
                )
                .bind(await hash(seatToken)),
            ]
          : []),
      ]);
      const seat = (
        results[3]?.results as { code: string; player: string }[] | undefined
      )?.[0];
      // The live table caches its seats until notified.
      if (seat)
        await table(seat.code)
          .notify(seat.code, seat.player)
          .catch(() => {});
    } else if (body.action === 'delete') {
      if (body.confirm !== 'DELETE')
        throw new UserError('Type DELETE to confirm account deletion.');
      await revokeApple(a.id);
      const lobbies = (
        await db
          .prepare('SELECT DISTINCT code FROM account_seats WHERE account=?')
          .bind(a.id)
          .all<{ code: string }>()
      ).results;
      const changed = await deleteAccountData(db, a.id);
      await Promise.allSettled(
        [...new Set([...lobbies.map(({ code }) => code), ...changed])].map(
          (code) => table(code).notify(code),
        ),
      );
    } else throw new UserError('Unknown account action.');
    const headers = new Headers({
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    });
    headers.append('Set-Cookie', cookie(accountCookie, '', 0));
    headers.append('Set-Cookie', cookie(cookieName, '', 0));
    return new Response(JSON.stringify({ ok: true }), { headers });
  } catch (e) {
    return errorResponse(e, r);
  }
}
