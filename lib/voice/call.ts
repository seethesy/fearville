import type { VoiceTransport } from './frames.ts';
import { VoiceLine, type LineState, type Timers } from './line.ts';
import type { OpenRoom } from './room.ts';

// A person's side of voice at one table, apart from any screen: where they
// are heard, whom they hear, and every reason for either to stop. Joining is
// one tap; from then on voice follows the conversation, and the microphone is
// off after every move until the person turns it on again. No sound is kept,
// measured or sent anywhere but to the room.

/** What the table shows this seat, as far as voice goes. */
export type VoiceTable = {
  me: string;
  host: boolean;
  transcript: string;
  /** The open connection to the table; none while it is lost. */
  session?: string;
  /** The conversation heard on this very connection, or null for none. */
  channel: string | null;
  visit?: string;
  /** The Storyteller lets this seat speak. */
  speak: boolean;
  /** Who is in this conversation's voice. */
  here: readonly { seat: string; speaker: string }[];
  /** The Storyteller is speaking to everyone, under this id. */
  broadcast?: string;
  /** Seats this person blocked. */
  blocked: readonly string[];
};
export type MicState = 'off' | 'starting' | 'on';
export type CallView = {
  /** The person joined voice and has not left it. */
  joined: boolean;
  /** `waiting`: joined, and there is no conversation to hear just now. */
  state: LineState | 'waiting';
  /** Why voice does not work, in words. */
  error: string;
  /** Something that ended by itself. */
  notice: string;
  mic: MicState;
  /** Why the microphone could not be turned on. */
  micError: string;
  /** The microphone may be turned on here. */
  speak: boolean;
  deaf: boolean;
  /** Seats being heard now, and seats whose microphone is on. */
  talking: readonly string[];
  open: readonly string[];
  /** Seats this person does not hear, and how loud the others are. */
  silenced: readonly string[];
  volumes: Readonly<Record<string, number>>;
  /** The Storyteller's own words to everyone. */
  casting: MicState;
  /** This person hears the Storyteller speaking to everyone. */
  hearsCast: boolean;
  /** The browser plays nothing until the person taps. */
  waitsForTap: boolean;
};
export const NO_CALL: CallView = {
  joined: false,
  state: 'off',
  error: '',
  notice: '',
  mic: 'off',
  micError: '',
  speak: false,
  deaf: false,
  talking: [],
  open: [],
  silenced: [],
  volumes: {},
  casting: 'off',
  hearsCast: false,
  waitsForTap: false,
};
const ELSEWHERE = 'You joined voice on another tab or device.';
const CAST_ENDED = 'You are no longer speaking to everyone.';
const MIC_LOST = 'Your microphone was disconnected.';
const MIC_FAILED: Record<string, string> = {
  NotAllowedError:
    'This page may not use your microphone. Allow it in your browser or phone settings. You can still listen and write.',
  NotFoundError: 'No microphone was found. You can still listen and write.',
  NotReadableError:
    'Another app is using your microphone. Close it and try again.',
};
const MIC_ERROR = 'The microphone could not be turned on. Try again.';
const micError = (error: unknown) =>
  MIC_FAILED[(error as Error | null)?.name ?? ''] ?? MIC_ERROR;

/** The conversation, on this connection and visit, in one word. */
const keyOf = (t: VoiceTable, channel: string) =>
  [t.session, t.transcript, channel, t.visit ?? ''].join('|');

