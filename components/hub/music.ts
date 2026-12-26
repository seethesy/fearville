import {
  CROSSFADE_SECONDS,
  MUSIC_TRACKS,
  crossfadeCurves,
  musicOrder,
  parseMusicPlace,
  type MusicPlace,
} from '../../lib/sound/music.ts';
import {
  audioContext,
  audioMuted,
  audioPreferences,
  audioSettingsKnown,
  onAudioChange,
  resumeAudio,
  soundLevel,
} from './audio.ts';
import { dropMusicFile, musicFile, trackUrl } from './music-files.ts';

// The soundtrack player, for every page (./soundtrack.tsx tells it which is
// open). Tracks play from two media elements (a
// decoded 4.5-minute track would be about 95 MB of samples), so at most the
// playing track and the next one are loaded. Each track is downloaded whole
// (about 10 MB, on a phone 4 MB; ./music-files.ts) and the element plays the downloaded copy: the host answers a
// byte-range request with the whole file, and Safari (iOS and the app shell
// included) refuses to stream media from a server that serves no ranges. Each element feeds its own
// Web Audio gain (iOS ignores a media element's volume), and both feed one
// gain at the Music level. The next track starts two seconds before the
// current one ends, under an equal-power crossfade. Nothing plays or is
// downloaded on a silent page, at Music zero or muted, where the device asks
// to save data, or before the viewer's settings are known, the page has
// loaded and the browser allows sound. A track that fails to load is skipped,
// and with none left the page stays silent. A page that loads anew goes on
// where the last one in this tab stopped.

type Deck = {
  element: HTMLAudioElement;
  gain: GainNode;
  /** The track loaded, or undefined while the element holds none. */
  track?: number;
  /** Played once in a gesture, so iOS lets it play again without one. */
  blessed: boolean;
  /** The second to start the track at, until the element is there. */
  start?: number;
  /** The downloaded copy of the track the element holds, once it arrived. */
  url?: string;
  /** The track's download, while it runs. */
  download?: AbortController;
};

/** The next track starts downloading this long before its crossfade. */
const PREPARE_SECONDS = 60;
/** Leaving, Music to zero or hiding fades the music out over this long. */
const FADE_OUT_MS = 300;
// A silent clip with no request: playing it in a gesture lets the element
// play later tracks without one on iOS.
const SILENT_CLIP =
  'data:audio/wav;base64,UklGRiwAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQgAAACAgICAgICAgA==';

/** An effect that matters lowers the music to this while it sounds. */
const DUCKED = 0.3;
/** Where the soundtrack was, per tab. */
const PLACE_KEY = 'fearville-music';

let page: 'silent' | 'table' | 'plays' = 'silent';
let tablePlays: boolean | undefined;
let state: 'off' | 'playing' | 'paused' = 'off';
let master: GainNode | undefined;
let ducker: GainNode | undefined;
let decks: Deck[] = [];
let current: Deck | undefined;
let next: Deck | undefined;
let outgoing: Deck | undefined;
// The track that started last, which the next one never repeats.
let lastTrack: number | undefined;
let order = musicOrder();
// Where the soundtrack stopped; null until the stored place is read.
let place: MusicPlace | null | undefined = null;
const broken = new Set<number>();
let stepTimer: ReturnType<typeof setTimeout> | undefined;
let fadeTimer: ReturnType<typeof setTimeout> | undefined;
let pauseTimer: ReturnType<typeof setTimeout> | undefined;
let releaseTimer: ReturnType<typeof setTimeout> | undefined;
let leaving: Deck[] = [];

const connection = () =>
  (
    globalThis.navigator as
      | (Navigator & {
          connection?: EventTarget & { saveData?: boolean };
        })
      | undefined
  )?.connection;

/**
 * This page and device may play. A table whose view has not arrived decides
 * nothing: music already playing goes on and none starts, so the Storyteller
 * hears no gap and a player's phone in the room no burst.
 */
