import { haptic, isNativeShell } from '../../lib/native/bridge.ts';
import { ALARM_BEAT_MS, alarmBell } from '../../lib/sound/alarm.ts';
import { soundUrl } from '../../lib/sound/files.ts';
import { audioSession } from './audio-session.ts';
import {
  audioActivated,
  audioContext,
  onAudioChange,
  resumeAudio,
  whenAudioReady,
} from './audio.ts';
import { holdMusic } from './music.ts';
import { announceSound, soundBuffer } from './sound.ts';

// The alarm of a timer that ran out, over and over until the table moves on.
// Unlike every other sound it is not the player's to turn down: it plays at
// full gain whatever the volumes, mutes and mute in background say, and with
// an iPhone's silent switch on. A page that may not sound yet (no tap since it
// loaded) rings from the first tap. Which devices ring is `alarmDeadline` in
// lib/sound/alarm.ts.

const EVENT = 'timer.alarm';
/** The event's file has this long to load before the app's own bell rings. */
const FILE_WAIT_MS = 500;
const FADE_SECONDS = 0.03;

let ringing = false;
let playing: { source: AudioBufferSourceNode; gain: GainNode } | undefined;
let beat: ReturnType<typeof setInterval> | undefined;
let unfollow: (() => void) | undefined;
let bell: AudioBuffer | undefined;
let prepared = false;

/** Load the event's file ahead of the timer, where there is one. */
export function prepareAlarm() {
  const url = soundUrl(EVENT);
  if (!url || prepared) return;
  prepared = true;
  whenAudioReady((context) => void soundBuffer(url, context));
}

/** Ring until the returned function is called. */
export function ringAlarm() {
  if (!ringing) {
    ringing = true;
    announceSound({ event: EVENT });
    audioSession('alarm', true);
    holdMusic(true);
    // A first tap makes the audio context, which is when the bell can start.
    unfollow = onAudioChange(sound);
    sound();
    pulse();
    beat = setInterval(pulse, ALARM_BEAT_MS);
  }
  return silence;
}

function silence() {
  if (!ringing) return;
  ringing = false;
  clearInterval(beat);
  unfollow?.();
  hush();
  audioSession('alarm', false);
  holdMusic(false);
}

function sound() {
  if (!ringing || playing) return;
  const context = audioContext();
  if (!context) return;
  const url = soundUrl(EVENT);
  if (!url) return loop(context, ownBell(context));
  void soundBuffer(url, context).then((file) =>
    loop(context, file ?? ownBell(context)),
  );
  setTimeout(() => loop(context, ownBell(context)), FILE_WAIT_MS);
}

function ownBell(context: AudioContext) {
  if (bell) return bell;
  try {
    const samples = alarmBell(context.sampleRate);
    const made = context.createBuffer(1, samples.length, context.sampleRate);
    made.copyToChannel(samples, 0);
    bell = made;
  } catch {
    /* The phone still vibrates and says that time is up. */
  }
  return bell;
}

/** Play the bell round and round; a context still waking starts it late. */
function loop(context: AudioContext, buffer: AudioBuffer | undefined) {
  if (!ringing || playing || !buffer) return;
  try {
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = true;
    gain.gain.value = 1;
    source.connect(gain);
    gain.connect(context.destination);
    source.start();
    playing = { source, gain };
  } catch {
    /* The next change of the page's audio tries again. */
  }
  void resumeAudio();
}

function hush() {
  if (!playing) return;
  const { source, gain } = playing;
  playing = undefined;
  try {
    const at = gain.context.currentTime;
    gain.gain.setValueAtTime(1, at);
    gain.gain.linearRampToValueAtTime(0, at + FADE_SECONDS);
    source.stop(at + FADE_SECONDS);
  } catch {
    /* Already ended. */
  }
}

/** Once a beat: the phone's pulse, and a context the system stopped (a call,
 * another app's sound) is asked to run again. */
function pulse() {
  // Before a tap a browser only logs that it blocked the vibration.
  if (audioActivated() || isNativeShell()) haptic('alarm');
  if (playing) void resumeAudio();
}
