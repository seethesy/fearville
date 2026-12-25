import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { defaultPreferences } from '../lib/accounts/preferences.ts';
import {
  CROSSFADE_SECONDS,
  MUSIC_TRACKS,
  crossfadeCurves,
  musicOrder,
  parseMusicPlace,
  playsTableMusic,
} from '../lib/sound/music.ts';

// Stand-ins for Web Audio, downloads and media elements. No track is ever
// loaded: a download of a track resolves to a stand-in copy (or a 404 for a
// track the test marks missing), and a stand-in element "loads" the copy's
// URL by reporting a length for it.
type Curve = { values: Float32Array; at: number; seconds: number };
class Param {
  value = 0;
  targets: number[] = [];
  curves: Curve[] = [];
  setTargetAtTime(value: number) {
    this.targets.push(value);
    this.value = value;
  }
  setValueAtTime(value: number) {
    this.value = value;
  }
  setValueCurveAtTime(values: Float32Array, at: number, seconds: number) {
    this.curves.push({ values, at, seconds });
    this.value = values[values.length - 1];
  }
  cancelScheduledValues() {}
  exponentialRampToValueAtTime() {}
}
class Oscillator {
  frequency = new Param();
  started = false;
  stopAt: number | undefined;
  connect() {}
  start() {
    this.started = true;
  }
  stop(at = 0) {
    this.stopAt = at;
  }
}
type Gain = { gain: Param; connect: (to: unknown) => void; to?: unknown };
class Context {
  static failing = false;
  static made: Context[] = [];
  currentTime = 10;
  destination = {};
  oscillators: Oscillator[] = [];
  gains: Gain[] = [];
  sources = new Map<Media, Gain>();
  resumes = 0;
  state = 'suspended';
  constructor() {
    if (Context.failing) throw new Error('Web Audio is not allowed here.');
    Context.made.push(this);
  }
  createGain() {
    const gain: Gain = {
      gain: new Param(),
      connect(to) {
        gain.to = to;
      },
    };
    this.gains.push(gain);
    return gain;
  }
  createOscillator() {
    const oscillator = new Oscillator();
    this.oscillators.push(oscillator);
    return oscillator;
  }
  createMediaElementSource(element: Media) {
    return {
      connect: (gain: Gain) => this.sources.set(element, gain),
    };
  }
  resume(): Promise<void> {
    this.resumes++;
    return Promise.reject(new Error('Still suspended.'));
  }
}
const LENGTH = 270;
/** The URL of a downloaded copy of a track. */
const COPY = 'blob:/audio/music/';
class Media extends EventTarget {
  static all: Media[] = [];
  /** Track downloads, in order. */
  static requests: string[] = [];
  static missing = new Set<string>();
  /** Downloaded copies let go. */
  static revoked: string[] = [];
  preload = '';
  duration = NaN;
  currentTime = 0;
  paused = true;
  #src = '';
  constructor() {
    super();
    Media.all.push(this);
  }
  get src() {
    return this.#src;
  }
  set src(url: string) {
    this.#src = url;
    this.duration = NaN;
    this.currentTime = 0;
    this.paused = true;
    if (!url.startsWith(COPY)) return;
    queueMicrotask(() => {
      if (this.#src !== url) return;
      this.duration = LENGTH;
      this.dispatchEvent(new Event('loadedmetadata'));
    });
  }
  removeAttribute() {
    this.#src = '';
    this.duration = NaN;
  }
  load() {}
  play() {
    if (!this.#src) return Promise.reject(new Error('No source.'));
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
}
const page = Object.assign(new EventTarget(), {
  hidden: false,
  readyState: 'complete',
});
const win = new EventTarget();
const stored = new Map<string, string>();
const define = (name: string, value: unknown) =>
  Object.defineProperty(globalThis, name, {
    value,
    configurable: true,
    writable: true,
  });
define('document', page);
define('window', win);
define('sessionStorage', {
  getItem: (key: string) => stored.get(key) ?? null,
  setItem: (key: string, value: string) => stored.set(key, value),
});
define('AudioContext', Context);
define('Audio', Media);
define('fetch', (url: string) => {
  Media.requests.push(url);
  return Promise.resolve(
    Media.missing.has(url)
      ? { ok: false, status: 404 }
      : { ok: true, status: 200, blob: () => Promise.resolve({ url }) },
  );
});
Object.assign(URL, {
  createObjectURL: (copy: { url: string }) => `blob:${copy.url}`,
  revokeObjectURL: (url: string) => Media.revoked.push(url),
});
// Safari's Audio Session API.
const session = { type: 'auto' };
const connection = Object.assign(new EventTarget(), { saveData: false });
define('navigator', { audioSession: session, connection });

const { setAudioPreferences, toneCue } =
  await import('../components/hub/audio.ts');
const { duckMusic, pageMusic, tableMusic } =
  await import('../components/hub/music.ts');
pageMusic('table');
const errorCue = () => toneCue(180);
const playCue = () => toneCue(660);
const settings = (over: Partial<typeof defaultPreferences>) =>
  setAudioPreferences({ ...defaultPreferences, ...over });
const settle = () => new Promise((resolve) => setImmediate(resolve));

/** Elements holding a music file now. */
const loaded = () => Media.all.filter((m) => m.src.startsWith(COPY));
const playing = () => loaded().filter((m) => !m.paused);
const trackOf = (m: Media) => m.src.slice(COPY.length);
const context = () => Context.made[0];
/** The soundtrack's own gain, at the Music level. */
const master = () => [...context().sources.values()][0].to as Gain;
const deckGain = (m: Media) => context().sources.get(m)!.gain;
const only = (list: Media[], element: Media) => {
  assert.equal(list.length, 1);
  assert.equal(list[0], element);
};

void test('a cue returns cleanly where an audio context cannot be made or resumed', async () => {
  // Before any tap no context is made, so the browser logs no warning.
  settings({ sfx: 60, music: 50 });
  assert.doesNotThrow(errorCue);
  tableMusic(true);
  assert.equal(Context.made.length, 0);
  assert.equal(Media.requests.length, 0, 'no music before a tap');
  tableMusic(false);

  Context.failing = true;
  page.dispatchEvent(new Event('pointerdown'));
  assert.equal(Context.made.length, 0, 'not while Web Audio refuses');
  assert.doesNotThrow(errorCue);
  assert.doesNotThrow(playCue);
  assert.doesNotThrow(() => tableMusic(true));
  assert.doesNotThrow(() => tableMusic(false));
  assert.equal(Context.made.length, 0);
  assert.equal(Media.requests.length, 0);

  // Allowed later: the next cue plays, though resuming is still refused.
  Context.failing = false;
  let unhandled = 0;
  const count = () => unhandled++;
  process.on('unhandledRejection', count);
  assert.doesNotThrow(errorCue);
  await new Promise((resolve) => setTimeout(resolve, 5));
  process.off('unhandledRejection', count);
  assert.equal(unhandled, 0);
  assert.equal(context().resumes, 1);
  // The cue's own tone is scheduled to stop; nothing runs on.
  assert.equal(context().oscillators.length, 1);
  assert.ok(context().oscillators.every((o) => o.stopAt !== undefined));
  context().resume = () => {
    context().state = 'running';
    return Promise.resolve();
  };

  // A context whose nodes fail still gives no error.
  context().createOscillator = () => {
    throw new Error('closed');
  };
  assert.doesNotThrow(errorCue);
  delete (context() as Partial<Context>).createOscillator;
});

void test('the play order holds every track once per cycle and never repeats a track', () => {
  for (let seed = 1; seed <= 200; seed++) {
    // A small seeded generator, so every run checks the same orders.
    let value = seed;
    const random = () =>
      ((value = (value * 16807) % 2147483647) - 1) / 2147483646;
    const order = musicOrder(MUSIC_TRACKS.length, random);
    const played = Array.from({ length: 12 }, () => order.next());
    for (let cycle = 0; cycle < 12; cycle += 4)
      assert.deepEqual(
        played.slice(cycle, cycle + 4).sort((a, b) => a - b),
        [0, 1, 2, 3],
      );
    for (let i = 1; i < played.length; i++)
      assert.notEqual(played[i], played[i - 1], `seed ${seed}`);
  }
});

void test('the crossfade curves are equal power and never above 1', () => {
  const { fadeOut, fadeIn } = crossfadeCurves();
  assert.equal(fadeOut[0], 1);
  assert.equal(fadeIn[0], 0);
  assert.ok(Math.abs(fadeOut.at(-1)!) < 1e-6);
  assert.ok(Math.abs(fadeIn.at(-1)! - 1) < 1e-6);
  for (let i = 0; i < fadeOut.length; i++) {
    assert.ok(Math.abs(fadeOut[i] ** 2 + fadeIn[i] ** 2 - 1) <= 0.01);
    assert.ok(fadeOut[i] <= 1 && fadeIn[i] <= 1);
  }
});

void test('at Music zero nothing is fetched; raised, one track plays at the Music level and follows the slider', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  Media.requests = [];
  settings({ music: 0 });
  tableMusic(true);
  page.dispatchEvent(new Event('pointerdown'));
  await settle();
  assert.equal(Media.requests.length, 0);
  assert.equal(playing().length, 0);

  settings({ music: 60 });
  await settle();
  assert.equal(Media.requests.length, 1, 'one track');
  const [first] = playing();
  assert.ok(first, 'a track plays');
  assert.equal(first.currentTime, 0, 'from its beginning');
  assert.equal(deckGain(first).value, 1, 'with no added fade');
  assert.equal(master().gain.value, 0.6);
  assert.equal(session.type, 'ambient', 'the silent switch silences it');

  // The slider changes the level of the same track, which carries on.
  first.currentTime = 42;
  settings({ music: 25 });
  assert.equal(master().gain.value, 0.25);
  only(playing(), first);
  assert.equal(first.currentTime, 42);
  assert.equal(Media.requests.length, 1);

  // Music to zero fades out and stops fetching.
  settings({ music: 0 });
  assert.equal(master().gain.value, 0);
  t.mock.timers.tick(300);
  assert.equal(loaded().length, 0);
  assert.equal(session.type, 'auto');
  tableMusic(false);
});

void test('muted, the track fades out and is held; unmuted, it goes on at the same volume', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  settings({ music: 60, musicMuted: true });
  Media.requests = [];
  tableMusic(true);
  await settle();
  assert.equal(Media.requests.length, 0, 'nothing is fetched while muted');

  settings({ music: 60 });
  await settle();
  const [track] = playing();
  assert.ok(track);
  track.currentTime = 42;
  settings({ music: 60, musicMuted: true });
  assert.equal(master().gain.value, 0);
  t.mock.timers.tick(300);
  assert.equal(playing().length, 0);

  settings({ music: 60 });
  await settle();
  only(playing(), track);
  assert.equal(track.currentTime, 42);
  assert.equal(master().gain.value, 0.6);
  assert.equal(Media.requests.length, 1, 'the held track is not fetched again');
  leave(t);
});

/** End a test: Music to zero forgets the track, so the next starts anew. */
function leave(t: { mock: typeof mock }) {
  settings({ music: 0 });
  tableMusic(false);
  t.mock.timers.tick(300);
}

/** Play the current track up to `left` seconds before its end. */
function advanceTo(track: Media, left: number, t: { mock: typeof mock }) {
  const step = track.duration - left - track.currentTime;
  track.currentTime += step;
  context().currentTime += step;
  t.mock.timers.tick(Math.ceil(step * 1000) + 1);
}

void test('tracks follow in shuffled cycles under 2-second equal-power crossfades, two files at most', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  settings({ music: 80 });
  tableMusic(true);
  await settle();
  const order: string[] = [];
  let most = 0;
  for (let n = 0; n < 12; n++) {
    const [now] = playing();
    assert.ok(now, `track ${n + 1} plays`);
    order.push(trackOf(now));
    now.dispatchEvent(new Event('timeupdate'));
    // The next track loads ahead of its crossfade, not before.
    advanceTo(now, 70, t);
    await settle();
    assert.equal(loaded().length, 1);
    advanceTo(now, 61.9, t);
    await settle();
    assert.equal(loaded().length, 2, 'the next track is loading');
    most = Math.max(most, loaded().length);
    const [next] = loaded().filter((m) => m !== now);
    assert.ok(next.paused);

    // The crossfade starts 2 seconds before the end.
    const at = context().currentTime;
    advanceTo(now, CROSSFADE_SECONDS, t);
    await settle();
    assert.ok(!next.paused, 'the next track starts');
    const left = now.duration - now.currentTime;
    assert.ok(
      Math.abs(left - CROSSFADE_SECONDS) <= 0.1,
      `starts ${left}s early`,
    );
    const out = deckGain(now).curves.at(-1)!;
    const into = deckGain(next).curves.at(-1)!;
    assert.ok(out.at > at && out.at === into.at);
    assert.ok(Math.abs(out.seconds - CROSSFADE_SECONDS) <= 0.1);
    assert.equal(into.seconds, out.seconds);
    for (let i = 0; i < out.values.length; i++) {
      assert.ok(Math.abs(out.values[i] ** 2 + into.values[i] ** 2 - 1) <= 0.01);
      assert.ok(out.values[i] <= 1 && into.values[i] <= 1);
    }
    most = Math.max(most, loaded().length);

    // The outgoing track ends with its fade and is let go.
    now.currentTime = now.duration;
    context().currentTime += CROSSFADE_SECONDS;
    t.mock.timers.tick(CROSSFADE_SECONDS * 1000 + 50);
    await settle();
    only(loaded(), next);
    assert.equal(deckGain(next).value, 1);
  }
  assert.equal(most, 2, 'never more than two files');
  const index = order.map((name) =>
    MUSIC_TRACKS.indexOf(name as (typeof MUSIC_TRACKS)[number]),
  );
  // Earlier tests started a cycle, so find where these twelve cross one.
  const aligned = [0, 1, 2, 3].filter((start) => {
    for (let cycle = start; cycle + 4 <= 12; cycle += 4)
      if (
        index
          .slice(cycle, cycle + 4)
          .sort((a, b) => a - b)
          .join() !== '0,1,2,3'
      )
        return false;
    return true;
  });
  assert.ok(aligned.length > 0, `cycles in ${index.join()}`);
  for (let i = 1; i < index.length; i++)
    assert.notEqual(index[i], index[i - 1]);
  // Only two elements were ever made: every track reuses one of them.
  assert.equal(Media.all.length, 2);
  leave(t);
});

