import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defaultPreferences } from '../lib/accounts/preferences.ts';

// A short generated test tone (a 440 Hz sine, 0.1 s, 16-bit mono WAV) in a
// temporary folder stands in for an event file; none is committed.
function testTone() {
  const rate = 8000,
    samples = 800,
    data = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++)
    data.writeInt16LE(
      Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 8000),
      i * 2,
    );
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(data.length, 40);
  const folder = mkdtempSync(join(tmpdir(), 'fearville-sfx-'));
  const file = join(folder, 'night.start.wav');
  writeFileSync(file, Buffer.concat([head, data]));
  return file;
}
const tone = testTone();

// ── Stand-ins for the browser ───────────────────────────────────────────────
class Param {
  value = 1;
  setTargetAtTime() {}
  setValueAtTime() {}
  cancelScheduledValues() {}
  exponentialRampToValueAtTime() {}
  linearRampToValueAtTime(value: number) {
    this.value = value;
  }
}
type Source = {
  buffer: unknown;
  started: boolean;
  at?: number;
  stopAt?: number;
  playbackRate: { value: number };
  gain?: Param;
  connect(node: { gain?: Param }): void;
  start(at?: number): void;
  stop(at?: number): void;
};
class Context {
  static made: Context[] = [];
  state: 'suspended' | 'running' | 'interrupted' = 'running';
  currentTime = 5;
  destination = {};
  sources: Source[] = [];
  tones = 0;
  decodes = 0;
  constructor() {
    Context.made.push(this);
  }
  resume() {
    this.state = 'running';
    return Promise.resolve();
  }
  createGain() {
    return { gain: new Param(), connect() {} };
  }
  createOscillator() {
    this.tones++;
    return {
      frequency: new Param(),
      connect() {},
      start() {},
      stop() {},
    };
  }
  createBufferSource() {
    const source: Source = {
      buffer: undefined,
      started: false,
      playbackRate: { value: 1 },
      connect(node) {
        source.gain = node.gain;
      },
      start(at) {
        source.at = at;
        source.started = true;
      },
      stop(at = 0) {
        source.stopAt = at;
      },
    };
    this.sources.push(source);
    return source;
  }
  async decodeAudioData(data: ArrayBuffer) {
    this.decodes++;
    return { duration: 0.1, length: data.byteLength };
  }
  get played() {
    return this.sources.filter((s) => s.started);
  }
}
const storage = new Map<string, string>();
const page = Object.assign(new EventTarget(), {
  hidden: false,
  readyState: 'complete',
});
const win = new EventTarget() as EventTarget & Record<string, unknown>;
const fetched: string[] = [];
const SOUNDING = [
  '/audio/sfx/seal.lift.wav',
  '/audio/sfx/souls.win.wav',
  '/audio/sfx/souls.link.wav',
  '/audio/sfx/souls.back.wav',
  '/audio/sfx/souls.step.wav',
  '/audio/sfx/night.start.wav',
  '/audio/sfx/rite.move.lab.2.mp3',
  '/audio/sfx/rite.move.ritual.mp3',
];
const define = (name: string, value: unknown) =>
  Object.defineProperty(globalThis, name, {
    value,
    configurable: true,
    writable: true,
  });
define('document', page);
define('window', win);
define('AudioContext', Context);
define('localStorage', {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => storage.set(key, value),
});
define('fetch', async (url: string) => {
  fetched.push(url);
  return SOUNDING.includes(url)
    ? new Response(readFileSync(tone))
    : new Response(null, { status: 404 });
});
// The build passes the folder's file names in; here one event has a file,
// one a numbered variant only and one a plain file only.
define('__FEARVILLE_SOUND_FILES__', [
  'seal.lift.wav',
  'souls.win.wav',
  'souls.link.wav',
  'souls.back.wav',
  'souls.step.wav',
  'night.start.wav',
  'rite.move.lab.2.mp3',
  'rite.move.ritual.mp3',
  '.gitkeep',
]);

const asked: string[] = [];
win.addEventListener('fearville:sound', (e) =>
  asked.push((e as CustomEvent<{ event: string }>).detail.event),
);
const errors: unknown[] = [];
const logged = (...args: unknown[]) => errors.push(args);
console.error = console.warn = console.log = logged;

const audio = await import('../components/hub/audio.ts');
const sound = await import('../components/hub/sound.ts');
const settings = (over: Partial<typeof defaultPreferences>) =>
  audio.setAudioPreferences({ ...defaultPreferences, ...over });
// Longer than an event's minimum gap, so the next call is not a quick repeat.
const settle = () => new Promise((resolve) => setTimeout(resolve, 170));
const tap = () => page.dispatchEvent(new Event('pointerdown'));

