// The event files the build found in public/audio/sfx/. vite.config.ts
// reads the folder when it builds (or starts the dev server) and passes the
// names in, so adding a correctly named file is all an event needs.
import { soundFileMap, type SoundEvent } from './events.ts';

declare const __FEARVILLE_SOUND_FILES__: string[] | undefined;

let map: Map<SoundEvent, string> | undefined;

// Unit tests set the list on the global object instead.
function files(): readonly string[] {
  return typeof __FEARVILLE_SOUND_FILES__ !== 'undefined' &&
    Array.isArray(__FEARVILLE_SOUND_FILES__)
    ? __FEARVILLE_SOUND_FILES__
    : [];
}

/** The URL of an event's file, or undefined when it has none. */
export function soundUrl(event: SoundEvent) {
  map ??= soundFileMap(files());
  return map.get(event);
}

/** Every event file, for loading them ahead of their first use. */
export function soundUrls() {
  map ??= soundFileMap(files());
  return [...map.entries()];
}