void test('a track plays from its downloaded copy, since the host serves no byte ranges, and leaving frees the copy', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  settings({ music: 60 });
  Media.requests = [];
  Media.revoked = [];
  tableMusic(true);
  // Nothing plays while the track downloads.
  assert.equal(playing().length, 0);
  await settle();
  const [track] = playing();
  assert.ok(track, 'it plays once downloaded');
  assert.deepEqual(Media.requests, [`/audio/music/${trackOf(track)}`]);
  const copy = track.src;
  assert.ok(copy.startsWith('blob:'));

  // Near its end the next track is downloaded, not streamed.
  track.dispatchEvent(new Event('timeupdate'));
  advanceTo(track, 59, t);
  await settle();
  assert.equal(Media.requests.length, 2);
  assert.equal(loaded().length, 2);

  leave(t);
  assert.equal(loaded().length, 0);
  assert.ok(Media.revoked.includes(copy), 'the copy is let go');
  assert.equal(Media.revoked.length, 2);
});

void test('a crossfade waits for the next track to finish downloading', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  settings({ music: 60 });
  // Downloads hang until released.
  const waiting: (() => void)[] = [];
  const real = globalThis.fetch;
  tableMusic(true);
  await settle();
  const [now] = playing();
  const fades = deckGain(now).curves.length;
  define('fetch', (url: string) => {
    Media.requests.push(url);
    return new Promise((resolve) =>
      waiting.push(() =>
        resolve({ ok: true, blob: () => Promise.resolve({ url }) }),
      ),
    );
  });
  now.dispatchEvent(new Event('timeupdate'));
  advanceTo(now, CROSSFADE_SECONDS, t);
  now.dispatchEvent(new Event('timeupdate'));
  await settle();
  only(playing(), now);
  assert.equal(deckGain(now).curves.length, fades, 'no fade yet');
  assert.equal(waiting.length, 1);

  // The download arrives: the crossfade runs over what is left.
  now.currentTime += 1;
  context().currentTime += 1;
  waiting[0]();
  await settle();
  assert.equal(playing().length, 2);
  const out = deckGain(now).curves.at(-1)!;
  assert.ok(Math.abs(out.seconds - 1) <= 0.1);
  define('fetch', real);
  leave(t);
});