void test('before any tap a call neither throws, logs nor makes a context', async () => {
  settings({ sfx: 60 });
  assert.doesNotThrow(() => sound.playSound('night.start', 'before-tap'));
  assert.doesNotThrow(() =>
    sound.playSound('phase.change', undefined, { fallback: 'phase' }),
  );
  await settle();
  assert.equal(Context.made.length, 0);
  assert.deepEqual(errors, []);
});

void test('an event with a file plays it at the Effects volume, and not at 0', async () => {
  tap();
  const [context] = Context.made;
  assert.ok(context, 'the first tap makes the context');
  settings({ sfx: 40 });
  sound.playSound('night.start', 'n1');
  await settle();
  assert.equal(context.played.length, 1);
  assert.equal(context.played[0].gain?.value, 0.4);

  settings({ sfx: 0 });
  sound.playSound('night.start', 'n2');
  await settle();
  assert.equal(context.played.length, 1);
  assert.equal(
    fetched.filter((u) => u.endsWith('night.start.wav')).length,
    1,
    'the file is fetched once',
  );
  assert.equal(context.decodes, 1);
});

void test('muted effects are silent, and unmuted they play at the same volume', async () => {
  const [context] = Context.made;
  const before = context.played.length;
  const tones = context.tones;
  settings({ sfx: 60, sfxMuted: true });
  sound.playSound('night.start', 'muted');
  sound.playSound('phase.change', undefined, { fallback: 'phase' });
  await settle();
  assert.equal(context.played.length, before);
  assert.equal(context.tones, tones);

  settings({ sfx: 60, sfxMuted: false });
  sound.playSound('night.start', 'unmuted');
  await settle();
  assert.equal(context.played.length, before + 1);
  assert.equal(context.played.at(-1)!.gain?.value, 0.6);
});

void test('an event with no file is silent and logs nothing', async () => {
  settings({ sfx: 60 });
  const [context] = Context.made;
  const before = context.sources.length;
  sound.playSound('ui.tap');
  sound.playSound('dawn.announce', 'd1');
  await settle();
  assert.equal(context.sources.length, before);
  assert.equal(context.tones, 0, 'no substitute tone without a fallback');
  assert.equal(
    fetched.filter((u) => !u.endsWith('night.start.wav')).length,
    0,
    'no request for a file that is not there',
  );
  assert.deepEqual(errors, []);
});

void test('one occurrence plays once, also after a reload', async () => {
  const [context] = Context.made;
  const before = context.played.length;
  sound.playSound('night.start', 'table:3');
  await settle();
  sound.playSound('night.start', 'table:3');
  await settle();
  assert.equal(context.played.length, before + 1);
  // A reload: a fresh copy of the player reads what this device played.
  const reloaded = (await import(
    `../components/hub/sound.ts?${'reload'}`
  )) as typeof sound;
  reloaded.playSound('night.start', 'table:3');
  await settle();
  assert.equal(context.played.length, before + 1);
});

void test('quick repeats closer than the minimum gap play once', async () => {
  const fresh = (await import(
    `../components/hub/sound.ts?${'gap'}`
  )) as typeof sound;
  asked.length = 0;
  for (let i = 0; i < 10; i++) fresh.playSound('rite.move.escape');
  assert.equal(asked.length, 1);
});

void test('hidden with mute in background, nothing plays; shown again, it does', async () => {
  const [context] = Context.made;
  settings({ sfx: 60, muteInBackground: true });
  const before = context.played.length;
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  sound.playSound('night.start', 'hidden');
  await settle();
  assert.equal(context.played.length, before);

  // The system suspended the context meanwhile (a call, another app).
  context.state = 'interrupted';
  page.hidden = false;
  page.dispatchEvent(new Event('visibilitychange'));
  await settle();
  assert.equal(context.state, 'running');
  sound.playSound('night.start', 'shown');
  await settle();
  assert.equal(context.played.length, before + 1);
});

void test('with Reduce motion on, sounds still play', async () => {
  const [context] = Context.made;
  settings({ sfx: 60, reducedMotion: true });
  const before = context.played.length;
  sound.playSound('night.start', 'reduced');
  await settle();
  assert.equal(context.played.length, before + 1);
});

void test('a sound stops early with a short fade', async () => {
  const [context] = Context.made;
  settings({ sfx: 60 });
  const handle = sound.playSound('night.start', 'skipped');
  await settle();
  const source = context.played.at(-1)!;
  handle.stop();
  assert.ok(source.stopAt! > context.currentTime);
  assert.ok(source.stopAt! - context.currentTime <= 0.2);
  assert.equal(source.gain?.value, 0);
});