function allowed() {
  if (page === 'silent' || !audioSettingsKnown() || connection()?.saveData)
    return false;
  return page === 'plays' || (tablePlays ?? state !== 'off');
}
const wanted = () => allowed() && soundLevel('music') > 0;

/** Tell the soundtrack which kind of page is open. */
export function pageMusic(kind: typeof page) {
  page = kind;
  update();
}

/**
 * On the table page, whether this device plays (`playsTableMusic`):
 * undefined until the table's view has arrived.
 */
export function tableMusic(plays: boolean | undefined) {
  tablePlays = plays;
  update();
}

/** The page has loaded; until it has, a track would slow it down. */
function pageLoaded() {
  if (document.readyState === 'complete') return true;
  window.addEventListener('load', update, { once: true });
  return false;
}

function update() {
  if (!wanted()) {
    const level = audioPreferences().music;
    if (allowed() && level > 0) mute();
    // Turned down to zero, the next track is a new one; otherwise the music
    // comes back where it stopped.
    else if (state !== 'off') stop(level > 0);
    return;
  }
  const context = audioContext();
  if (!context || !setup(context)) return;
  if (audioMuted()) pause();
  else if (state === 'off') {
    if (pageLoaded()) begin();
  } else if (state === 'paused') resume();
  else wake();
  level(context);
}

function setup(context: AudioContext) {
  if (master) return true;
  try {
    const out = context.createGain();
    out.gain.value = 0;
    const under = context.createGain();
    out.connect(under);
    under.connect(context.destination);
    decks = [deck(context, out), deck(context, out)];
    master = out;
    ducker = under;
    return true;
  } catch {
    decks = [];
    return false;
  }
}

function deck(context: AudioContext, out: GainNode): Deck {
  const element = new Audio();
  element.preload = 'auto';
  const gain = context.createGain();
  gain.gain.value = 0;
  context.createMediaElementSource(element).connect(gain);
  gain.connect(out);
  const made: Deck = { element, gain, blessed: false };
  // The silent clip that readies an element is no track: only events of a
  // downloaded track count.
  element.addEventListener('error', () => {
    if (made.url) failed(made);
  });
  element.addEventListener('ended', () => {
    if (made.url) ended(made);
  });
  element.addEventListener('loadedmetadata', () => {
    if (!made.url) return;
    if (made.start && made.start < element.duration)
      element.currentTime = made.start;
    made.start = undefined;
    step();
  });
  element.addEventListener('timeupdate', () => step());
  return made;
}

// ── Levels ──────────────────────────────────────────────────────────────────
function level(context: AudioContext) {
  if (!master) return;
  const on = state === 'playing' && wanted() && !audioMuted();
  try {
    master.gain.setTargetAtTime(
      on ? soundLevel('music') : 0,
      context.currentTime,
      on ? 0.05 : FADE_OUT_MS / 5000,
    );
  } catch {
    /* Level unchanged. */
  }
}

function hold(deck: Deck, value: number) {
  const context = audioContext();
  if (!context) return;
  try {
    deck.gain.gain.cancelScheduledValues(context.currentTime);
    deck.gain.gain.setValueAtTime(value, context.currentTime);
  } catch {
    deck.gain.gain.value = value;
  }
}

function curve(deck: Deck, values: Float32Array, at: number, seconds: number) {
  try {
    deck.gain.gain.cancelScheduledValues(at);
    deck.gain.gain.setValueCurveAtTime(values, at, seconds);
  } catch {
    deck.gain.gain.value = values[values.length - 1];
  }
}

const ducks = new Set<{ until: number }>();

/**
 * Lower the music for `seconds` while an effect that matters sounds. Returns
 * a function that brings it back early, for an effect cut short.
 */
export function duckMusic(seconds: number) {
  const context = audioContext();
  if (!context || !ducker || state !== 'playing') return () => {};
  const mine = { until: context.currentTime + seconds };
  ducks.add(mine);
  duck(context);
  return () => {
    if (ducks.delete(mine)) duck(context);
  };
}