void test('hidden with mute in background the music fades out, and comes back on the same track where it stopped', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  settings({ music: 50, muteInBackground: true });
  tableMusic(true);
  await settle();
  const [track] = playing();
  track.currentTime = 95;
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(master().gain.value, 0);
  t.mock.timers.tick(300);
  assert.equal(playing().length, 0);
  assert.equal(loaded().length, 1, 'still loaded');

  page.hidden = false;
  page.dispatchEvent(new Event('visibilitychange'));
  await settle();
  only(playing(), track);
  assert.equal(track.currentTime, 95);
  assert.equal(master().gain.value, 0.5);

  // With mute in background off, hiding changes nothing.
  settings({ music: 50, muteInBackground: false });
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  t.mock.timers.tick(300);
  only(playing(), track);
  page.hidden = false;
  page.dispatchEvent(new Event('visibilitychange'));
  leave(t);
});

void test('leaving the table fades the music out within 0.3 s and fetches nothing more', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  settings({ music: 70 });
  tableMusic(true);
  await settle();
  assert.equal(playing().length, 1);
  tableMusic(false);
  assert.equal(master().gain.value, 0);
  t.mock.timers.tick(300);
  assert.equal(loaded().length, 0);
  assert.equal(playing().length, 0);
  const before = Media.requests.length;
  // Settings, visibility and taps away from the table start nothing.
  settings({ music: 100 });
  page.dispatchEvent(new Event('pointerdown'));
  page.dispatchEvent(new Event('visibilitychange'));
  t.mock.timers.tick(60_000);
  await settle();
  assert.equal(Media.requests.length, before);
});

