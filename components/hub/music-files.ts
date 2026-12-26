import {
  MUSIC_TRACKS,
  MUSIC_VERSION,
  musicUrl,
} from '../../lib/sound/music.ts';

// The soundtrack's files on this device: which copy of a track it plays, and
// the downloaded tracks it keeps, so a later visit downloads none again. The
// host's static files are only revalidated, and a browser may drop a file
// this large from its HTTP cache, so they are kept in the Cache API. Where
// that is missing or full, a track is downloaded as any other file.

const PREFIX = 'fearville-music-';
const CACHE = PREFIX + MUSIC_VERSION;

/**
 * A phone or a tablet, the app shell included, plays the smaller copy. Told
 * from the browser, not the window, so it never changes during a visit. An
 * iPad, and a phone asked for the desktop site, calls itself a Mac or a Linux
 * PC; a touch screen gives it away.
 */
export function playsSmallCopy() {
  const nav = globalThis.navigator as
    | (Navigator & { userAgentData?: { mobile?: boolean } })
    | undefined;
  const agent = nav?.userAgent ?? '';
  return (
    !!nav?.userAgentData?.mobile ||
    /iPhone|iPad|iPod|Android/.test(agent) ||
    (/Macintosh|X11; Linux/.test(agent) && (nav?.maxTouchPoints ?? 0) > 1)
  );
}

/** The address of a track's copy for this device. */
export const trackUrl = (track: number) => musicUrl(track, playsSmallCopy());

let opened: Promise<Cache | undefined> | undefined;
function kept() {
  opened ??= open().catch(() => undefined);
  return opened;
}

async function open() {
  if (typeof caches === 'undefined') return undefined;
  const cache = await caches.open(CACHE);
  void tidy(cache).catch(() => {});
  return cache;
}

/** Drop earlier versions of the tracks and copies this device never plays. */
async function tidy(cache: Cache) {
  for (const name of await caches.keys())
    if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
  const mine = new Set(MUSIC_TRACKS.map((_, track) => trackUrl(track)));
  for (const request of await cache.keys())
    if (!mine.has(new URL(request.url).pathname)) await cache.delete(request);
}

/** The whole file at `url`: the kept copy, else a download, which is kept. */
export async function musicFile(url: string, signal: AbortSignal) {
  const cache = await kept();
  const copy = await cache?.match(url).catch(() => undefined);
  if (copy) return copy.blob();
  signal.throwIfAborted();
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Track ${response.status}`);
  const blob = await response.blob();
  // Kept in the background; a full device only downloads it again.
  void cache
    ?.put(
      url,
      new Response(blob, { headers: { 'Content-Type': 'audio/mpeg' } }),
    )
    .catch(() => {});
  return blob;
}

/** Drop a kept copy that would not play. */
export async function dropMusicFile(url: string) {
  await (await kept())?.delete(url).catch(() => false);
}