function duck(context: AudioContext) {
  if (!ducker) return;
  const now = context.currentTime;
  for (const each of ducks) if (each.until <= now) ducks.delete(each);
  const until = Math.max(now, ...[...ducks].map((each) => each.until));
  try {
    ducker.gain.cancelScheduledValues(now);
    if (until > now) ducker.gain.setTargetAtTime(DUCKED, now, 0.03);
    ducker.gain.setTargetAtTime(1, until, 0.25);
  } catch {
    /* Level unchanged. */
  }
}

// ── Elements ────────────────────────────────────────────────────────────────
function load(deck: Deck, track: number, start?: number) {
  forget(deck);
  deck.track = track;
  deck.start = start;
  const download = new AbortController();
  deck.download = download;
  const mine = () => deck.download === download && deck.track === track;
  void Promise.resolve()
    .then(() => musicFile(trackUrl(track), download.signal))
    .then(
      (blob) => {
        if (!mine()) return;
        deck.download = undefined;
        deck.url = URL.createObjectURL(blob);
        deck.element.src = deck.url;
        if (deck === current && state === 'playing') play(deck);
      },
      () => {
        if (!mine()) return;
        deck.download = undefined;
        failed(deck);
      },
    );
}

/** Stop the deck's download and free its downloaded copy. */
function forget(deck: Deck) {
  deck.download?.abort();
  deck.download = undefined;
  if (deck.url) {
    try {
      URL.revokeObjectURL(deck.url);
    } catch {
      /* Freed with the page. */
    }
  }
  deck.url = undefined;
}

/** Play the deck's track; one still downloading starts once it arrives. */
function play(deck: Deck) {
  if (!deck.url) return;
  try {
    void Promise.resolve(deck.element.play()).then(
      () => {
        deck.blessed = true;
      },
      // The browser wants a gesture first: the next tap starts it.
      () => {},
    );
  } catch {
    /* The next tap tries again. */
  }
}

/**
 * Play on where the browser refused to start the track or the system stopped
 * it (a locked phone, a call, another app).
 */
function wake() {
  if (state !== 'playing' || !current?.url) return;
  const { paused, ended } = current.element;
  if (!paused || ended) return;
  void resumeAudio();
  play(current);
}

/** Empty the element and drop its download. */
function release(deck: Deck) {
  deck.track = undefined;
  deck.start = undefined;
  forget(deck);
  hold(deck, 0);
  try {
    deck.element.pause();
    deck.element.removeAttribute('src');
    deck.element.load();
  } catch {
    /* Already empty. */
  }
}

function prime(deck: Deck) {
  // A deck whose track is still downloading holds no file yet, so it can
  // play the silent clip in this gesture too.
  if (deck.blessed || deck.url) return;
  try {
    deck.element.src = SILENT_CLIP;
    const idle = () => {
      if (deck.track === undefined) release(deck);
    };
    void Promise.resolve(deck.element.play()).then(() => {
      deck.blessed = true;
      idle();
    }, idle);
  } catch {
    /* Not this time. */
  }
}

// ── Audio session ───────────────────────────────────────────────────────────
// On iOS (Safari and the app shell) a playing media element moves the page's
// audio session to playback, which the silent switch does not silence. While
// the soundtrack plays the session is ambient instead: the switch silences it
// as it does event sounds. Browsers without the Audio Session API skip this.
let sessionBefore: string | undefined;
function audioSession(on: boolean) {
  const session = (
    globalThis.navigator as
      | (Navigator & { audioSession?: { type: string } })
      | undefined
  )?.audioSession;
  if (!session) return;
  try {
    if (on && sessionBefore === undefined) {
      sessionBefore = session.type;
      session.type = 'ambient';
    } else if (!on && sessionBefore !== undefined) {
      session.type = sessionBefore;
      sessionBefore = undefined;
    }
  } catch {
    /* The default session. */
  }
}

