// The iPhones that get notifications: one row for each sign-in that asked.
import { database } from '@/db';
import { requireThat } from '../http/response.ts';
import type { PushServer } from './apns.ts';

export type PushDevice = { token: string; known: PushServer | null };

/** Saves the phone of this sign-in. Apple can give the same phone a new token,
 * and a phone keeps its token when somebody else signs in on it. */
export async function saveDevice(
  account: string,
  session: string,
  value: unknown,
  now: number,
) {
  requireThat(
    typeof value === 'string' && /^[0-9a-f]{32,200}$/i.test(value),
    'This phone could not be registered. Try again.',
  );
  const db = database();
  await db.batch([
    db
      .prepare('DELETE FROM push_devices WHERE session=? AND token<>?')
      .bind(session, value),
    db
      .prepare(
        'INSERT INTO push_devices (token,account,session,updated) VALUES (?,?,?,?) ON CONFLICT(token) DO UPDATE SET account=excluded.account,session=excluded.session,updated=excluded.updated',
      )
      .bind(value, account, session, now),
  ]);
}

export async function forgetSession(session: string) {
  await database()
    .prepare('DELETE FROM push_devices WHERE session=?')
    .bind(session)
    .run();
}

// A sign-in that ran out keeps its row until the next clean-up.
const LIVE =
  'push_devices d JOIN account_sessions s ON s.hash=d.session AND s.expires>? JOIN accounts a ON a.id=d.account AND a.banned IS NULL';

/** The phones of a table's seated players, each with its player. */
export async function tableDevices(code: string, now: number) {
  return (
    await database()
      .prepare(
        `SELECT d.token,d.environment AS known,t.player FROM ${LIVE} JOIN account_seats t ON t.account=d.account WHERE t.code=? AND t.host=0`,
      )
      .bind(now, code)
      .all<PushDevice & { player: string }>()
  ).results;
}

export async function accountDevices(account: string, now: number) {
  return (
    await database()
      .prepare(
        `SELECT d.token,d.environment AS known FROM ${LIVE} WHERE d.account=?`,
      )
      .bind(now, account)
      .all<PushDevice>()
  ).results;
}

/** Remembers which of Apple's servers took the token. */
export async function rememberServer(token: string, server: PushServer) {
  await database()
    .prepare('UPDATE push_devices SET environment=? WHERE token=?')
    .bind(server, token)
    .run();
}

export async function forgetDevice(token: string) {
  await database()
    .prepare('DELETE FROM push_devices WHERE token=?')
    .bind(token)
    .run();
}
