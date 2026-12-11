// FEAR-44: four hand-drawn avatars, each on one of eight background colors.
// A preset is stored as `<avatar>:<color>` in the existing `avatar` fields;
// uploaded photos stay JPEG data URLs. No two seats share a preset combination.
export const AVATARS = [
  { id: 'wizard', name: 'Wizard', image: '/avatars/wizard.webp' },
  { id: 'horned', name: 'Horned hood', image: '/avatars/horned.webp' },
  { id: 'witch', name: 'Witch', image: '/avatars/witch.webp' },
  { id: 'scarf', name: 'Scarf hood', image: '/avatars/scarf.webp' },
] as const;

export const AVATAR_COLORS = [
  { id: 'gold', name: 'Gold', color: '#e6c76d' },
  { id: 'ember', name: 'Ember', color: '#efab81' },
  { id: 'rose', name: 'Rose', color: '#e8a5bb' },
  { id: 'lilac', name: 'Lilac', color: '#d6ace9' },
  { id: 'periwinkle', name: 'Periwinkle', color: '#9cacf2' },
  { id: 'sky', name: 'Sky', color: '#86c3ee' },
  { id: 'sea', name: 'Sea', color: '#72cbbf' },
  { id: 'moss', name: 'Moss', color: '#a6d27c' },
] as const;

export type AvatarId = (typeof AVATARS)[number]['id'];
export type AvatarColorId = (typeof AVATAR_COLORS)[number]['id'];

// The 20 retired presets (before FEAR-44). Each maps to one new avatar, five
// per avatar, on the nearest of the eight colors to its old color (CIELAB).
// `color` is the old color, kept so tests can check the nearest-color rule.
export const LEGACY_AVATARS = [
  { id: 'raven', color: '#9cacf2', avatar: 'scarf', background: 'periwinkle' },
  { id: 'ghost', color: '#b8dfd5', avatar: 'scarf', background: 'sea' },
  { id: 'moon', color: '#edcc87', avatar: 'witch', background: 'gold' },
  { id: 'cat', color: '#d6ace9', avatar: 'witch', background: 'lilac' },
  { id: 'skull', color: '#e5c6b5', avatar: 'horned', background: 'ember' },
  { id: 'flame', color: '#efab81', avatar: 'scarf', background: 'ember' },
  { id: 'rose', color: '#e8a5bb', avatar: 'witch', background: 'rose' },
  { id: 'eye', color: '#a8d3e8', avatar: 'scarf', background: 'sky' },
  { id: 'bat', color: '#a9a0e8', avatar: 'horned', background: 'periwinkle' },
  { id: 'spider', color: '#d3a5bb', avatar: 'horned', background: 'rose' },
  { id: 'wolf', color: '#b3becb', avatar: 'horned', background: 'sky' },
  { id: 'crown', color: '#e6c76d', avatar: 'wizard', background: 'gold' },
  { id: 'dagger', color: '#d7e0ec', avatar: 'witch', background: 'sky' },
  { id: 'lantern', color: '#efc693', avatar: 'scarf', background: 'ember' },
  { id: 'key', color: '#c6ae78', avatar: 'wizard', background: 'ember' },
  { id: 'book', color: '#c4b0eb', avatar: 'wizard', background: 'lilac' },
  { id: 'hourglass', color: '#a6d8d2', avatar: 'wizard', background: 'sea' },
  { id: 'gem', color: '#cda6fa', avatar: 'horned', background: 'lilac' },
  { id: 'mushroom', color: '#dfaaa0', avatar: 'wizard', background: 'rose' },
  { id: 'mask', color: '#e3c9b6', avatar: 'witch', background: 'ember' },
] as const satisfies readonly {
  id: string;
  color: string;
  avatar: AvatarId;
  background: AvatarColorId;
}[];

export const DEFAULT_AVATAR = 'scarf:sea';

export function presetAvatar(avatar: AvatarId, color: AvatarColorId) {
  return `${avatar}:${color}`;
}