void test('a missing track is skipped; with all missing the table is silent and nothing throws or logs', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const logged: unknown[] = [];
  for (const method of ['error', 'warn', 'log'] as const)
    t.mock.method(console, method, (...args: unknown[]) => logged.push(args));
  settings({ music: 70 });

  // One missing: whichever track comes up, playback carries on without it.
  const gone = `/audio/music/${MUSIC_TRACKS[2]}`;
  Media.missing.add(gone);
  for (let round = 0; round < 6; round++) {
    tableMusic(true);
    await settle();
    await settle();
    const [now] = playing();
    assert.ok(now, 'a track plays');
    assert.notEqual(`/audio/music/${trackOf(now)}`, gone);
    tableMusic(false);
    t.mock.timers.tick(300);
  }

  // All missing: silent, no error, nothing logged.
  for (const track of MUSIC_TRACKS) Media.missing.add(`/audio/music/${track}`);
  Media.requests = [];
  assert.doesNotThrow(() => tableMusic(true));
  for (let i = 0; i < 6; i++) await settle();
  assert.equal(playing().length, 0);
  assert.equal(loaded().length, 0);
  assert.ok(Media.requests.length <= MUSIC_TRACKS.length, 'each tried once');
  assert.doesNotThrow(() => settings({ music: 90 }));
  t.mock.timers.tick(60_000);
  assert.deepEqual(logged, []);
  leave(t);
  Media.missing.clear();
});

