import type { VoicePlace } from './frames.ts';

// One connection to one voice room, as the call (./call.ts) uses it. The
// voice service's own client stands behind it (./livekit-room.ts), and a test
// puts a room of its own in its place.

/** What a room tells the call, for as long as it is open. */
export type RoomEvents = {
  /** The connection ended without being closed from here. */
  lost(): void;
  /** The connection is being mended: nobody can say what still gets through. */
  unsteady(): void;
  /** Who is being heard now, by speaker id. */
  talking(speakers: string[]): void;
  /** Whose microphone is on, by speaker id. */
  open(speakers: string[]): void;
  /** The microphone in use went away. */
  micLost(): void;
  /** The browser plays nothing until the person taps. */
  waiting(waiting: boolean): void;
};
export type VoiceRoom = {
  connect(place: VoicePlace): Promise<void>;
  /** Receive exactly these speakers, whether or not they are here yet. */
  hear(speakers: readonly string[]): void;
  /** How loud one speaker plays here, 0 to 1. */
  volume(speaker: string, level: number): void;
  /**
   * Open the microphone and send it. `still` is asked again after each wait,
   * and a "no" closes the microphone unheard. Whether it is on now.
   */
  speak(still: () => boolean, microphone?: string): Promise<boolean>;
  /** Close the microphone, at once. */
  hush(): void;
  /** Play through this output. */
  output(speaker: string): void;
  /** Start playing after a tap. */
  play(): void;
  /** End everything about this room at once: microphone, sound, connection. */
  close(): void;
};
export type OpenRoom = (events: RoomEvents) => Promise<VoiceRoom>;