/** The avatar and color of a preset value, or null for photos and unknown values. */
export function parsePreset(value: unknown) {
  if (typeof value !== 'string') return null;
  const legacy = LEGACY_AVATARS.find((a) => a.id === value);
  const parts = legacy ? [legacy.avatar, legacy.background] : value.split(':');
  const avatar = AVATARS.find((a) => a.id === parts[0]);
  const color = AVATAR_COLORS.find((c) => c.id === parts[1]);
  return avatar && color && parts.length === 2 ? { avatar, color } : null;
}

function isPhoto(value: unknown): value is string {
  // Only bounded raster data, never remote tracking URLs or active SVG content.
  return (
    typeof value === 'string' &&
    value.length <= 16000 &&
    /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(value)
  );
}

/** Current form of a stored avatar: retired presets become their mapped preset. */
export function normalizeAvatar(value: unknown): string | undefined {
  const preset = parsePreset(value);
  if (preset) return presetAvatar(preset.avatar.id, preset.color.id);
  return isPhoto(value) ? value : undefined;
}

export function isPresetAvatar(value: unknown) {
  return !!parsePreset(value);
}

type AvatarSeat = { id: string; avatar?: string };

// A free preset that keeps the avatar: the first free color, or failing that
// (eight seats already use this avatar) the first free combination.
function freePreset(preferred: string, used: ReadonlySet<string>) {
  if (!used.has(preferred)) return preferred;
  const preset = parsePreset(preferred)!;
  const sameAvatar = AVATAR_COLORS.map((c) =>
    presetAvatar(preset.avatar.id, c.id),
  ).find((value) => !used.has(value));
  if (sameAvatar) return sameAvatar;
  for (const avatar of AVATARS)
    for (const color of AVATAR_COLORS) {
      const value = presetAvatar(avatar.id, color.id);
      if (!used.has(value)) return value;
    }
  throw Error('No preset avatars are available.');
}

// Only the arriving player's preset changes. Existing seats keep theirs.
export function availableAvatar(
  preferred: string,
  players: readonly AvatarSeat[],
) {
  const value = normalizeAvatar(preferred);
  if (!value || !isPresetAvatar(value)) return preferred;
  const used = new Set(players.map((p) => normalizeAvatar(p.avatar) ?? ''));
  return freePreset(value, used);
}

// Reserve explicit choices first, then allocate missing/legacy duplicate presets.
// Stable identity order keeps this independent of seating and view order.
export function resolvedAvatars(players: readonly AvatarSeat[]) {
  const result = new Map<string, string>();
  const used = new Set<string>();
  const ordered = [...players].sort((a, b) => a.id.localeCompare(b.id));
  for (const player of ordered) {
    const avatar = normalizeAvatar(player.avatar);
    if (avatar && (!isPresetAvatar(avatar) || !used.has(avatar))) {
      result.set(player.id, avatar);
      if (isPresetAvatar(avatar)) used.add(avatar);
    }
  }
  for (const player of ordered) {
    if (result.has(player.id)) continue;
    // A duplicate keeps its avatar and takes a free color.
    const avatar = freePreset(
      (isPresetAvatar(player.avatar) && normalizeAvatar(player.avatar)) ||
        defaultAvatar(player.id),
      used,
    );
    used.add(avatar);
    result.set(player.id, avatar);
  }
  return result;
}

export function assignAvatars(players: AvatarSeat[]) {
  const resolved = resolvedAvatars(players);
  for (const player of players) player.avatar = resolved.get(player.id)!;
}

/** Accepts current presets, retired preset ids and small JPEG photos. */
export function validAvatar(value: unknown): value is string {
  return isPresetAvatar(value) || isPhoto(value);
}

export function defaultAvatar(id: string) {
  const index = Array.from(id).reduce(
    (sum, char) => sum + char.charCodeAt(0),
    0,
  );
  const avatar = AVATARS[index % AVATARS.length];
  const color =
    AVATAR_COLORS[Math.floor(index / AVATARS.length) % AVATAR_COLORS.length];
  return presetAvatar(avatar.id, color.id);
}