void test('nothing is fetched before the settings are known, before the page has loaded, or where the device saves data', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  Media.requests = [];
  const nothing = async (why: string) => {
    page.dispatchEvent(new Event('pointerdown'));
    await settle();
    assert.equal(Media.requests.length, 0, why);
  };
  // The page opens with the defaults, whatever the viewer saved.
  setAudioPreferences(defaultPreferences, false);
  pageMusic('plays');
  await nothing('before the account has loaded');
  settings({ musicMuted: true });
  await nothing('muted');
  page.readyState = 'interactive';
  settings({ music: 60 });
  await nothing('while the page loads');
  connection.saveData = true;
  page.readyState = 'complete';
  win.dispatchEvent(new Event('load'));
  await nothing('saving data');
  connection.saveData = false;
  connection.dispatchEvent(new Event('change'));
  await settle();
  assert.equal(Media.requests.length, 1);
  leave(t);
  pageMusic('silent');
  settings({ music: 60 });
  await settle();
  assert.equal(Media.requests.length, 1, 'a silent page plays none');
  pageMusic('table');
});

void test('opening a table decides nothing until its view arrives; a player’s music comes back where it stopped after leaving', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  // A page that opens on the table starts nothing by itself.
  settings({ music: 60 });
  Media.requests = [];
  tableMusic(undefined);
  page.dispatchEvent(new Event('pointerdown'));
  await settle();
  assert.equal(Media.requests.length, 0);

  pageMusic('plays');
  await settle();
  const [track] = playing();
  track.currentTime = 40;
  const name = trackOf(track);
  // The Storyteller: no gap from the home page to the table and back.
  pageMusic('table');
  only(playing(), track);
  assert.equal(master().gain.value, 0.6);
  tableMusic(true);
  tableMusic(undefined);
  pageMusic('plays');
  t.mock.timers.tick(300);
  only(playing(), track);
  assert.equal(track.currentTime, 40);
  assert.equal(Media.requests.length, 1);

  // A player in the room: silent at the table.
  pageMusic('table');
  tableMusic(false);
  assert.equal(master().gain.value, 0);
  t.mock.timers.tick(300);
  assert.equal(loaded().length, 0);
  tableMusic(undefined);
  pageMusic('plays');
  await settle();
  const [back] = playing();
  assert.equal(trackOf(back), name);
  assert.equal(back.currentTime, 40);
  pageMusic('table');
  leave(t);
});

