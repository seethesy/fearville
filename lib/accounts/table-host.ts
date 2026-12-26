import { database } from '@/db';
import { profileDefaults } from './profile';

/**
 * The picture of the account that runs a table, or null: a Storyteller has
 * none of their own at the table, and one with no account has none at all.
 */
export async function hostAvatar(code: string): Promise<string | null> {
  const host = await database()
    .prepare(
      "SELECT account FROM account_seats WHERE code=? AND player='host' AND host=1",
    )
    .bind(code)
    .first<{ account: string }>();
  return host ? (await profileDefaults(host.account)).avatar : null;
}
