import test from 'node:test';
import assert from 'node:assert/strict';
import {
  availableAvatar,
  AVATARS,
  AVATAR_COLORS,
} from '../lib/game/avatars.ts';
import {
  audibleVolume,
  defaultPreferences,
  normalizePreferences,
  normalizeSettings,
  normalizeSound,
  withMute,
  withVolume,
} from '../lib/accounts/preferences.ts';
void test('preset collisions keep the avatar on a free color without changing existing or saved choices', () => {
  const players = [
    { id: 'one', avatar: 'ghost' },
    { id: 'two', avatar: 'scarf:gold' },
  ];
  const before = structuredClone(players);
  // ghost is the retired preset for scarf:sea, which seat one already shows.
  const result = availableAvatar('scarf:sea', players);
  assert.match(result, /^scarf:/);
  assert.ok(!['scarf:sea', 'scarf:gold'].includes(result));
  assert.deepEqual(players, before);
  assert.equal(availableAvatar('witch:moss', players), 'witch:moss');
});
void test('photo defaults can repeat and a full preset pool fails explicitly', () => {
  const photo = 'data:image/jpeg;base64,/9j/AA==';
  assert.equal(availableAvatar(photo, [{ id: 'photo', avatar: photo }]), photo);
  const full = AVATARS.flatMap((a) =>
    AVATAR_COLORS.map((c) => ({ id: a.id + c.id, avatar: `${a.id}:${c.id}` })),
  );
  assert.throws(() => availableAvatar('scarf:sea', full), /No preset/);
  // Eight seats on one avatar: the joiner falls back to another free pair.
  const wizards = full.filter((p) => p.avatar.startsWith('wizard:'));
  assert.equal(availableAvatar('wizard:gold', wizards), 'horned:gold');
});
void test('preferences normalize partial input without accepting invalid volumes or booleans', () => {
  assert.deepEqual(normalizePreferences({}), defaultPreferences);
  assert.equal(normalizePreferences({ music: 12.7 }).music, 13);
  for (const value of [-1, 101, NaN, Infinity, '50'])
    assert.throws(() => normalizePreferences({ sfx: value }), /Volume/);
  assert.throws(
    () => normalizePreferences({ reducedMotion: 'false' }),
    /settings/,
  );
  assert.equal(normalizePreferences({ showOnline: false }).showOnline, false);
  assert.equal(defaultPreferences.showOnline, true);
  // Settings saved without it ask before a one-time ability.
  assert.equal(normalizePreferences({ showTips: false }).askOnce, true);
  assert.equal(normalizePreferences({ askOnce: false }).askOnce, false);
  assert.throws(() => normalizePreferences({ askOnce: 1 }), /settings/);
});
void test('a save of the volumes and mutes names only those, checked', () => {
  assert.deepEqual(
    normalizeSound({ music: 12.7, sfxMuted: true, reducedMotion: true }),
    { music: 13, sfxMuted: true },
  );
  assert.throws(() => normalizeSound({ music: 101 }), /Volume/);
  assert.throws(() => normalizeSound({ musicMuted: 1 }), /settings/);
  for (const value of [undefined, null, [], {}, { largerText: true }])
    assert.throws(() => normalizeSound(value), /settings/);
});
void test('a save of one setting names only that one, checked', () => {
  assert.deepEqual(normalizeSettings({ reducedMotion: true, theme: 'x' }), {
    reducedMotion: true,
  });
  assert.throws(() => normalizeSettings({ showOnline: 'no' }), /settings/);
  for (const value of [undefined, null, [], {}, { theme: 'x' }])
    assert.throws(() => normalizeSettings(value), /settings/);
});
void test('Music starts at 40 where nothing is saved, and a saved 0 stays 0', () => {
  assert.equal(defaultPreferences.music, 40);
  assert.equal(normalizePreferences({}).music, 40);
  assert.equal(normalizePreferences({ sfx: 20 }).music, 40);
  assert.equal(normalizePreferences({ music: 0 }).music, 0);
  // Settings saved without the mutes load unmuted.
  assert.equal(normalizePreferences({ music: 0 }).musicMuted, false);
  assert.equal(normalizePreferences({ sfx: 20 }).sfxMuted, false);
  const muted = withMute(normalizePreferences({ music: 55 }), 'music', true);
  assert.equal(normalizePreferences(muted).musicMuted, true);
  assert.equal(muted.music, 55);
  assert.equal(audibleVolume(muted, 'music'), 0);
  const moved = withVolume(muted, 'music', 30);
  assert.equal(audibleVolume(moved, 'music'), 30);
  assert.throws(() => normalizePreferences({ sfxMuted: 'yes' }), /settings/);
});