/** The player as a page that loads anew has it: only what is stored stays. */
async function newPage(n: number) {
  const url = `../components/hub/music.ts?page=${n}`;
  return (await import(url)) as { pageMusic: typeof pageMusic };
}

void test('a page that loads anew goes on with the same track, near the same point and in the same order', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  stored.clear();
  settings({ music: 60 });
  tableMusic(true);
  await settle();
  const [track] = playing();
  const name = trackOf(track);
  track.dispatchEvent(new Event('timeupdate'));
  advanceTo(track, 50, t);
  await settle();
  const [next] = loaded().filter((m) => m !== track);
  const nextName = trackOf(next);
  assert.equal(stored.size, 0, 'nothing is stored while the track plays');
  win.dispatchEvent(new Event('pagehide'));
  leave(t);

  settings({ music: 60 });
  const fresh = await newPage(1);
  fresh.pageMusic('plays');
  await settle();
  await settle();
  const [again] = playing();
  assert.notEqual(again, track);
  assert.equal(trackOf(again), name);
  assert.equal(again.currentTime, LENGTH - 50);
  // The next track is the one that was already drawn.
  const [then] = loaded().filter((m) => m !== again);
  assert.equal(trackOf(then), nextName);
  fresh.pageMusic('silent');
  t.mock.timers.tick(300);

  // Stored junk is ignored.
  stored.set('fearville-music', '{"track":9');
  const junk = await newPage(2);
  junk.pageMusic('plays');
  await settle();
  assert.equal(playing().length, 1);
  assert.equal(playing()[0].currentTime, 0);
  junk.pageMusic('silent');
  t.mock.timers.tick(300);
  stored.clear();
});