export class VoiceCall {
  private table: VoiceTable | null = null;
  private view = NO_CALL;
  private listeners = new Set<() => void>();
  /** The conversation this person is in. */
  private own: VoiceLine;
  /** The Storyteller's words to everyone: spoken here, or heard here. */
  private cast: VoiceLine;
  /** The Storyteller had muted this seat when its place was taken. */
  private wasMuted = false;
  private wantMic = false;
  private wantCast = false;
  /** Counts the times a microphone was asked for: an older one stays shut. */
  private press = 0;
  private microphone?: string;
  private speaker = '';
  private stopped = false;
  constructor(options: {
    transport: VoiceTransport;
    open: OpenRoom;
    timers?: Timers;
  }) {
    const { transport, open } = options;
    const timers = options.timers ?? {
      set: (run, ms) => setTimeout(run, ms),
      clear: (timer) => clearTimeout(timer as number),
    };
    this.own = new VoiceLine({
      transport,
      open,
      timers,
      returns: () => true,
      changed: () => this.ownChanged(),
      events: {
        unsteady: () => this.setMic(false),
        talking: (speakers) => this.show({ talking: this.seats(speakers) }),
        open: (speakers) => this.show({ open: this.seats(speakers) }),
        micLost: () => {
          this.setMic(false);
          this.show({ micError: MIC_LOST });
        },
        waiting: (waitsForTap) => this.show({ waitsForTap }),
      },
    });
    this.cast = new VoiceLine({
      transport,
      open,
      timers,
      // A broadcast that breaks off is over: the Storyteller starts another.
      returns: () => !this.wantCast,
      changed: () => this.castChanged(),
      events: {
        unsteady: () => this.endCast(CAST_ENDED),
        talking: () => undefined,
        open: () => undefined,
        micLost: () => this.endCast(MIC_LOST),
        waiting: (waitsForTap) => this.show({ waitsForTap }),
      },
    });
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  snapshot = () => this.view;
  private show(change: Partial<CallView>) {
    const { view } = this;
    const same = (Object.keys(change) as (keyof CallView)[]).every(
      (key) => JSON.stringify(view[key]) === JSON.stringify(change[key]),
    );
    if (same) return;
    this.view = { ...view, ...change };
    for (const listener of this.listeners) listener();
  }
  private seats(speakers: readonly string[]) {
    return (this.table?.here ?? [])
      .filter((x) => speakers.includes(x.speaker))
      .map((x) => x.seat);
  }

  /** The table changed, or this connection to it did. */
  update(table: VoiceTable | null) {
    if (this.stopped) return;
    this.table = table;
    // A mute stops the microphone here, before the table has ended the place.
    if (!table?.speak) this.setMic(false);
    if (table && !table.speak) this.wasMuted = true;
    this.follow();
    if (!table) return;
    const speakers = table.here.map((x) => x.speaker);
    // Somebody joined for this seat, and it was not this line.
    const other = table.here.some(
      (x) => x.seat === table.me && !this.own.knows(x.speaker),
    );
    if (other && this.view.state !== 'joining' && this.view.joined) {
      this.leave();
      this.show({ notice: ELSEWHERE });
      return;
    }
    this.own.shown(speakers);
    this.renew();
    if (this.wantCast)
      this.cast.shown(table.broadcast ? [table.broadcast] : []);
    this.hear();
  }
  /** A lifted mute needs a new pass. The microphone stays off with it. */
  private renew() {
    const { at } = this.own;
    if (!this.wasMuted || !this.table?.speak || !at?.ready) return;
    this.wasMuted = false;
    if (!at.place.speak) this.own.again();
  }
  /** Be where the person is, if they joined voice. */
  private follow() {
    const { table } = this;
    const live = table?.session ? table : null;
    const channel = this.view.joined && live ? live.channel : null;
    this.own.want(
      live && channel
        ? { key: keyOf(live, channel), transcript: live.transcript, channel }
        : null,
    );
    if (this.wantCast && !live) this.endCast(CAST_ENDED);
    this.followCast();
    this.ownChanged();
  }
  /** Hear the Storyteller speak to everyone, from wherever the person is. */
  private followCast() {
    const { table } = this;
    if (!table || table.host) {
      if (!this.wantCast) this.cast.want(null);
      return;
    }
    const hears =
      !!table.broadcast && this.own.state === 'on' && !this.view.deaf;
    this.cast.want(
      hears
        ? {
            // The place in one's own conversation carries it, so a new place
            // there is a new one here.
            key: [table.broadcast, this.own.at!.place.speaker].join('|'),
            transcript: table.transcript,
            channel: 'broadcast',
          }
        : null,
    );
  }
  private ownChanged() {
    const { own } = this;
    if (own.state !== 'on') this.quiet();
    this.followCast();
    this.show({
      state: this.view.joined && own.state === 'off' ? 'waiting' : own.state,
      error: own.error,
      speak: own.state === 'on' && !!own.at?.place.speak,
      ...(own.state !== 'on' && { talking: [], open: [], waitsForTap: false }),
    });
    this.hear();
    this.renew();
  }
  /** Receive the people of this conversation, except those shut out here. */
  private hear() {
    const { table, view } = this;
    const { at } = this.own;
    if (!table || !at) return;
    const heard = view.deaf
      ? []
      : table.here.filter(
          (x) =>
            x.seat !== table.me &&
            !table.blocked.includes(x.seat) &&
            !view.silenced.includes(x.seat),
        );
    for (const { seat, speaker } of heard)
      at.room.volume(speaker, view.volumes[seat] ?? 1);
    at.room.output(this.speaker);
    at.room.hear(heard.map((x) => x.speaker));
    this.hearCast();
  }
  private hearCast() {
    const { at } = this.cast;
    const { broadcast, host } = this.table ?? {};
    if (!at || host || !broadcast) return;
    at.room.output(this.speaker);
    at.room.hear([broadcast]);
  }

  /** Join voice: from now on it follows the person's conversation. */
  join() {
    if (this.stopped) return;
    this.show({ joined: true, error: '', notice: '', micError: '' });
    if (this.own.state === 'failed') this.own.again();
    else this.follow();
  }
  /** Leave voice altogether. */
  leave() {
    this.quiet();
    this.endCast();
    this.show({ joined: false, notice: '', micError: '', deaf: false });
    this.follow();
  }
  /** Turn the microphone on or off. Off is at once, whatever is under way. */
  setMic(on: boolean) {
    if (!on) return this.quiet();
    const { at } = this.own;
    if (this.wantMic || !at?.ready || !at.place.speak || this.view.deaf) return;
    if (this.wantCast) return;
    this.wantMic = true;
    const press = ++this.press;
    const { room } = at;
    const still = () =>
      this.wantMic && this.press === press && this.own.at?.room === room;
    this.show({ mic: 'starting', micError: '' });
    room.speak(still, this.microphone).then(
      (open) => {
        if (still()) this.show({ mic: open ? 'on' : 'off' });
      },
      (error) => {
        if (!still()) return;
        this.quiet();
        this.show({ micError: micError(error) });
      },
    );
  }
  private quiet() {
    this.wantMic = false;
    this.own.at?.room.hush();
    this.show({ mic: 'off' });
  }
  /** Hear nobody and be heard by nobody. Undone, only the hearing returns. */
  setDeaf(deaf: boolean) {
    if (deaf) {
      this.quiet();
      this.endCast();
    }
    this.show({ deaf });
    this.followCast();
    this.hear();
  }
  /** Not hear one seat, on this device. */
  silence(seat: string, silenced: boolean) {
    const others = this.view.silenced.filter((x) => x !== seat);
    this.show({ silenced: silenced ? [...others, seat] : others });
    this.hear();
  }
  setVolume(seat: string, level: number) {
    this.show({ volumes: { ...this.view.volumes, [seat]: level } });
    this.hear();
  }

  /** The Storyteller alone: speak to everyone, or stop. */
  setCast(on: boolean) {
    const { table } = this;
    if (!on) return this.endCast();
    if (this.stopped || this.wantCast || !table?.host || !table.session) return;
    this.quiet();
    this.wantCast = true;
    this.press++;
    this.show({ casting: 'starting', notice: '', micError: '' });
    this.cast.want({
      key: String(this.press),
      transcript: table.transcript,
      channel: 'broadcast',
    });
  }
  private endCast(notice = '') {
    if (!this.wantCast) return;
    this.wantCast = false;
    this.cast.want(null);
    this.show({ casting: 'off', ...(notice && { notice }) });
  }
  private castChanged() {
    const { cast } = this;
    if (!this.wantCast) {
      this.show({ hearsCast: cast.state === 'on' });
      return this.hearCast();
    }
    if (cast.state === 'failed') return this.endCast(cast.error || CAST_ENDED);
    if (cast.state !== 'on' || !cast.at) return;
    const { room } = cast.at;
    const still = () => this.wantCast && cast.at?.room === room;
    room.speak(still, this.microphone).then(
      (open) => {
        if (!still()) return;
        if (open) this.show({ casting: 'on' });
        else this.endCast(CAST_ENDED);
      },
      (error) => {
        if (still()) this.endCast(micError(error));
      },
    );
  }

  /** Use another microphone. One that is on goes off first. */
  pickMicrophone(id: string) {
    this.quiet();
    this.endCast();
    this.microphone = id || undefined;
  }
  pickSpeaker(id: string) {
    this.speaker = id;
    this.hear();
    this.hearCast();
  }
  /** Start playing after the browser asked for a tap. */
  play() {
    this.own.at?.room.play();
    this.cast.at?.room.play();
  }
  dismiss() {
    this.show({ notice: '' });
  }
  /** The table is on the screen, for the first time or again. */
  start() {
    this.stopped = false;
  }
  /** The table is gone from the screen: everything ends now. */
  stop() {
    this.leave();
    this.stopped = true;
  }
}