// ── Order ───────────────────────────────────────────────────────────────────
/** The next track to load, skipping any that failed. */
function pick(avoid?: number) {
  const left = MUSIC_TRACKS.length - broken.size;
  if (left <= 0) return undefined;
  for (let tries = 0; tries < MUSIC_TRACKS.length * 3; tries++) {
    const track = order.next();
    if (broken.has(track)) continue;
    if (track === avoid && left > 1) continue;
    return track;
  }
  return MUSIC_TRACKS.findIndex((_, track) => !broken.has(track));
}

/** Where the soundtrack is now: what {@link begin} needs to go on. */
function here(): MusicPlace | null | undefined {
  if (current?.track === undefined) return place;
  const { track, start, url, element } = current;
  return {
    track,
    at: start ?? (url ? element.currentTime : 0),
    // The next track was drawn early but has not played.
    cycle: [
      ...(next?.track === undefined ? [] : [next.track]),
      ...order.left(),
    ],
    last: lastTrack,
  };
}

/** The place to go on from, once: this page's own, else the last page's. */
function takePlace() {
  let from = place;
  if (from === null)
    try {
      from = parseMusicPlace(globalThis.sessionStorage?.getItem(PLACE_KEY));
    } catch {
      from = undefined;
    }
  place = undefined;
  return from;
}

function keepPlace() {
  const now = here();
  if (!now) return;
  try {
    globalThis.sessionStorage?.setItem(PLACE_KEY, JSON.stringify(now));
  } catch {
    /* The next page starts a new track. */
  }
}

const idleDeck = () =>
  decks.find((d) => d !== current && d !== next && d !== outgoing);

// ── Playing ─────────────────────────────────────────────────────────────────
function clearTimers() {
  clearTimeout(stepTimer);
  clearTimeout(fadeTimer);
  clearTimeout(pauseTimer);
}

/** Start a track, with no fade: a new one, or the one that was stopped. */
function begin() {
  flushLeaving();
  state = 'playing';
  const deck = idleDeck();
  const from = takePlace();
  if (from) {
    order = musicOrder(MUSIC_TRACKS.length, Math.random, from);
    lastTrack = from.last;
  }
  const track = from?.track ?? pick(lastTrack);
  if (!deck || track === undefined) return;
  load(deck, track, from?.track === undefined ? undefined : from.at);
  hold(deck, 1);
  current = deck;
  lastTrack = track;
  audioSession(true);
  void resumeAudio();
  play(deck);
  step();
}

/** Check the playing track's position: load the next, start the crossfade. */
function step() {
  clearTimeout(stepTimer);
  if (state !== 'playing' || !current?.url || outgoing) return;
  const { duration, currentTime } = current.element;
  const left = duration - currentTime;
  if (!Number.isFinite(left)) return;
  if (left <= CROSSFADE_SECONDS + PREPARE_SECONDS && !next) prepare();
  // The crossfade waits for the next track's download; the playing track's
  // time updates and the download's arrival check again.
  if (left <= CROSSFADE_SECONDS + 0.02 && next?.url) {
    crossfade(left);
    return;
  }
  const wait =
    left > CROSSFADE_SECONDS + PREPARE_SECONDS
      ? left - CROSSFADE_SECONDS - PREPARE_SECONDS
      : left - CROSSFADE_SECONDS;
  if (wait > 0) stepTimer = setTimeout(step, wait * 1000);
}

function prepare() {
  const deck = idleDeck();
  const track = pick(lastTrack);
  if (!deck || track === undefined) return;
  hold(deck, 0);
  load(deck, track);
  next = deck;
}

