// Stand-ins for the browser's sound: Web Audio, a media element, the audio
// session and vibration, set on the global object as this file loads. Import
// it before the players in components/hub/.

class Param {
  value = 1;
  setValueAtTime(value: number) {
    this.value = value;
  }
  linearRampToValueAtTime(value: number) {
    this.value = value;
  }
  setTargetAtTime(value: number) {
    this.value = value;
  }
  cancelScheduledValues() {}
}
/** What a source plays: samples made in the page, or a decoded file. */
export type FakeBuffer = { samples?: Float32Array; file?: boolean };
export class FakeSource {
  buffer?: FakeBuffer;
  loop = false;
  started = false;
  stopAt: number | undefined;
  level?: Param;
  connect(to: { gain: Param }) {
    this.level = to.gain;
  }
  start() {
    this.started = true;
  }
  stop(at = 0) {
    this.stopAt = at;
  }
}
export class FakeContext {
  static made: FakeContext[] = [];
  currentTime = 0;
  sampleRate = 48_000;
  destination = {};
  state = 'suspended';
  sources: FakeSource[] = [];
  constructor() {
    FakeContext.made.push(this);
  }
  createGain() {
    return { gain: new Param(), connect() {}, context: this };
  }
  createMediaElementSource() {
    return { connect() {} };
  }
  createBuffer() {
    const buffer: FakeBuffer = {};
    return Object.assign(buffer, {
      copyToChannel: (samples: Float32Array) => (buffer.samples = samples),
    });
  }
  createBufferSource() {
    const source = new FakeSource();
    this.sources.push(source);
    return source;
  }
  decodeAudioData() {
    return Promise.resolve({ file: true });
  }
  resume() {
    this.state = 'running';
    return Promise.resolve();
  }
}
export class FakeMedia extends EventTarget {
  static all: FakeMedia[] = [];
  src = '';
  paused = true;
  duration = 270;
  currentTime = 0;
  constructor() {
    super();
    FakeMedia.all.push(this);
  }
  play() {
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  load() {}
  removeAttribute() {
    this.src = '';
  }
}

export const page = Object.assign(new EventTarget(), {
  hidden: false,
  readyState: 'complete',
});
/** Safari's Audio Session API. */
export const session = { type: 'auto' };
/** The pattern of each vibration asked for. */
export const vibrations: unknown[] = [];
/** The files the build found in public/audio/sfx/. */
export const soundFiles: string[] = [];

const define = (name: string, value: unknown) =>
  Object.defineProperty(globalThis, name, {
    value,
    configurable: true,
    writable: true,
  });
define('document', page);
define('window', new EventTarget());
define('AudioContext', FakeContext);
define('Audio', FakeMedia);
define('__FEARVILLE_SOUND_FILES__', soundFiles);
define('navigator', {
  audioSession: session,
  vibrate: (pattern: unknown) => {
    vibrations.push(pattern);
    return true;
  },
});
define('fetch', () =>
  Promise.resolve({
    ok: true,
    blob: () => Promise.resolve({}),
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
  }),
);
Object.assign(URL, {
  createObjectURL: () => 'blob:track',
  revokeObjectURL: () => {},
});

export const tap = () => page.dispatchEvent(new Event('pointerdown'));
export const settle = () => new Promise((resolve) => setImmediate(resolve));
/** Every looping sound started so far, and those that still sound. */
export const loops = () =>
  (FakeContext.made[0]?.sources ?? []).filter((s) => s.loop && s.started);
export const looping = () => loops().filter((s) => s.stopAt === undefined);
