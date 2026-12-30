// The event files the build found in public/audio/sfx/. vite.config.ts
// reads the folder when it builds (or starts the dev server) and passes the
// names in, so adding a correctly named file is all an event needs.
import { soundFileMap, type SoundEvent, type SoundName } from './events.ts';

declare const __FEARVILLE_SOUND_FILES__: string[] | undefined;

let map: Map<SoundName, string> | undefined;

// Unit tests set the list on the global object instead.
function files(): readonly string[] {
  return typeof __FEARVILLE_SOUND_FILES__ !== 'undefined' &&
    Array.isArray(__FEARVILLE_SOUND_FILES__)
    ? __FEARVILLE_SOUND_FILES__
    : [];
}

/**
 * The URL of an event's file, or undefined when it has none. A `variant`
 * with no file of its own falls back to the event's plain file.
 */
export function soundUrl(event: SoundEvent, variant?: number) {
  map ??= soundFileMap(files());
  const own =
    variant === undefined ? undefined : map.get(`${event}.${variant}`);
  return own ?? map.get(event);
}

/** The games whose many sounds load with their board, not with every page. */
const WITH_BOARD = ['spell.'] as const;
/** The URLs to load ahead of their first use: those of the app, or of one of
 * the games that load their own. */
export function soundUrls(game?: (typeof WITH_BOARD)[number]) {
  map ??= soundFileMap(files());
  return [...map]
    .filter(([name]) =>
      game
        ? name.startsWith(game)
        : !WITH_BOARD.some((prefix) => name.startsWith(prefix)),
    )
    .map(([, url]) => url);
}