void test('a stored place holds only tracks there are', () => {
  const place = { track: 2, at: 31.5, cycle: [1, 3], last: 2 };
  assert.deepEqual(parseMusicPlace(JSON.stringify(place)), place);
  for (const junk of [null, '', 'null', '[]', '{"cycle":[7]}', '{"track":1}'])
    assert.equal(parseMusicPlace(junk), undefined, String(junk));
  assert.deepEqual(parseMusicPlace('{"track":8,"at":-3,"cycle":[0,0]}'), {
    track: undefined,
    at: 0,
    cycle: [0],
    last: undefined,
  });
});

void test('a track the system stopped (a locked phone, a call) plays on when the page shows again, or at the next tap', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  // Mute in background off, so the player itself does not pause.
  settings({ music: 60, muteInBackground: false });
  tableMusic(true);
  await settle();
  const [track] = playing();
  track.currentTime = 70;
  track.pause();
  page.dispatchEvent(new Event('visibilitychange'));
  only(playing(), track);
  assert.equal(track.currentTime, 70);
  track.pause();
  page.dispatchEvent(new Event('pointerdown'));
  only(playing(), track);
  leave(t);
});

void test('tracks that failed offline are tried again once the device is back online', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  settings({ music: 60 });
  for (const track of MUSIC_TRACKS) Media.missing.add(`/audio/music/${track}`);
  tableMusic(true);
  for (let i = 0; i < 6; i++) await settle();
  assert.equal(playing().length, 0);
  Media.missing.clear();
  win.dispatchEvent(new Event('online'));
  await settle();
  assert.equal(playing().length, 1);
  leave(t);
});

void test('the music dips while an effect that matters sounds, not for a knock or an effect with no file', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  settings({ music: 60 });
  tableMusic(true);
  await settle();
  const { playSound } = await import('../components/hub/sound.ts');
  const under = master().to as Gain;
  const dips = () => under.gain.targets.splice(0);
  const real = globalThis.fetch;
  define('__FEARVILLE_SOUND_FILES__', ['puzzle.solved.mp3', 'page.change.wav']);
  define('fetch', () => Promise.resolve(new Response(new ArrayBuffer(8))));
  Object.assign(context(), {
    decodeAudioData: () => Promise.resolve({ duration: 1.5 }),
    createBufferSource: () => ({ connect() {}, start() {}, stop() {} }),
  });
  dips();
  playSound('page.change');
  playSound('death.public');
  await settle();
  assert.deepEqual(dips(), []);
  const solved = playSound('puzzle.solved', 'one');
  await settle();
  const [low, up] = dips();
  assert.ok(low < 0.5 && up === 1, 'down, then up at its end');
  // Two at once: cutting one short keeps the dip for the other.
  const release = duckMusic(3);
  dips();
  solved.stop();
  assert.equal(dips()[0], low);
  release();
  assert.deepEqual(dips(), [1]);
  assert.equal(master().gain.value, 0.6, 'its own level is untouched');
  define('fetch', real);
  leave(t);
});

void test('the soundtrack makes no oscillators', () => {
  // Only the cues above ever made a tone.
  assert.equal(context().oscillators.length, 1);
});

void test('the Storyteller plays the music at a table in person, every device online', () => {
  // In person, the sandbox included: the Storyteller's device only.
  assert.equal(playsTableMusic({ host: true, online: null }), true);
  assert.equal(playsTableMusic({ host: false, online: null }), false);
  assert.equal(
    playsTableMusic({ host: true, observer: true, online: {} }),
    false,
    'an admin watching plays none',
  );
  assert.equal(
    playsTableMusic({ host: false, sandboxHost: true, online: null }),
    true,
    'the sandbox, viewed as a seat',
  );
  // Online Play: every device.
  const online = { place: 'square' };
  assert.equal(playsTableMusic({ host: false, online }), true);
  assert.equal(playsTableMusic({ host: true, online }), true);
});
