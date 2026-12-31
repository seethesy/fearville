import {
  VOICE_UNANSWERED as LOST,
  type VoicePlace,
  type VoiceTransport,
} from './frames.ts';
import type { OpenRoom, RoomEvents, VoiceRoom } from './room.ts';

/** The voice this line should be in. Another object is another place. */
export type Wanted = { key: string; transcript: string; channel: string };
export type LineState = 'off' | 'joining' | 'on' | 'failed';
export type Timers = {
  set: (run: () => void, ms: number) => unknown;
  clear: (timer: unknown) => void;
};
type At = { place: VoicePlace; room: VoiceRoom; ready: boolean; seen: boolean };

/** Waits before each new try; after the last, the person tries again. */
export const RETRIES = [300, 2_000, 8_000];
/** A connection that lasted this long starts the tries anew. */
const STEADY_MS = 10_000;

/**
 * One connection to a voice room, kept where it is wanted: it asks the table
 * for a place, connects with the pass, and starts over when the place or the
 * connection ends. Whatever it had is over at once when something else is
 * wanted, before anything new begins, and an answer that arrives too late is
 * dropped. One request runs at a time, so what the table has last is what
 * this line asked last.
 */
export class VoiceLine {
  state: LineState = 'off';
  error = '';
  at?: At;
  private wanted: Wanted | null = null;
  /** The table may have given this seat a place that nobody uses. */
  private holds?: Wanted;
  private running = false;
  private tries = 0;
  private timer: unknown;
  private steady: unknown;
  /** The ids the table showed last. An arrival is shown before its pass comes. */
  private lately: readonly string[] = [];
  /** Every speaker id this seat was given here. */
  private mine = new Set<string>();
  private options: {
    transport: VoiceTransport;
    open: OpenRoom;
    /** Whether it comes back by itself; if not, a loss is the end. */
    returns: () => boolean;
    events: Omit<RoomEvents, 'lost'>;
    changed: () => void;
    timers: Timers;
  };
  constructor(options: VoiceLine['options']) {
    this.options = options;
  }

  /** Be in this voice, or in none. The same key changes nothing. */
  want(wanted: Wanted | null) {
    if (wanted?.key === this.wanted?.key) return;
    this.tries = 0;
    this.begin(wanted);
  }
  /** Leave the place there is and take a new one in the same voice. */
  again() {
    if (!this.wanted) return;
    this.tries = 0;
    this.begin({ ...this.wanted });
  }
  /** Whether `speaker` is an id this seat was given on this line. */
  knows(speaker: string) {
    return this.mine.has(speaker);
  }
  /**
   * The ids the table shows in this voice now. When this line's own was among
   * them and is no more, its place has ended, and so does its sound.
   */
  shown(speakers: readonly string[]) {
    this.lately = speakers;
    const { at } = this;
    if (!at) return;
    if (speakers.includes(at.place.speaker)) at.seen = true;
    else if (at.seen) this.over();
  }

  private begin(wanted: Wanted | null) {
    this.hangUp();
    this.wanted = wanted;
    this.error = '';
    this.state = wanted ? 'joining' : 'off';
    this.options.changed();
    void this.run();
  }
  private hangUp() {
    this.options.timers.clear(this.timer);
    this.options.timers.clear(this.steady);
    this.timer = undefined;
    const { at } = this;
    this.at = undefined;
    at?.room.close();
  }
  /** The place or the connection ended without being asked for. */
  private over(error = LOST) {
    this.hangUp();
    if (!this.wanted) return;
    // Another object, so whatever still runs for the old place is dropped.
    this.wanted = { ...this.wanted };
    const wait = this.options.returns() ? RETRIES[this.tries++] : undefined;
    this.state = wait === undefined ? 'failed' : 'joining';
    this.error = wait === undefined ? error : '';
    if (wait !== undefined)
      this.timer = this.options.timers.set(() => {
        this.timer = undefined;
        void this.run();
      }, wait);
    this.options.changed();
  }

  private async run() {
    if (this.running) return;
    this.running = true;
    try {
      while (this.next()) await this.step();
    } finally {
      this.running = false;
    }
  }
  /** Something is left to do: a place to give up, or one to take. */
  private next() {
    if (!this.wanted) return !!this.holds;
    return this.state === 'joining' && !this.at && this.timer === undefined;
  }
  private async step() {
    const { transport, open } = this.options;
    const wanted = this.wanted;
    if (!wanted) {
      const { transcript, channel } = this.holds!;
      this.holds = undefined;
      await transport.ask({
        id: crypto.randomUUID(),
        transcript,
        channel,
        leave: true,
      });
      return;
    }
    const current = () => this.wanted === wanted;
    const { transcript, channel } = wanted;
    let room: VoiceRoom | undefined;
    try {
      // First, so a pass is not getting old while the service's client loads.
      const events: RoomEvents = {
        ...this.options.events,
        lost: () => {
          if (this.at?.room === room) this.over();
        },
      };
      room = await open(events);
      if (!current()) return room.close();
      const answer = await transport.ask({
        id: crypto.randomUUID(),
        transcript,
        channel,
      });
      // Without an answer the table may still have given it, or be about to.
      if (answer.ok || answer.error === LOST) this.holds = wanted;
      if (!current()) return room.close();
      if (!answer.ok) {
        room.close();
        return this.over(answer.error);
      }
      if (answer.left) return room.close();
      this.mine.add(answer.speaker);
      const seen = this.lately.includes(answer.speaker);
      this.at = { place: answer, room, ready: false, seen };
      await room.connect(answer);
      if (!current() || this.at?.room !== room) return;
      this.at.ready = true;
      this.state = 'on';
      this.steady = this.options.timers.set(() => {
        this.tries = 0;
      }, STEADY_MS);
      this.options.changed();
    } catch {
      room?.close();
      if (current()) this.over();
    }
  }
}
