import { UserError } from '../http/response.ts';
import { database } from '@/db';
import { defaultPrivacy, type Privacy } from './privacy-options';
export { canView, type Privacy, type Visibility } from './privacy-options';
export async function privacyFor(account: string): Promise<Privacy> {
  const row = await database()
    .prepare(
      'SELECT stats_visibility AS stats,history_visibility AS history,friend_requests AS requests,game_invites AS invites FROM account_settings WHERE account=?',
    )
    .bind(account)
    .first<Privacy>();
  return row ?? { ...defaultPrivacy };
}
const CHOICES: { [K in keyof Privacy]: readonly Privacy[K][] } = {
  stats: ['public', 'friends', 'private'],
  history: ['public', 'friends', 'private'],
  requests: ['everyone', 'nobody'],
  invites: ['friends', 'nobody'],
};
/**
 * Save the choices a request names; the others stay as saved, whatever else
 * is saving at that moment. Turning invitations off withdraws waiting ones.
 */
export async function setPrivacy(
  account: string,
  value: unknown,
): Promise<Partial<Privacy>> {
  const named = Object.entries(CHOICES).flatMap(([key, choices]) => {
    const choice = (value as Record<string, unknown> | null)?.[key];
    if (choice === undefined) return [];
    if (!(choices as readonly unknown[]).includes(choice))
      throw new UserError('Choose valid privacy settings.');
    return [[key, choice]];
  });
  if (!named.length) throw new UserError('Choose valid privacy settings.');
  const p = Object.fromEntries(named) as Partial<Privacy>;
  const db = database();
  await db.batch([
    db
      .prepare(
        `INSERT INTO account_settings (account,stats_visibility,history_visibility,friend_requests,game_invites)
         VALUES (?1,coalesce(?2,?6),coalesce(?3,?7),coalesce(?4,?8),coalesce(?5,?9))
         ON CONFLICT(account) DO UPDATE SET
           stats_visibility=coalesce(?2,stats_visibility),
           history_visibility=coalesce(?3,history_visibility),
           friend_requests=coalesce(?4,friend_requests),
           game_invites=coalesce(?5,game_invites)`,
      )
      .bind(
        account,
        p.stats ?? null,
        p.history ?? null,
        p.requests ?? null,
        p.invites ?? null,
        defaultPrivacy.stats,
        defaultPrivacy.history,
        defaultPrivacy.requests,
        defaultPrivacy.invites,
      ),
    db
      .prepare(
        "UPDATE session_invites SET status='revoked' WHERE recipient=? AND status='pending' AND ?='nobody'",
      )
      .bind(account, p.invites ?? null),
  ]);
  return p;
}
