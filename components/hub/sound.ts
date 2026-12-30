import { nativeCue, type Cue } from '../../lib/native/bridge.ts';
import {
  OVER_MUSIC,
  SOUND_EVENTS,
  type SoundEvent,
} from '../../lib/sound/events.ts';
import { soundUrl, soundUrls } from '../../lib/sound/files.ts';
import {
  audioActivated,
  audioContext,
  audioMuted,
  resumeAudio,
  soundLevel,
  toneCue,
  whenAudioReady,
} from './audio.ts';
import { duckMusic } from './music.ts';

// The event sound player. A caller names an event from lib/sound/events.ts
// and, for an event that happens once (a night, a vote, a death), a key for
// that occurrence. The player plays the event's file from public/audio/sfx/
// at the Effects volume, once per occurrence on this device, and stays
// silent where the event has no file, Effects is at zero or muted, the page is hidden
// with mute in background on, or the browser does not allow sound yet.
// Reduce motion does not mute sound.

export type SoundHandle = {
  /** End the sound early with a short fade (its animation was skipped). */
  stop(fadeMs?: number): void;
};

export type SoundOptions = {
  /**
   * The synthesized stand-in to play while the event has no file: the
   * native cue in the app shell, a tone elsewhere. Never with a file.
   */
  fallback?: Cue;
  /** The event whose file plays while this one has none. */
  standIn?: SoundEvent;
  /** Which numbered file of the event to play (`<event>.<n>`). */
  variant?: number;
  /** Playback speed, which moves the pitch with it; 1 plays it as it is. */
  rate?: number;
  /** Fade out this event's earlier sound, so quick repeats do not pile up. */
  replace?: boolean;
  /** Reserve a start on the audio clock when a gesture spans several sounds. */
  startAt?: (now: number) => number;
  /** Repeat until the handle stops it. */
  loop?: boolean;
};

/** Window event for each sound request the player accepts (tests watch it). */
export const SOUND_REQUEST_EVENT = 'fearville:sound';
export type SoundRequest = {
  event: SoundEvent;
  occurrence?: string;
  variant?: number;
  rate?: number;
};

const silent: SoundHandle = { stop() {} };

type Quiet = (event: SoundEvent) => boolean;
const hushes = new Set<Quiet>();
/** Keeps the events `quiet` names silent on this device, until the returned
 * function is called. */
export function hushSounds(quiet: Quiet) {
  hushes.add(quiet);
  return () => void hushes.delete(quiet);
}
// A sound whose file is still loading or whose context is waking starts
// only if that takes no longer than this; a late sound is dropped.
const LATE_MS = 250;
const STOP_FADE_MS = 120;
const REPLACE_FADE_MS = 60;
const FALLBACK_TONE: Record<Cue, number> = { phase: 660, error: 180 };

// ── Played occurrences ──────────────────────────────────────────────────────
// Kept per device in localStorage, so neither a reload nor a second copy of
// the same view (socket and polling) nor a rewind plays an occurrence again.
const PLAYED_KEY = 'fearville-sounds';
const PLAYED_LIMIT = 300;
let memoryPlayed: string[] = [];

function readPlayed(): string[] {
  try {
    const raw = globalThis.localStorage?.getItem(PLAYED_KEY);
    const stored = raw ? (JSON.parse(raw) as unknown) : [];
    return [
      ...new Set([
        ...(Array.isArray(stored) ? (stored as string[]) : []),
        ...memoryPlayed,
      ]),
    ];
  } catch {
    return memoryPlayed;
  }
}
/** Record an occurrence; false when it was already recorded. */
function claimOccurrence(id: string) {
  const list = readPlayed();
  if (list.includes(id)) return false;
  memoryPlayed = [...list, id].slice(-PLAYED_LIMIT);
  try {
    globalThis.localStorage?.setItem(PLAYED_KEY, JSON.stringify(memoryPlayed));
  } catch {
    /* Remembered for this page only. */
  }
  return true;
}

// ── Files ───────────────────────────────────────────────────────────────────
// Each file is fetched once per page and decoded once the context exists.
// A file that fails to load or decode stays silent for the session. Kept by URL.
const bytes = new Map<string, Promise<ArrayBuffer | null>>();
const decoded = new Map<string, Promise<AudioBuffer | null>>();
const buffers = new Map<string, AudioBuffer>();

function fetchBytes(url: string) {
  let pending = bytes.get(url);
  if (!pending) {
    pending = Promise.resolve()
      .then(() => fetch(url))
      .then((response) => (response.ok ? response.arrayBuffer() : null))
      .catch(() => null);
    bytes.set(url, pending);
  }
  return pending;
}
/** The decoded file at `url`, loaded once per page; null when it fails. */
export function soundBuffer(url: string, context: AudioContext) {
  let pending = decoded.get(url);
  if (!pending) {
    pending = fetchBytes(url)
      .then((data) =>
        // decodeAudioData detaches its input, so decode a copy.
        data ? context.decodeAudioData(data.slice(0)) : null,
      )
      .then((buffer) => {
        if (buffer) buffers.set(url, buffer);
        return buffer;
      })
      .catch(() => null);
    decoded.set(url, pending);
  }
  return pending;
}

/** Load these files now, and decode them as soon as the device allows. */
export function loadSounds(urls: readonly string[]) {
  if (soundLevel('sfx') <= 0) return;
  for (const url of urls) void fetchBytes(url);
  whenAudioReady((context) => {
    for (const url of urls) void soundBuffer(url, context);
  });
}

