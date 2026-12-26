// When a player was last in the app, for their friends. Whoever hides being
// online is not recorded at all, so nothing is there to show when they turn
// it on again.
import { database } from '@/db';

/** An open page says so every 45 seconds; without that, a player is away. */
export const ONLINE_FOR = 90_000;

/** The player is in the app at this moment. */
export const markSeen = (account: string, now: number) =>
  database()
    .prepare(
      `INSERT INTO account_profiles(account,last_seen) VALUES (?1,?2)
       ON CONFLICT(account) DO UPDATE SET last_seen=?2
       WHERE account_profiles.online_visible=1`,
    )
    .bind(account, now);

/**
 * The player left: away at once, keeping the time they were last here. A time
 * that still counts as online moves back just far enough not to.
 */
export const markLeft = (account: string, now: number) =>
  database()
    .prepare(
      'UPDATE account_profiles SET last_seen=MIN(last_seen,?) WHERE account=?',
    )
    .bind(now - ONLINE_FOR, account);
