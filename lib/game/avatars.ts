// Four hand-drawn characters, each in one of eight jewel-tone colors, before
// one of ten scenes. `avatar` fields hold `<avatar>:<color>` or an uploaded
// photo as a JPEG data URL, and a `backdrop` field beside them holds the
// scene's id. The two stay apart in tables and in every answer to a client: a
// page that knows only `<avatar>:<color>` still shows the character and color.
// Accounts save both in one column (`savedPicture`). No two seats share a
// character and color; the scene doesn't count.
// `base` is the row just under the lowest drawn pixel of the 384 px art, so
// each character can stand exactly on the bottom edge of its frame.
export const AVATARS = [
  { id: 'wizard', name: 'Theo', image: '/avatars/wizard.webp', base: 374 },
  { id: 'horned', name: 'Edward', image: '/avatars/horned.webp', base: 365 },
  { id: 'witch', name: 'Gwendolyn', image: '/avatars/witch.webp', base: 374 },
  { id: 'scarf', name: 'Silia', image: '/avatars/scarf.webp', base: 372 },
] as const;

export const AVATAR_ART_SIZE = 384;

// The four tones a scene is painted in (scripts/avatar-backdrops.mjs). `rim`
// also outlines the arch.
export const AVATAR_COLORS = [
  {
    id: 'gold',
    name: 'Amber',
    base: '#c08a2e',
    glow: '#f0c870',
    edge: '#5a3a0c',
    rim: '#f3cf7a',
  },
  {
    id: 'ember',
    name: 'Ember',
    base: '#b5532f',
    glow: '#f09a6a',
    edge: '#4e1a08',
    rim: '#f4a27a',
  },
  {
    id: 'rose',
    name: 'Garnet',
    base: '#9b2c46',
    glow: '#e0708c',
    edge: '#3e0a18',
    rim: '#f08aa3',
  },
  {
    id: 'lilac',
    name: 'Amethyst',
    base: '#7240a0',
    glow: '#b688e0',
    edge: '#2a1040',
    rim: '#c8a0f0',
  },
  {
    id: 'periwinkle',
    name: 'Sapphire',
    base: '#2f4fa8',
    glow: '#7f9cf0',
    edge: '#0e1a45',
    rim: '#98b0ff',
  },
  {
    id: 'sky',
    name: 'Ash',
    base: '#5b6170',
    glow: '#a8aebb',
    edge: '#1f222a',
    rim: '#c0c6d2',
  },
  {
    id: 'sea',
    name: 'Teal',
    base: '#1f7f86',
    glow: '#6fd0d0',
    edge: '#08333a',
    rim: '#7fe0e0',
  },
  {
    id: 'moss',
    name: 'Moss',
    base: '#4f7f2e',
    glow: '#a0d070',
    edge: '#1c3208',
    rim: '#b4e080',
  },
] as const;

// The scenes, in the order the picker shows them. The first stands behind an
// avatar that has none saved. No screen names one.
export const AVATAR_BACKDROPS = [
  'moonrise',
  'damask',
  'glass',
  'lake',
  'clouds',
  'candles',
  'trellis',
  'library',
  'gate',
  'pines',
] as const;

export type AvatarId = (typeof AVATARS)[number]['id'];
export type AvatarColorId = (typeof AVATAR_COLORS)[number]['id'];
export type AvatarBackdrop = (typeof AVATAR_BACKDROPS)[number];

/** A person's picture: the avatar, and the scene chosen for it, if any. */
export type Picture = { avatar: string; backdrop?: AvatarBackdrop };

// The 20 retired presets, five per avatar. Each keeps showing the avatar and
// color listed here.
export const LEGACY_AVATARS = [
  { id: 'raven', avatar: 'scarf', background: 'periwinkle' },
  { id: 'ghost', avatar: 'scarf', background: 'sea' },
  { id: 'moon', avatar: 'witch', background: 'gold' },
  { id: 'cat', avatar: 'witch', background: 'lilac' },
  { id: 'skull', avatar: 'horned', background: 'ember' },
  { id: 'flame', avatar: 'scarf', background: 'ember' },
  { id: 'rose', avatar: 'witch', background: 'rose' },
  { id: 'eye', avatar: 'scarf', background: 'sky' },
  { id: 'bat', avatar: 'horned', background: 'periwinkle' },
  { id: 'spider', avatar: 'horned', background: 'rose' },
  { id: 'wolf', avatar: 'horned', background: 'sky' },
  { id: 'crown', avatar: 'wizard', background: 'gold' },
  { id: 'dagger', avatar: 'witch', background: 'sky' },
  { id: 'lantern', avatar: 'scarf', background: 'ember' },
  { id: 'key', avatar: 'wizard', background: 'ember' },
  { id: 'book', avatar: 'wizard', background: 'lilac' },
  { id: 'hourglass', avatar: 'wizard', background: 'sea' },
  { id: 'gem', avatar: 'horned', background: 'lilac' },
  { id: 'mushroom', avatar: 'wizard', background: 'rose' },
  { id: 'mask', avatar: 'witch', background: 'ember' },
] as const satisfies readonly {
  id: string;
  avatar: AvatarId;
  background: AvatarColorId;
}[];