void test('a repeat that replaces fades out the one before and can play slower', async () => {
  const [context] = Context.made;
  const count = context.played.length;
  sound.playSound('night.start', undefined, { replace: true });
  await settle();
  sound.playSound('night.start', undefined, { rate: 0.8, replace: true });
  const [first, second] = context.played.slice(count);
  assert.equal(first.playbackRate.value, 1);
  assert.equal(second.playbackRate.value, 0.8);
  assert.equal(first.stopAt, 5 + 0.06, 'a fade, not a cut');
  assert.equal(second.stopAt, undefined);
  // One dropped for coming too soon leaves the last one playing.
  sound.playSound('night.start', undefined, { replace: true });
  assert.equal(context.played.length, count + 2);
  assert.equal(second.stopAt, undefined);
  await settle();
});

void test('a numbered variant plays its own file at the asked speed, or the plain file', async () => {
  const [context] = Context.made;
  settings({ sfx: 60 });
  const before = context.played.length;
  const count = (name: string) =>
    fetched.filter((u) => u.endsWith(name)).length;
  sound.playSound('rite.move.lab', undefined, { variant: 2, rate: 1.1 });
  await settle();
  assert.equal(context.played.length, before + 1);
  assert.equal(context.played.at(-1)!.playbackRate.value, 1.1);
  assert.equal(count('rite.move.lab.2.mp3'), 1);

  // The minimum gap is the event's, whichever file plays.
  sound.playSound('rite.move.lab', undefined, { variant: 2 });
  sound.playSound('rite.move.lab', undefined, { variant: 2 });
  await settle();
  assert.equal(context.played.length, before + 2);
  assert.equal(context.played.at(-1)!.playbackRate.value, 1);
  assert.equal(count('rite.move.lab.2.mp3'), 1, 'fetched once');

  // No file for this number: the plain file, or silence without one.
  sound.playSound('rite.move.ritual', undefined, { variant: 3 });
  sound.playSound('rite.move.lab', undefined, { variant: 5 });
  await settle();
  assert.equal(context.played.length, before + 3);
  assert.equal(count('rite.move.ritual.mp3'), 1);
  assert.deepEqual(errors, []);
});

void test('the stand-in cues sound while their event has no file, never with one', async () => {
  const [context] = Context.made;
  settings({ sfx: 60 });
  const tones = context.tones;
  sound.playSound('phase.change', undefined, { fallback: 'phase' });
  sound.playSound('error.action', undefined, { fallback: 'error' });
  assert.equal(context.tones, tones + 2);
  // night.start has a file: the file plays and no tone does.
  const played = context.played.length;
  sound.playSound('night.start', 'with-file', { fallback: 'phase' });
  await settle();
  assert.equal(context.tones, tones + 2);
  assert.equal(context.played.length, played + 1);
});

void test('in the app shell: a file plays on the web, a missing one uses the native cue', async () => {
  const calls: string[] = [];
  win.FearvilleNative = {
    version: 1,
    capabilities: ['audio'],
    call: async (method: string, args: { kind: string }) => {
      calls.push(`${method}:${args.kind}`);
    },
  };
  const [context] = Context.made;
  settings({ sfx: 60 });
  const tones = context.tones;
  const played = context.played.length;
  sound.playSound('night.start', 'shell', { fallback: 'phase' });
  await settle();
  assert.equal(context.played.length, played + 1);
  assert.deepEqual(calls, [], 'no native cue for an event with a file');

  await new Promise((resolve) => setTimeout(resolve, 450));
  sound.playSound('phase.change', undefined, { fallback: 'phase' });
  sound.playSound('error.action', undefined, { fallback: 'error' });
  assert.deepEqual(calls, ['audio.cue:phase', 'audio.cue:error']);
  assert.equal(context.tones, tones, 'the native cue replaces the tone');
  delete win.FearvilleNative;
  assert.deepEqual(errors, []);
});

void test('soul squares have separate audio starts even across direction changes and completion', async () => {
  const { playCue } = await import('../components/puzzles/board-audio.ts');
  const [context] = Context.made;
  settings({ sfx: 60 });
  const first = context.played.length;
  for (let i = 0; i < 5; i++) playCue('souls-step');
  for (let i = 0; i < 4; i++) playCue('souls-back');
  playCue('souls-link');
  playCue('souls-win');
  await settle();
  const sounds = context.played.slice(first);
  assert.equal(sounds.length, 11);
  const starts = sounds.filter((source) => source.at !== undefined);
  assert.equal(starts.length, 9);
  assert.deepEqual(
    starts.map((s) => Math.round((s.at! - context.currentTime) * 1000)),
    [0, 44, 88, 132, 176, 220, 264, 308, 352],
  );
  assert.ok(starts.every((source) => source.stopAt === undefined));
  settings({ sfx: 60, sfxMuted: true });
  playCue('seal-lift');
  playCue('souls-step');
  await settle();
  assert.equal(context.played.length, first + 11);
});
