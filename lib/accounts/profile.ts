import { UserError } from '../http/response.ts';
import { database } from '@/db';
import {
  DEFAULT_AVATAR,
  nextBackdrop,
  normalizeAvatar,
  readPicture,
  savedPicture,
  validAvatar,
} from '@/lib/game/avatars';
import { validDeathEffect } from '@/lib/game/cosmetics';
import {
  defaultPreferences,
  normalizePreferences,
  normalizeSettings,
  normalizeSound,
  type Preferences,
  type ProfileDefaults,
} from './preferences';

/**
 * What an account brings to a table. `fallbackName` stands in until a display
 * name is saved: the username, never the name of the Google or Apple account.
 */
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
        ...readPicture(row.avatar),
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
  const avatar = normalizeAvatar(value.avatar)!;
  const backdrop = nextBackdrop(
    value.backdrop,
    (await profileDefaults(account)).backdrop,
  );
  if (backdrop === null)
    throw new UserError('Choose one of the backgrounds shown.');
  // Death animations were removed. A `deathEffect` from an older
  // client is ignored and the stored column keeps its value.
  await database()
    .prepare(
      'INSERT INTO account_profiles(account,lobby_name,avatar) VALUES (?,?,?) ON CONFLICT(account) DO UPDATE SET lobby_name=excluded.lobby_name,avatar=excluded.avatar',
    )
    .bind(account, name, savedPicture({ avatar, backdrop }))
    .run();
  return profileDefaults(account);
}
/**
 * Merge settings onto the saved ones, in one statement: a read and a write
 * apart could undo another save that landed between them. Friends read whether
 * the player shows online from its own column, so this is the one place that
 * writes it. Hiding it also forgets when they were last here (`presence.ts`).
 */
async function mergePreferences(account: string, part: Partial<Preferences>) {
  await database()
    .prepare(
      `INSERT INTO account_profiles(account,settings,online_visible)
       VALUES (?1,?2,coalesce(json_extract(?2,'$.showOnline'),1))
       ON CONFLICT(account) DO UPDATE SET
         settings=json_patch(account_profiles.settings,?2),
         online_visible=coalesce(json_extract(?2,'$.showOnline'),account_profiles.online_visible),
         last_seen=CASE WHEN json_extract(?2,'$.showOnline')=0 THEN 0 ELSE account_profiles.last_seen END`,
    )
    .bind(account, JSON.stringify(part))
    .run();
}

/** Save the settings a request names; the others stay as saved. */
export async function saveSettings(account: string, value: unknown) {
  const settings = normalizeSettings(value);
  await mergePreferences(account, settings);
  return settings;
}

/** Save every setting: one a client leaves out goes back to its default. */
export async function savePreferences(account: string, value: unknown) {
  const settings = normalizePreferences(value);
  await mergePreferences(account, settings);
  return settings;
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
