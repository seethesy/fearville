import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultPreferences } from '../lib/accounts/preferences.ts';

// A stand-in for Web Audio that counts what is running.
class Param {
  value = 0;
  targets: number[] = [];
  setTargetAtTime(value: number) {
    this.targets.push(value);
  }
  setValueAtTime() {}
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
class Context {
  static failing = false;
  static made: Context[] = [];
  currentTime = 10;
  destination = {};
  oscillators: Oscillator[] = [];
  gains: { gain: Param; connect: () => void }[] = [];
  resumes = 0;
  constructor() {
    if (Context.failing) throw new Error('Web Audio is not allowed here.');
    Context.made.push(this);
  }
  createGain() {
    const gain = { gain: new Param(), connect() {} };
    this.gains.push(gain);
    return gain;
  }
  createOscillator() {
    const oscillator = new Oscillator();
    this.oscillators.push(oscillator);
    return oscillator;
  }
  resume() {
    this.resumes++;
    return Promise.reject(new Error('Still suspended.'));
  }
  /** Oscillators with no stop scheduled: the ones that run on and on. */
  get continuous() {
    return this.oscillators.filter((o) => o.started && o.stopAt === undefined);
  }
}
const page = Object.assign(new EventTarget(), { hidden: false });
Object.defineProperty(globalThis, 'document', {
  value: page,
  configurable: true,
});
Object.defineProperty(globalThis, 'AudioContext', {
  value: Context,
  configurable: true,
});
const { ambientAudio, setAudioPreferences, toneCue } =
  await import('../components/hub/audio.ts');
const errorCue = () => toneCue(180);
const playCue = () => toneCue(660);
const settings = (over: Partial<typeof defaultPreferences>) =>
  setAudioPreferences({ ...defaultPreferences, ...over });

void test('a cue returns cleanly where an audio context cannot be made or resumed', async () => {
  // Before any tap no context is made, so the browser logs no warning.
  settings({ sfx: 60 });
  assert.doesNotThrow(errorCue);
  assert.equal(Context.made.length, 0);

  Context.failing = true;
  page.dispatchEvent(new Event('pointerdown'));
  assert.equal(Context.made.length, 0, 'not while Web Audio refuses');
  assert.doesNotThrow(errorCue);
  assert.doesNotThrow(playCue);
  assert.doesNotThrow(() => ambientAudio(true));
  assert.doesNotThrow(() => ambientAudio(false));
  assert.equal(Context.made.length, 0);

  // Allowed later: the next cue plays, though resuming is still refused.
  Context.failing = false;
  let unhandled = 0;
  const count = () => unhandled++;
  process.on('unhandledRejection', count);
  assert.doesNotThrow(errorCue);
  await new Promise((resolve) => setTimeout(resolve, 5));
  process.off('unhandledRejection', count);
  assert.equal(unhandled, 0);
  const [context] = Context.made;
  assert.equal(context.resumes, 1);
  // The cue's own tone is scheduled to stop; nothing runs on.
  assert.equal(context.oscillators.length, 1);
  assert.equal(context.continuous.length, 0);

  // A context whose nodes fail still gives no error.
  context.createOscillator = () => {
    throw new Error('closed');
  };
  assert.doesNotThrow(errorCue);
  delete (context as Partial<Context>).createOscillator;
});

void test('the ambient bed runs only with atmosphere on and Music above zero', () => {
  const [context] = Context.made;
  const running = () => context.continuous.length;
  const level = () => context.gains[0].gain.targets.at(-1);

  // Atmosphere on, Music at zero: nothing runs.
  settings({ music: 0 });
  ambientAudio(true);
  assert.equal(running(), 0);

  // Music raised: the three notes start, at the chosen level.
  settings({ music: 50 });
  assert.equal(running(), 3);
  assert.ok(level()! > 0);
  settings({ music: 80 });
  assert.equal(running(), 3, 'a level change keeps the same three');

  // Hidden with "mute in background": silent, and back at once.
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(level(), 0);
  assert.equal(running(), 3);
  page.hidden = false;
  page.dispatchEvent(new Event('visibilitychange'));
  assert.ok(level()! > 0);

  // Music to zero: all three stop.
  settings({ music: 0 });
  assert.equal(running(), 0);
  assert.equal(level(), 0);
  settings({ music: 40 });
  assert.equal(running(), 3);

  // Leaving the table: all three stop, and cues still work.
  ambientAudio(false);
  assert.equal(running(), 0);
  assert.equal(level(), 0);
  const before = context.oscillators.length;
  playCue();
  assert.equal(context.oscillators.length, before + 1);
  assert.equal(running(), 0);
  // Changing Music away from a table starts nothing.
  settings({ music: 100 });
  assert.equal(running(), 0);
});
