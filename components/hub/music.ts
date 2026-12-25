import {
  CROSSFADE_SECONDS,
  MUSIC_TRACKS,
  crossfadeCurves,
  musicOrder,
  musicUrl,
} from '../../lib/sound/music.ts';
import {
  audioContext,
  audioMuted,
  audioPreferences,
  onAudioChange,
  resumeAudio,
  soundLevel,
} from './audio.ts';

// The table's soundtrack player. Tracks play from two media elements (a
// decoded 4.5-minute track would be about 95 MB of samples), so at most the
// playing track and the next one are loaded. Each track is downloaded whole
// (about 10 MB) and the element plays the downloaded copy: the host answers a
// byte-range request with the whole file, and Safari (iOS and the app shell
// included) refuses to stream media from a server that serves no ranges. Each element feeds its own
// Web Audio gain (iOS ignores a media element's volume), and both feed one
// gain at the Music level. The next track starts two seconds before the
// current one ends, under an equal-power crossfade. Nothing plays away from
// a table, at Music zero, or before the browser allows sound; a track that
// fails to load is skipped, and with none left the table stays silent.

type Deck = {
  element: HTMLAudioElement;
  gain: GainNode;
  /** The track loaded, or undefined while the element holds none. */
  track?: number;
  /** Played once in a gesture, so iOS lets it play again without one. */
  blessed: boolean;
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

let atTable = false;
let state: 'off' | 'playing' | 'paused' = 'off';
let master: GainNode | undefined;
let decks: Deck[] = [];
let current: Deck | undefined;
let next: Deck | undefined;
let outgoing: Deck | undefined;
let blocked = false;
// The track that started last, which the next one never repeats.
let lastTrack: number | undefined;
const order = musicOrder();
const broken = new Set<number>();
let stepTimer: ReturnType<typeof setTimeout> | undefined;
let fadeTimer: ReturnType<typeof setTimeout> | undefined;
let pauseTimer: ReturnType<typeof setTimeout> | undefined;
let releaseTimer: ReturnType<typeof setTimeout> | undefined;
let leaving: Deck[] = [];

const wanted = () => atTable && soundLevel('music') > 0;

/** Turn the soundtrack on at a table and off when leaving it. */
export function tableMusic(on: boolean) {
  atTable = on;
  update();
}

function update() {
  if (!wanted()) {
    if (atTable && audioPreferences().music > 0) mute();
    else if (state !== 'off') stop();
    return;
  }
  const context = audioContext();
  if (!context || !setup(context)) return;
  if (audioMuted()) pause();
  else if (state === 'off') begin();
  else if (state === 'paused') resume();
  level(context);
}

function setup(context: AudioContext) {
  if (master) return true;
  try {
    const out = context.createGain();
    out.gain.value = 0;
    out.connect(context.destination);
    decks = [deck(context, out), deck(context, out)];
    master = out;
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
  element.addEventListener('loadedmetadata', () => step());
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

// ── Elements ────────────────────────────────────────────────────────────────
function load(deck: Deck, track: number) {
  forget(deck);
  deck.track = track;
  const download = new AbortController();
  deck.download = download;
  const mine = () => deck.download === download && deck.track === track;
  void Promise.resolve()
    .then(() => fetch(musicUrl(track), { signal: download.signal }))
    .then((response) => {
      if (!response.ok) throw new Error(`Track ${response.status}`);
      return response.blob();
    })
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
      (error: unknown) => {
        // The browser wants a gesture first: the next tap starts it.
        if ((error as { name?: string } | null)?.name === 'NotAllowedError')
          blocked = true;
      },
    );
  } catch {
    blocked = true;
  }
}

/** Empty the element and drop its download. */
function release(deck: Deck) {
  deck.track = undefined;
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

const idleDeck = () =>
  decks.find((d) => d !== current && d !== next && d !== outgoing);

// ── Playing ─────────────────────────────────────────────────────────────────
function clearTimers() {
  clearTimeout(stepTimer);
  clearTimeout(fadeTimer);
  clearTimeout(pauseTimer);
}

/** Start a track from its beginning, with no fade. */
function begin() {
  flushLeaving();
  state = 'playing';
  const deck = idleDeck();
  const track = pick(lastTrack);
  if (!deck || track === undefined) return;
  load(deck, track);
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
  if (!current?.url) return stop();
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
  if (!current) return begin();
  void resumeAudio();
  play(current);
  step();
}

/** Fade out, then empty both elements so nothing more is fetched. */
function stop() {
  state = 'off';
  clearTimers();
  const context = audioContext();
  if (context) level(context);
  leaving = decks.filter((d) => d.track !== undefined);
  current = next = outgoing = undefined;
  broken.clear();
  blocked = false;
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

// A gesture lets a blocked track start, and readies an unused element so a
// later crossfade needs none (iOS asks for one per element).
if (typeof document !== 'undefined' && document.addEventListener) {
  const gesture = () => {
    if (!wanted() || !master) return;
    if (blocked && state === 'playing') {
      blocked = false;
      if (current) play(current);
    }
    for (const deck of decks) prime(deck);
  };
  for (const type of ['pointerdown', 'keydown', 'touchend'])
    document.addEventListener(type, gesture, { capture: true, passive: true });
}