/** Resolves once this sound could start without a wait, or never will. */
export async function soundHere(event: SoundEvent, variant?: number) {
  const url = soundUrl(event, variant);
  if (!url || soundLevel('sfx') <= 0) return;
  await fetchBytes(url);
  const context = audioActivated() ? audioContext() : null;
  if (context) await soundBuffer(url, context);
}

/**
 * Load the app's event files in the background, so a short sound starts without
 * a delay. Waits for the page to finish loading and for idle time; with
 * Effects at zero or muted nothing is fetched.
 */
export function preloadSounds() {
  if (typeof window === 'undefined' || soundLevel('sfx') <= 0) return;
  const files = soundUrls();
  if (!files.length) return;
  const start = () => loadSounds(files);
  const idle = () =>
    'requestIdleCallback' in window
      ? window.requestIdleCallback(start, { timeout: 4000 })
      : setTimeout(start, 1000);
  if (document.readyState === 'complete') idle();
  else window.addEventListener('load', idle, { once: true });
}

// ── Playing ─────────────────────────────────────────────────────────────────
const lastPlayed = new Map<SoundEvent, number>();
const replaceable = new Map<SoundEvent, SoundHandle>();

function start(
  buffer: AudioBuffer,
  context: AudioContext,
  level: number,
  { rate = 1, startAt, loop = false }: SoundOptions,
) {
  const source = context.createBufferSource();
  const gain = context.createGain();
  source.buffer = buffer;
  source.loop = loop;
  if (rate !== 1) source.playbackRate.value = rate;
  gain.gain.value = level;
  source.connect(gain);
  gain.connect(context.destination);
  source.start(startAt?.(context.currentTime));
  return { source, gain };
}

/** Tell the window that a sound was asked for. */
export function announceSound(request: SoundRequest) {
  if (typeof window !== 'undefined' && window.dispatchEvent)
    window.dispatchEvent(
      new CustomEvent<SoundRequest>(SOUND_REQUEST_EVENT, { detail: request }),
    );
}

function fallbackCue(kind: Cue) {
  const level = soundLevel('sfx') * 0.3;
  // In the app shell the cue plays natively, which respects the silent switch.
  if (!nativeCue(kind, level)) toneCue(FALLBACK_TONE[kind]);
}

/**
 * Play the sound of `event`. `occurrence` names this happening of it (for
 * example `<table>:<night>`); a named occurrence plays at most once on this
 * device. Returns a handle that can stop the sound early.
 */
export function playSound(
  event: SoundEvent,
  occurrence?: string,
  options: SoundOptions = {},
): SoundHandle {
  try {
    for (const quiet of hushes) if (quiet(event)) return silent;
    if (occurrence !== undefined && !claimOccurrence(`${event}:${occurrence}`))
      return silent;
    const now = Date.now();
    const last = lastPlayed.get(event);
    if (last !== undefined && now - last < SOUND_EVENTS[event]) return silent;
    lastPlayed.set(event, now);
    const { variant, rate } = options;
    announceSound({ event, occurrence, variant, rate });

    const level = soundLevel('sfx');
    if (level <= 0 || audioMuted()) return silent;
    const url =
      soundUrl(event, variant) ??
      (options.standIn && soundUrl(options.standIn));
    if (!url) {
      if (options.fallback) fallbackCue(options.fallback);
      return silent;
    }
    if (!audioActivated()) return silent;
    const context = audioContext();
    if (!context) return silent;
    const handle = play(event, url, context, level, now, options);
    if (options.replace) {
      replaceable.get(event)?.stop(REPLACE_FADE_MS);
      replaceable.set(event, handle);
    }
    return handle;
  } catch {
    return silent;
  }
}

function play(
  event: SoundEvent,
  url: string,
  context: AudioContext,
  level: number,
  asked: number,
  options: SoundOptions,
): SoundHandle {
  let stopped = false;
  let playing: ReturnType<typeof start> | undefined;
  let unduck: (() => void) | undefined;
  const begin = (buffer: AudioBuffer | null | undefined) => {
    if (stopped || !buffer || audioMuted()) return;
    if (context.state !== 'running') return;
    // One that goes on until it is stopped is never too late.
    if (!options.loop && Date.now() - asked > LATE_MS) return;
    try {
      playing = start(buffer, context, level, options);
      if (OVER_MUSIC.has(event)) unduck = duckMusic(buffer.duration);
    } catch {
      playing = undefined;
    }
  };
  const ready = buffers.get(url);
  if (ready && context.state === 'running') begin(ready);
  else
    void Promise.all([soundBuffer(url, context), resumeAudio()]).then(
      ([buffer]) => begin(buffer),
    );
  return {
    stop(fadeMs = STOP_FADE_MS) {
      stopped = true;
      if (!playing) return;
      unduck?.();
      try {
        const at = context.currentTime;
        const fade = Math.max(fadeMs, 10) / 1000;
        playing.gain.gain.cancelScheduledValues(at);
        playing.gain.gain.setValueAtTime(playing.gain.gain.value, at);
        playing.gain.gain.linearRampToValueAtTime(0, at + fade);
        playing.source.stop(at + fade);
      } catch {
        /* Already ended. */
      }
      playing = undefined;
    },
  };
}
