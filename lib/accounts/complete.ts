// The last step every sign-in shares, whichever way the provider's answer came
// (the web callback, or the iPhone's own Apple sheet): from a verified
// provider identity to the Fearville account it signs in.
import { UserError } from '../http/response.ts';
import { readFlags } from '../flags/flags';
import { enabled } from '../flags/catalog';
import { removalPlan } from '@/lib/admin/lobbies';
import { table } from '@/lib/game/table-client';
import { allowlisted } from '@/lib/admin/policy';
import { adminAllowlist } from '@/lib/admin/access';
import { database } from '@/db';
import { random, encryptToken, type Provider } from './oidc';
import { attachMember, config } from './service';

type Finish = {
  provider: Provider;
  /** What the provider proved (`validateIdentity`). */
  identity: { subject: string; email: string; verified: boolean };
  /** The name a new account starts with. */
  name: string;
  /** The signed-in account this provider is being connected to. */
  link: string | null;
  /** The hash of the guest seat to attach to the account. */
  member: string | null;
  /**
   * Apple's refresh token, kept so that deleting the account can revoke it.
   * Each belongs to the client it was issued to: `refresh_token` to the
   * Services ID of the web sign-in, `app_refresh_token` to the iPhone app.
   */
  refresh?: { column: 'refresh_token' | 'app_refresh_token'; token: string };
};

/**
 * Finds, creates or connects the account of a verified identity. Returns it
 * with the email its session may act as admin with. Throws a `UserError` that
 * says why the sign-in is refused.
 */
export async function finishSignIn({
  provider,
  identity,
  name,
  link,
  member,
  refresh,
}: Finish) {
  const elevated =
    provider === 'google' &&
    identity.verified &&
    allowlisted(identity.email, adminAllowlist());
  if (elevated && link)
    throw new UserError(
      'Sign out before signing in to the dedicated admin account.',
    );
  const identityKey = provider + ':' + identity.subject;
  const db = database();
  let existing = await db
    .prepare('SELECT account FROM identities WHERE id=?')
    .bind(identityKey)
    .first<{ account: string }>();
  if (link && existing && existing.account !== link)
    throw new UserError(
      'That provider is already connected to another Fearville account. Accounts are not merged automatically.',
    );
  if (
    link &&
    !(await db.prepare('SELECT id FROM accounts WHERE id=?').bind(link).first())
  )
    throw new UserError('Your account no longer exists.');
  if (link) {
    const linked = await db
      .prepare('SELECT role FROM accounts WHERE id=?')
      .bind(link)
      .first<{ role: string }>();
    if (linked?.role === 'admin')
      throw new UserError('Admin accounts cannot link another provider.');
  }
  const accountID = link || existing?.account || random();
  const encrypted = refresh
    ? await encryptToken(refresh.token, config('AUTH_ENCRYPTION_KEY'))
    : null;
  if (!existing) {
    // New accounts can be paused; existing sign-ins still work.
    if (!enabled(await readFlags(), 'signups'))
      throw new UserError(
        'New sign-ups are paused right now. Try again later.',
      );
    await db.batch([
      db
        .prepare(
          'INSERT INTO accounts (id,name,email,created) SELECT ?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM identities WHERE id=?) ON CONFLICT(id) DO NOTHING',
        )
        .bind(
          accountID,
          (name || 'Player').slice(0, 64),
          identity.email.slice(0, 254),
          Date.now(),
          identityKey,
        ),
      db
        .prepare(
          'INSERT INTO identities (id,account,provider) SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM accounts WHERE id=?) ON CONFLICT(id) DO NOTHING',
        )
        .bind(identityKey, accountID, provider, accountID),
    ]);
    existing = await db
      .prepare('SELECT account FROM identities WHERE id=?')
      .bind(identityKey)
      .first<{ account: string }>();
  }
  if (!existing)
    throw new UserError('Could not create your account. Try again.');
  if (link && existing.account !== link)
    throw new UserError('That provider belongs to another account.');
  if (refresh)
    await db
      .prepare(`UPDATE identities SET ${refresh.column}=? WHERE id=?`)
      .bind(encrypted, identityKey)
      .run();
  const account = await db
    .prepare('SELECT role,banned FROM accounts WHERE id=?')
    .bind(existing.account)
    .first<{ role: string; banned: string | null }>();
  if (account?.banned !== null) throw new UserError('This account is banned.');
  if (account?.role === 'admin' && !elevated)
    throw new UserError('Admin access requires allowlisted Google sign-in.');
  if (elevated) await promote(existing.account, identity.email);
  else if (member)
    // Live tables cache their seats until notified.
    await Promise.allSettled(
      (await attachMember(member, existing.account)).map((code) =>
        table(code).notify(code),
      ),
    );
  return {
    account: existing.account,
    verifiedEmail: identity.verified ? identity.email.toLowerCase() : '',
  };
}

/**
 * Makes the allowlisted Google account the admin: its sessions, seats and
 * everything else a player has are removed.
 */
async function promote(account: string, email: string) {
  const db = database();
  // First promotion invalidates old player/provider sessions and saved credentials.
  const removal = await removalPlan(account);
  await db.batch([
    ...removal.statements,
    db.prepare('DELETE FROM admin_assertions'),
    db
      .prepare(
        "UPDATE accounts SET role='admin',google_email=?,admin_revision=admin_revision+1 WHERE id=?",
      )
      .bind(email.toLowerCase(), account),
    db.prepare('DELETE FROM account_sessions WHERE account=?').bind(account),
    db.prepare('DELETE FROM native_codes WHERE account=?').bind(account),
    db
      .prepare(
        'DELETE FROM members WHERE EXISTS (SELECT 1 FROM account_seats a WHERE a.account=? AND a.code=members.code AND a.player=members.player)',
      )
      .bind(account),
    db
      .prepare('DELETE FROM friendships WHERE requester=? OR addressee=?')
      .bind(account, account),
    db
      .prepare('DELETE FROM session_invites WHERE sender=? OR recipient=?')
      .bind(account, account),
    db.prepare('DELETE FROM admin_progression WHERE account=?').bind(account),
    db.prepare('DELETE FROM account_items WHERE account=?').bind(account),
    db
      .prepare('UPDATE game_players SET account=NULL WHERE account=?')
      .bind(account),
    db
      .prepare('UPDATE games SET host_account=NULL WHERE host_account=?')
      .bind(account),
  ]);
  // Live tables cache their seats until notified.
  await Promise.allSettled(
    removal.changed.map((code) => table(code).notify(code)),
  );
}