/** Start the next track under an equal-power fade over `left` seconds. */
function crossfade(left: number) {
  const context = audioContext();
  if (!context || !current || !next) return;
  const seconds = Math.max(0.05, Math.min(CROSSFADE_SECONDS, left));
  const { fadeOut, fadeIn } = crossfadeCurves();
  const at = context.currentTime;
  outgoing = current;
  current = next;
  next = undefined;
  curve(outgoing, fadeOut, at, seconds);
  curve(current, fadeIn, at, seconds);
  lastTrack = current.track;
  play(current);
  fadeTimer = setTimeout(finishFade, seconds * 1000 + 50);
}

function finishFade() {
  clearTimeout(fadeTimer);
  if (!outgoing) return;
  release(outgoing);
  outgoing = undefined;
  if (current) hold(current, 1);
  step();
}

function ended(deck: Deck) {
  if (deck === outgoing) return finishFade();
  if (deck !== current || state !== 'playing') return;
  // The crossfade never ran (timers held back in a hidden page): go on.
  if (!next) prepare();
  if (next) crossfade(0.05);
  else {
    release(deck);
    current = undefined;
    begin();
  }
}

function failed(deck: Deck) {
  if (deck.track === undefined) return;
  broken.add(deck.track);
  if (deck.url) void dropMusicFile(trackUrl(deck.track));
  release(deck);
  if (deck === next) {
    next = undefined;
    step();
  } else if (deck === current) {
    current = undefined;
    if (state === 'playing') begin();
  }
}

function pause() {
  if (state !== 'playing') return;
  state = 'paused';
  clearTimeout(stepTimer);
  if (outgoing) finishFade();
  clearTimeout(pauseTimer);
  pauseTimer = setTimeout(() => {
    if (state === 'paused') current?.element.pause();
  }, FADE_OUT_MS);
}

/**
 * Muted: fade out and hold the playing track, so unmuting goes on with it.
 * Nothing is downloaded meanwhile, so a track still arriving is dropped.
 */
function mute() {
  if (state === 'off') return;
  if (!current?.url) return stop(true);
  if (next && !next.url) {
    release(next);
    next = undefined;
  }
  pause();
  const context = audioContext();
  if (context) level(context);
}

function resume() {
  state = 'playing';
  clearTimeout(pauseTimer);
  if (!current) return retry();
  void resumeAudio();
  play(current);
  step();
}

/** With every track failed (a phone offline), try them again. */
function retry() {
  if (state !== 'playing' || current) return;
  broken.clear();
  begin();
}

/**
 * Fade out, then empty both elements so nothing more is fetched. The order
 * goes on from here, and with `keep` so does the track.
 */
function stop(keep: boolean) {
  place = here();
  if (place && !keep) place.track = undefined;
  state = 'off';
  clearTimers();
  const context = audioContext();
  if (context) level(context);
  leaving = decks.filter((d) => d.track !== undefined);
  current = next = outgoing = undefined;
  broken.clear();
  clearTimeout(releaseTimer);
  releaseTimer = setTimeout(flushLeaving, FADE_OUT_MS);
}

function flushLeaving() {
  clearTimeout(releaseTimer);
  for (const deck of leaving) release(deck);
  leaving = [];
  if (state === 'off') audioSession(false);
}

onAudioChange(update);

connection()?.addEventListener?.('change', update);
// The place is stored when the page goes, not as the track plays. A phone may
// end a hidden page without a word, so hiding it stores the place too.
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', keepPlace);
  window.addEventListener('online', () => {
    broken.clear();
    retry();
  });
  // Back to a page the browser had set aside: its track is paused.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) update();
  });
}

// A gesture lets a blocked track start, and readies an unused element so a
// later crossfade needs none (iOS asks for one per element).
if (typeof document !== 'undefined' && document.addEventListener) {
  const gesture = () => {
    if (!wanted() || !master) return;
    audioSession(true);
    wake();
    for (const deck of decks) prime(deck);
  };
  for (const type of ['pointerdown', 'keydown', 'touchend'])
    document.addEventListener(type, gesture, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) keepPlace();
  });
}
