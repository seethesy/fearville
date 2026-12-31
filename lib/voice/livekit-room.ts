import {
  DisconnectReason,
  Room,
  RoomEvent,
  setLogLevel,
  Track,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
} from 'livekit-client';
import type { VoicePlace } from './frames.ts';
import { CAPTURE, SPEECH } from './options.ts';
import type { OpenRoom, RoomEvents, VoiceRoom } from './room.ts';

// The voice service's client behind the call. It is loaded when someone joins
// voice, never with the page. Nothing here records, measures or reports what
// is said, and the client's own log is off.
setLogLevel('silent');

/** Short breaks are mended here; after that the table is asked again. */
const MEND = [200, 600, 1_500];

class LiveKitRoom implements VoiceRoom {
  private room = new Room({
    adaptiveStream: false,
    dynacast: false,
    disconnectOnPageLeave: true,
    stopLocalTrackOnUnpublish: true,
    reconnectPolicy: {
      nextRetryDelayInMs: ({ retryCount }) => MEND[retryCount] ?? null,
    },
  });
  private events: RoomEvents;
  /** The speakers the table named, less those shut out on this device. */
  private heard = new Set<string>();
  private asked = new WeakSet<RemoteTrackPublication>();
  private levels = new Map<string, number>();
  private mics = new Set<MediaStreamTrack>();
  private sink = '';
  private closed = false;

  constructor(events: RoomEvents) {
    this.events = events;
    const open = () => this.tellOpen();
    this.room
      .on(RoomEvent.TrackPublished, (_publication, person) => {
        this.receive(person);
        open();
      })
      .on(RoomEvent.TrackUnpublished, open)
      .on(RoomEvent.TrackMuted, open)
      .on(RoomEvent.TrackUnmuted, open)
      .on(RoomEvent.ParticipantDisconnected, open)
      .on(RoomEvent.TrackSubscribed, (track, _publication, person) =>
        this.sound(track, person),
      )
      .on(RoomEvent.TrackUnsubscribed, silence)
      .on(RoomEvent.ActiveSpeakersChanged, (people) =>
        events.talking(people.map((person) => person.identity)),
      )
      .on(RoomEvent.AudioPlaybackStatusChanged, () =>
        events.waiting(!this.room.canPlaybackAudio),
      )
      .on(RoomEvent.Reconnecting, () => events.unsteady())
      .on(RoomEvent.Disconnected, (reason) => {
        if (this.closed || reason === DisconnectReason.CLIENT_INITIATED) return;
        this.close();
        events.lost();
      });
  }

  async connect({ url, pass }: VoicePlace) {
    // Nothing is received that `hear` did not name.
    await this.room.connect(url, pass, { autoSubscribe: false, maxRetries: 1 });
    if (this.closed) {
      void this.room.disconnect();
      throw new Error('Closed.');
    }
    for (const person of this.room.remoteParticipants.values())
      this.receive(person);
    this.tellOpen();
  }

  hear(speakers: readonly string[]) {
    this.heard = new Set(speakers);
    for (const person of this.room.remoteParticipants.values())
      this.receive(person);
  }
  private receive(person: RemoteParticipant) {
    const wanted = this.heard.has(person.identity);
    for (const publication of person.audioTrackPublications.values()) {
      if (wanted !== this.asked.has(publication)) {
        publication.setSubscribed(wanted);
        if (wanted) this.asked.add(publication);
        else this.asked.delete(publication);
      }
      const track = publication.track as RemoteTrack | undefined;
      if (!track) continue;
      // Here at once, whenever the service gets to it.
      if (!wanted) silence(track);
      else if (!track.attachedElements.length) this.sound(track, person);
    }
  }
  private sound(track: RemoteTrack, person: RemoteParticipant) {
    if (track.kind !== Track.Kind.Audio || !this.heard.has(person.identity))
      return;
    const player = track.attach();
    player.hidden = true;
    document.body.appendChild(player);
    if (this.sink) sendTo(player, this.sink);
    player.volume = this.levels.get(person.identity) ?? 1;
  }
  private players() {
    return [...this.room.remoteParticipants.values()].flatMap((person) =>
      [...person.audioTrackPublications.values()].flatMap((publication) =>
        (publication.track?.attachedElements ?? []).map((player) => ({
          player,
          speaker: person.identity,
        })),
      ),
    );
  }
  volume(speaker: string, level: number) {
    if (this.levels.get(speaker) === level) return;
    this.levels.set(speaker, level);
    for (const x of this.players())
      if (x.speaker === speaker) x.player.volume = level;
  }
  output(speaker: string) {
    if (this.sink === speaker) return;
    this.sink = speaker;
    for (const { player } of this.players()) sendTo(player, speaker);
  }
  play() {
    void this.room.startAudio().catch(() => undefined);
  }
  private tellOpen() {
    this.events.open(
      [...this.room.remoteParticipants.values()]
        .filter((person) =>
          [...person.audioTrackPublications.values()].some((x) => !x.isMuted),
        )
        .map((person) => person.identity),
    );
  }

  async speak(still: () => boolean, microphone?: string) {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        ...CAPTURE,
        channelCount: 1,
        ...(microphone && { deviceId: { ideal: microphone } }),
      },
    });
    const [track] = stream.getAudioTracks();
    if (this.closed || !still()) {
      track.stop();
      return false;
    }
    this.mics.add(track);
    track.addEventListener('ended', () => {
      if (!this.mics.has(track)) return;
      this.shut(track);
      this.events.micLost();
    });
    try {
      await this.room.localParticipant.publishTrack(track, {
        ...SPEECH,
        source: Track.Source.Microphone,
      });
    } catch (error) {
      this.shut(track);
      throw error;
    }
    if (this.mics.has(track) && still()) return true;
    // It was turned off while it was being published.
    this.shut(track);
    return false;
  }
  /** The device closes first, so nothing more is heard whatever comes after. */
  private shut(track: MediaStreamTrack) {
    this.mics.delete(track);
    track.stop();
    void this.room.localParticipant
      .unpublishTrack(track, true)
      .catch(() => undefined);
  }
  hush() {
    for (const track of this.mics) this.shut(track);
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    for (const track of this.mics) track.stop();
    this.mics.clear();
    this.heard.clear();
    for (const person of this.room.remoteParticipants.values())
      for (const { track } of person.audioTrackPublications.values())
        if (track) silence(track as RemoteTrack);
    this.room.removeAllListeners();
    void this.room.disconnect().catch(() => undefined);
  }
}

function silence(track: RemoteTrack) {
  for (const player of track.detach()) player.remove();
}
/** Not every browser lets a page choose where it plays. */
function sendTo(player: HTMLMediaElement, sink: string) {
  if ('setSinkId' in player) void player.setSinkId(sink).catch(() => undefined);
}

export const openRoom: OpenRoom = (events) =>
  Promise.resolve(new LiveKitRoom(events));
