// The browser half of the voice trial. Each speaker sends one steady tone of
// its own, made here and never recorded, and each listener reports which tones
// reach it. What a listener hears is read from the sound itself, not from what
// the service says it delivered.
import { Room, RoomEvent, Track } from 'livekit-client';
import { SPEECH } from '../../lib/voice/options.ts';

const audio = new AudioContext({ sampleRate: 48_000 });
const people = new Map();
/**
 * A tone that arrives measures about -30 dB. The codec spreads each tone a
 * little, which reaches -57 dB at its neighbour, so the line lies between.
 */
const AUDIBLE = -45;
/** Rewrites the service's address so packets pass through the lossy relay. */
let relay = null;
const redirect = (text) =>
  text
    ?.split(/\r?\n/)
    .filter((line) => !/candidate:.* tcp /i.test(line))
    .join('\r\n')
    .replaceAll(` ${relay.from} typ`, ` ${relay.to} typ`);
/* oxlint-disable typescript/unbound-method, typescript/no-deprecated -- The
   browser's own two methods, called on the connection they were taken from. */
const PC = RTCPeerConnection.prototype;
const addIceCandidate = PC.addIceCandidate;
PC.addIceCandidate = function add(candidate) {
  if (!relay || !candidate?.candidate)
    return addIceCandidate.call(this, candidate);
  const text = redirect(candidate.candidate);
  if (!text) return Promise.resolve();
  return addIceCandidate.call(this, {
    ...(candidate.toJSON?.() ?? candidate),
    candidate: text,
  });
};
const setRemoteDescription = PC.setRemoteDescription;
PC.setRemoteDescription = function set(description) {
  return setRemoteDescription.call(
    this,
    relay
      ? { type: description.type, sdp: redirect(description.sdp) }
      : description,
  );
};
/* oxlint-enable typescript/unbound-method, typescript/no-deprecated */

function tone(frequency) {
  const from = audio.createOscillator();
  const level = audio.createGain();
  level.gain.value = 0.15;
  from.frequency.value = frequency;
  const to = audio.createMediaStreamDestination();
  from.connect(level).connect(to);
  from.start();
  return to.stream.getAudioTracks()[0];
}
function ear() {
  const analyser = audio.createAnalyser();
  analyser.fftSize = 16_384;
  analyser.smoothingTimeConstant = 0;
  return analyser;
}
window.trial = {
  relay(value) {
    relay = value;
  },
  async join({ id, url, token, frequency, microphone }) {
    await audio.resume();
    const room = new Room({ adaptiveStream: false, dynacast: false });
    const person = { room, ear: ear(), events: [], players: [] };
    people.set(id, person);
    const note = (kind) => (detail) =>
      person.events.push({
        kind,
        at: performance.now(),
        detail: String(detail ?? ''),
      });
    this.listen(room, person);
    room
      .on(RoomEvent.Disconnected, note('disconnected'))
      .on(RoomEvent.Reconnecting, note('reconnecting'))
      .on(RoomEvent.SignalReconnecting, note('signal-reconnecting'))
      .on(RoomEvent.Reconnected, note('reconnected'));
    const start = performance.now();
    await room.connect(url, token, { maxRetries: 0 });
    person.joined = performance.now() - start;
    if (frequency) await this.speak(id, frequency);
    if (microphone) await room.localParticipant.setMicrophoneEnabled(true);
    return person.joined;
  },
  /** Joins a second room, to listen only, through the same ears. */
  async join2(id, url, token) {
    const room = new Room({ adaptiveStream: false, dynacast: false });
    const person = people.get(id);
    this.listen(room, person);
    await room.connect(url, token, { maxRetries: 0 });
    person.second = room;
  },
  listen(room, person) {
    room.on(RoomEvent.TrackSubscribed, (track) => {
      // Chromium plays a received track only while an element holds it.
      const player = new Audio();
      player.muted = true;
      player.srcObject = new MediaStream([track.mediaStreamTrack]);
      void player.play();
      person.players.push(player);
      audio.createMediaStreamSource(player.srcObject).connect(person.ear);
    });
  },
  async speak(id, frequency) {
    await people.get(id).room.localParticipant.publishTrack(tone(frequency), {
      ...SPEECH,
      source: Track.Source.Microphone,
    });
  },
  /** How loud each named tone is at this person's ears, in decibels. */
  levels(id, tones) {
    const person = people.get(id);
    const bins = new Float32Array(person.ear.frequencyBinCount);
    person.ear.getFloatFrequencyData(bins);
    const width = audio.sampleRate / person.ear.fftSize;
    return tones.map((frequency) => {
      const at = Math.round(frequency / width);
      return Math.max(...bins.slice(at - 3, at + 4));
    });
  },
  /** The named tones this person can hear right now. */
  hears(id, tones) {
    const levels = this.levels(id, tones);
    return tones.filter((_, i) => levels[i] > AUDIBLE);
  },
  events: (id) => people.get(id).events,
  /** The pass the service itself renewed for a connected person. */
  renewed: (id) => people.get(id).room.engine.token,
  state: (id) => people.get(id).room.state,
  now: () => performance.now(),
  /** Bytes and packets since the connection began, both directions. */
  async stats(id) {
    const engine = people.get(id).room.engine;
    const total = {
      up: 0,
      down: 0,
      lost: 0,
      received: 0,
      concealed: 0,
      samples: 0,
    };
    for (const transport of [
      engine.pcManager?.publisher,
      engine.pcManager?.subscriber,
    ]) {
      const report = await transport?.getStats();
      report?.forEach((row) => {
        if (row.type === 'transport') {
          total.up += row.bytesSent;
          total.down += row.bytesReceived;
        }
        if (row.type === 'inbound-rtp' && row.kind === 'audio') {
          total.lost += row.packetsLost;
          total.received += row.packetsReceived;
          total.concealed += row.concealedSamples ?? 0;
          total.samples += row.totalSamplesReceived ?? 0;
        }
      });
    }
    return total;
  },
  /** Cuts only the control connection, as a dropped network does. */
  dropSignal(id) {
    people.get(id).room.simulateScenario('signal-reconnect');
  },
  async leave(id) {
    const person = people.get(id);
    people.delete(id);
    await person?.room.disconnect();
    await person?.second?.disconnect();
  },
  async leaveAll() {
    await Promise.all([...people.keys()].map((id) => this.leave(id)));
  },
};
