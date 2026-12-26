import { UserError } from '../http/response.ts';
import { database } from '@/db';
import {
  DEFAULT_AVATAR,
  normalizeAvatar,
  validAvatar,
} from '@/lib/game/avatars';
import { validDeathEffect } from '@/lib/game/cosmetics';
import {
  defaultPreferences,
  normalizePreferences,
  normalizeSound,
  type Preferences,
  type ProfileDefaults,
} from './preferences';

export async function profileDefaults(
  account: string,
  fallbackName = '',
): Promise<ProfileDefaults> {
  const row = await database()
    .prepare(
      'SELECT lobby_name AS lobbyName,avatar,death_effect AS deathEffect,settings FROM account_profiles WHERE account=?',
    )
    .bind(account)
    .first<{
      lobbyName: string;
      avatar: string;
      deathEffect: string;
      settings: string;
    }>();
  return row
    ? {
        ...row,
        // Retired presets read as their mapped avatar and color.
        avatar: normalizeAvatar(row.avatar) ?? DEFAULT_AVATAR,
        deathEffect: validDeathEffect(row.deathEffect)
          ? row.deathEffect
          : 'spirit',
        lobbyName: row.lobbyName || fallbackName,
        settings: normalizePreferences(JSON.parse(row.settings)),
      }
    : {
        lobbyName: fallbackName,
        avatar: DEFAULT_AVATAR,
        deathEffect: 'spirit',
        settings: { ...defaultPreferences },
      };
}
export async function saveProfile(
  account: string,
  value: Record<string, unknown>,
) {
  const name =
    typeof value.lobbyName === 'string' ? value.lobbyName.trim() : '';
  if (!name || name.length > 32)
    throw new UserError('Use a lobby name between 1 and 32 characters.');
  if (!validAvatar(value.avatar)) throw new UserError('Choose a valid avatar.');
  // Death animations were removed. A `deathEffect` from an older
  // client is ignored and the stored column keeps its value.
  await database()
    .prepare(
      'INSERT INTO account_profiles(account,lobby_name,avatar) VALUES (?,?,?) ON CONFLICT(account) DO UPDATE SET lobby_name=excluded.lobby_name,avatar=excluded.avatar',
    )
    .bind(account, name, normalizeAvatar(value.avatar)!)
    .run();
  return profileDefaults(account);
}
export async function savePreferences(account: string, value: unknown) {
  const settings = normalizePreferences(value);
  await database()
    .prepare(
      'INSERT INTO account_profiles(account,settings,online_visible) VALUES (?,?,?) ON CONFLICT(account) DO UPDATE SET settings=excluded.settings,online_visible=excluded.online_visible',
    )
    .bind(account, JSON.stringify(settings), Number(settings.showOnline))
    .run();
  return settings;
}

/**
 * Merge a few settings onto the saved ones, in one statement: a read and a
 * write apart could undo another save that landed between them.
 */
async function mergePreferences(account: string, part: Partial<Preferences>) {
  await database()
    .prepare(
      'INSERT INTO account_profiles(account,settings) VALUES (?1,?2) ON CONFLICT(account) DO UPDATE SET settings=json_patch(account_profiles.settings,?2)',
    )
    .bind(account, JSON.stringify(part))
    .run();
}

export async function saveRoleTipsPreference(
  account: string,
  enabled: unknown,
) {
  if (typeof enabled !== 'boolean')
    throw new UserError('Choose a valid tips setting.');
  await mergePreferences(account, { showTips: enabled });
}

/** Save the volumes and mutes alone; the other settings stay as saved. */
export async function saveSoundPreferences(account: string, value: unknown) {
  const sound = normalizeSound(value);
  await mergePreferences(account, sound);
  return sound;
}