export const DEFAULT_AVATAR = 'scarf:sea';
/** The one picture of the AI Storyteller, at every table it runs. */
export const AI_STORYTELLER_AVATAR = 'wizard:gold';

/**
 * The Storyteller's picture at a table. It is theirs alone: it stands for no
 * seat, so it takes no character and color from the players.
 */
export function hostPicture(table: {
  hostAvatar?: string;
  automatic?: unknown;
}) {
  return table.automatic
    ? AI_STORYTELLER_AVATAR
    : (normalizeAvatar(table.hostAvatar) ?? DEFAULT_AVATAR);
}

/** The scene behind the Storyteller's picture at a table they run. */
export function hostBackdrop(table: {
  hostBackdrop?: string;
  automatic?: unknown;
}) {
  return table.automatic ? undefined : validBackdrop(table.hostBackdrop);
}

/** A known scene's id, or undefined for anything else. */
export function validBackdrop(value: unknown): AvatarBackdrop | undefined {
  return AVATAR_BACKDROPS.find((id) => id === value);
}

/** The drawing of one scene in one color. */
export function backdropImage(backdrop: AvatarBackdrop, color: AvatarColorId) {
  return `/avatars/backdrops/${backdrop}-${color}.svg`;
}

/**
 * The scene a save leaves: the one it names or, when it names none, the one
 * already there, so a page that doesn't know scenes never clears one.
 * Null when it names a scene that doesn't exist.
 */
export function nextBackdrop(value: unknown, current?: string) {
  return value === undefined
    ? validBackdrop(current)
    : (validBackdrop(value) ?? null);
}

/**
 * How an account saves a picture in its one `avatar` column:
 * `<avatar>:<color>:<backdrop>`, or without the last part when the scene is
 * the first one. A photo has no scene.
 */
export function savedPicture({ avatar, backdrop }: Picture) {
  return isPresetAvatar(avatar) && backdrop && backdrop !== AVATAR_BACKDROPS[0]
    ? `${normalizeAvatar(avatar)}:${backdrop}`
    : avatar;
}

/** Whether two pictures look the same. */
export function samePicture(a: Picture, b: Picture) {
  return savedPicture(a) === savedPicture(b);
}

/** The picture in an account's `avatar` column, in either form. */
export function readPicture(saved: unknown): Picture {
  const [, preset, scene] = /^(\w+:\w+):(\w+)$/.exec(String(saved)) ?? [];
  const backdrop = validBackdrop(scene);
  return {
    avatar: normalizeAvatar(preset ?? saved) ?? DEFAULT_AVATAR,
    ...(backdrop && { backdrop }),
  };
}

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

type TakenBy = (preset: string) => string | undefined;

/**
 * What the avatar picker offers for the current choice. Each character keeps
 * the chosen color unless another seat holds that pair, then moves to the
 * first free color; `pair` is undefined when all eight colors are taken.
 * Each character's caption also sets the space the picker needs on a phone.
 */
export function avatarChoices(value: string, takenBy: TakenBy) {
  const current = parsePreset(value);
  const characters = AVATARS.map((avatar) => {
    const swatches = AVATAR_COLORS.map((color) => {
      const pair = presetAvatar(avatar.id, color.id);
      return { color, pair, holder: takenBy(pair) };
    });
    const taken = swatches.filter((s) => s.holder);
    const preferred = swatches.find(
      (s) => s.color.id === current?.color.id && !s.holder,
    );
    return {
      avatar,
      pair: (preferred ?? swatches.find((s) => !s.holder))?.pair,
      swatches,
      takenLine: taken.length
        ? `Taken with ${avatar.name}: ${taken.map((s) => `${s.color.name} (${s.holder})`).join(', ')}.`
        : '',
    };
  });
  const selected = characters.find((c) => c.avatar.id === current?.avatar.id);
  return {
    current,
    characters,
    swatches:
      selected?.swatches ??
      AVATAR_COLORS.map((color) => ({
        color,
        pair: undefined,
        holder: undefined,
      })),
    takenLine: selected?.takenLine ?? '',
  };
}
