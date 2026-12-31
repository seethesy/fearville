import {
  parseDeltaEnvelope,
  parseViewEnvelope,
  type ViewEnvelope,
  type ActionAck,
} from './socket-protocol.ts';
import { applyDelta } from './view-delta.ts';
import type { GameView } from './view.ts';
import type { Command } from './types.ts';
import {
  parseTextFrame,
  unsentText,
  type TextAck,
  type TextDelivery,
  type TextRequest,
} from './online/text.ts';
import {
  parseVoiceAnswer,
  VOICE_UNANSWERED,
  type VoiceAnswer,
  type VoiceRequest,
} from '../voice/frames.ts';
export const FALLBACK_POLL_MS = 30_000;
/** How long an open socket has to answer a ping before it is replaced. */
export const RESUME_PROBE_MS = 2000;
export type ConnectionPhase =
  | 'connecting'
  | 'live'
  | 'reconnecting'
  | 'offline';
type Transport = Pick<
  WebSocket,
  | 'readyState'
  | 'send'
  | 'close'
  | 'onopen'
  | 'onclose'
  | 'onerror'
  | 'onmessage'
>;
export type ConnectionOptions = {
  code: string;
  me: string;
  connect: () => Transport;
  poll: () => Promise<void>;
  view: (frame: ViewEnvelope) => void;
  status: (open: boolean) => void;
  phase?: (phase: ConnectionPhase) => void;
  /**
   * The id the server gave the open connection, or undefined once it is
   * gone. Every connection gets a new one.
   */
  session?: (session: string | undefined) => void;
  /** Text the table passed on from an Online Play conversation. */
  text?: (frame: TextDelivery) => void;
  version?: () => number;
  random?: () => number;
  setTimer?: typeof setTimeout;
  clearTimer?: typeof clearTimeout;
};
type PendingAction = {
  command: Command;
  promise: Promise<ActionAck>;
  resolve: (ack: ActionAck) => void;
  reject: (error: Error) => void;
};
export function reconnectDelay(failures: number, random = Math.random()) {
  return (
    Math.min(5000, 250 * 2 ** Math.min(failures, 5)) * (0.8 + random * 0.2)
  );
}
/** What a request for voice comes to when the table did not answer it. */
export const unansweredVoice = (id: string): VoiceAnswer => ({
  type: 'voice',
  id,
  ok: false,
  error: VOICE_UNANSWERED,
});
// A single ordered queue retains ids until ack, including when a socket dies
// after commit. It waits for a current authorized view before replaying.
export class TableConnection {
  private options: ConnectionOptions;
  private socket?: Transport;
  private stopped = true;
  private open = false;
  private failures = 0;
  private version = 0;
  // The last view received on this socket, which deltas apply to.
  private current?: GameView;
  private resyncing = false;
  private polling = false;
  private recovering = false;
  private pending = new Map<string, PendingAction>();
  // Text sent and not yet answered. It is never replayed: an unanswered
  // message is refused, and its sender says it again with the same id.
  private said = new Map<string, (ack?: TextAck) => void>();
  // The same for a place in voice.
  private asked = new Map<string, (answer?: VoiceAnswer) => void>();
  private inFlight?: string;
  private pollTimer?: ReturnType<typeof setTimeout>;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private handshakeTimer?: ReturnType<typeof setTimeout>;
  private actionTimer?: ReturnType<typeof setTimeout>;
  private bannerTimer?: ReturnType<typeof setTimeout>;
  private offlineTimer?: ReturnType<typeof setTimeout>;
  // The ping an open socket was asked to answer on resume.
  private probe?: string;
  private probes = 0;
  private probeTimer?: ReturnType<typeof setTimeout>;
  constructor(options: ConnectionOptions) {
    this.options = options;
  }
  // Headless clients can learn their seat from the authenticated handshake.
  // A browser's known identity can never be replaced by a received frame.
  setIdentity(me: string) {
    if (!this.options.me && typeof me === 'string' && me) this.options.me = me;
  }
  private setTimer(fn: () => void, ms: number) {
    return (this.options.setTimer ?? setTimeout)(fn, ms);
  }
  private clearTimer(timer?: ReturnType<typeof setTimeout>) {
    if (timer !== undefined) (this.options.clearTimer ?? clearTimeout)(timer);
  }
  start() {
    this.stopped = false;
    this.offline();
    void this.poll();
    if (this.options.code) this.connect();
  }
  private async poll() {
    this.clearTimer(this.pollTimer);
    this.pollTimer = undefined;
    if (this.stopped || this.polling) return;
    this.polling = true;
    try {
      await this.options.poll();
    } catch {
      /* parent reports HTTP errors */
    } finally {
      this.polling = false;
      if (!this.stopped && !this.open)
        this.pollTimer = this.setTimer(
          () => void this.poll(),
          FALLBACK_POLL_MS,
        );
    }
  }
  private connect() {
    if (this.stopped || !this.options.code) return;
    this.clearTimer(this.retryTimer);
    let socket: Transport;
    try {
      socket = this.options.connect();
    } catch {
      this.down();
      return;
    }
    this.socket = socket;
    this.handshakeTimer = this.setTimer(() => {
      if (!this.open) {
        this.detach();
        this.down();
      }
    }, 10000);
    socket.onopen = () => {
      if (this.stopped || this.socket !== socket) return;
      try {
        socket.send(
          JSON.stringify({
            type: 'hello',
            lastVersion: Math.max(this.version, this.options.version?.() ?? 0),
          }),
        );
      } catch {
        this.detach();
        this.down();
      }
    };
    socket.onmessage = (event) => {
      if (
        this.stopped ||
        this.socket !== socket ||
        typeof event.data !== 'string'
      )
        return;
      try {
        const ack = JSON.parse(event.data) as ActionAck;
        const pending =
          ack.type === 'ack' &&
          typeof ack.ok === 'boolean' &&
          ack.id === this.inFlight
            ? this.pending.get(ack.id)
            : undefined;
        if (pending) {
          this.clearTimer(this.actionTimer);
          this.inFlight = undefined;
          this.pending.delete(ack.id);
          pending.resolve(ack);
          this.flush();
          return;
        }
        const pong = ack as unknown as { type?: string; id?: unknown };
        if (pong.type === 'pong') {
          // The socket answered: it is alive, and stays.
          if (pong.id === this.probe) this.endProbe();
          return;
        }
        const hello = ack as unknown as { type?: string; session?: unknown };
        if (hello.type === 'hello') {
          if (typeof hello.session === 'string')
            this.options.session?.(hello.session);
          return;
        }
        const voice = parseVoiceAnswer(ack);
        if (voice) {
          this.asked.get(voice.id)?.(voice);
          return;
        }
        const text = parseTextFrame(ack);
        if (text) {
          if (text.type === 'textAck') this.said.get(text.id)?.(text);
          else this.options.text?.(text);
          return;
        }
      } catch {
        /* malformed frames never settle an action */
      }
      const frame =
        parseViewEnvelope(event.data, this.options.code, this.options.me) ??
        this.fromDelta(event.data);
      if (!frame || frame.version < this.version) return;
      this.version = frame.version;
      this.current = frame.data;
      this.resyncing = false;
      this.options.view(frame);
      if (!this.open) {
        this.clearTimer(this.handshakeTimer);
        this.clearTimer(this.pollTimer);
        this.pollTimer = undefined;
        this.clearTimer(this.bannerTimer);
        this.clearTimer(this.offlineTimer);
        this.open = true;
        this.recovering = false;
        this.failures = 0;
        this.options.status(true);
        this.options.phase?.('live');
        this.flush();
      }
    };
    socket.onclose = socket.onerror = () => {
      if (this.socket !== socket || this.stopped) return;
      this.detach();
      this.down();
    };
  }
  /**
   * A view rebuilt from a `delta` frame. A change that does not fit
   * the view held (another base version, a failed apply, a mismatched seat)
   * asks the server for a full view with `hello` instead of guessing.
   */
  private fromDelta(raw: string): ViewEnvelope | null {
    const delta = parseDeltaEnvelope(raw);
    if (!delta || delta.version <= this.version) return null;
    try {
      if (!this.current || delta.base !== this.version)
        throw Error('Out of order.');
      const data = applyDelta(this.current, delta.ops);
      if (
        data.code !== this.options.code ||
        data.me !== this.options.me ||
        data.version !== delta.version ||
        data.serverNow !== delta.serverNow
      )
        throw Error('Mismatched view.');
      return {
        type: 'view',
        version: delta.version,
        serverNow: delta.serverNow,
        data,
        ...(delta.cause ? { cause: delta.cause } : {}),
        ...(delta.committedAt !== undefined
          ? { committedAt: delta.committedAt }
          : {}),
      };
    } catch {
      if (!this.resyncing && this.socket?.readyState === 1) {
        this.resyncing = true;
        try {
          this.socket.send(
            JSON.stringify({ type: 'hello', lastVersion: this.version }),
          );
        } catch {
          /* the close handler reconnects */
        }
      }
      return null;
    }
  }
  private endProbe() {
    this.clearTimer(this.probeTimer);
    this.probeTimer = undefined;
    this.probe = undefined;
  }
  private detach() {
    this.resyncing = false;
    this.endProbe();
    this.clearTimer(this.handshakeTimer);
    this.clearTimer(this.actionTimer);
    this.inFlight = undefined;
    for (const refuse of this.said.values()) refuse();
    for (const refuse of this.asked.values()) refuse();
    const socket = this.socket;
    this.socket = undefined;
    if (socket) this.options.session?.(undefined);
    if (socket) {
      socket.onopen = socket.onclose = socket.onerror = socket.onmessage = null;
      socket.close();
    }
  }
  private offline() {
    if (this.recovering) return;
    this.recovering = true;
    this.options.phase?.('connecting');
    this.bannerTimer = this.setTimer(
      () => this.options.phase?.('reconnecting'),
      1000,
    );
    this.offlineTimer = this.setTimer(
      () => this.options.phase?.('offline'),
      15000,
    );
  }
  private down() {
    if (this.stopped) return;
    const wasOpen = this.open;
    this.open = false;
    this.options.status(false);
    this.offline();
    if (wasOpen || (!this.polling && this.pollTimer === undefined))
      void this.poll();
    this.clearTimer(this.retryTimer);
    this.retryTimer = this.setTimer(
      () => this.connect(),
      reconnectDelay(this.failures++, this.options.random?.()),
    );
  }
  /**
   * Whether an action sent now goes out on this socket: the handshake
   * finished and the socket has not closed. While it is false (connecting,
   * reconnecting, blocked) an action is posted over HTTP instead of waiting.
   */
  isOpen() {
    return !this.stopped && this.open && this.socket?.readyState === 1;
  }
  /**
   * The page came back (visibility, a native resume, a restored page) or Retry was
   * pressed. A socket that is not open is replaced at once. An open one is
   * asked to answer a ping first: a backgrounded phone can report OPEN for
   * a dead socket, but replacing a live one would end whatever belongs to
   * that connection, such as an Online Play house visit. No pong within
   * `RESUME_PROBE_MS` replaces it. Either way the view is fetched once.
   */
  resume() {
    if (this.stopped) return;
    const socket = this.socket;
    if (!this.open || !socket || socket.readyState !== 1) {
      this.replace();
      return;
    }
    if (this.probe) return;
    void this.poll();
    const id = `resume-${++this.probes}`;
    try {
      socket.send(JSON.stringify({ type: 'ping', id }));
    } catch {
      this.replace();
      return;
    }
    this.probe = id;
    this.probeTimer = this.setTimer(() => {
      if (this.socket === socket && this.probe === id) this.replace();
    }, RESUME_PROBE_MS);
  }
  /** Drop the socket and connect again, reusing the cookie/seat identity. */
  private replace() {
    this.detach();
    this.open = false;
    this.options.status(false);
    this.offline();
    void this.poll();
    this.connect();
  }
  stop() {
    this.stopped = true;
    for (const timer of [
      this.pollTimer,
      this.retryTimer,
      this.bannerTimer,
      this.offlineTimer,
    ])
      this.clearTimer(timer);
    this.detach();
    for (const pending of this.pending.values())
      pending.reject(Error('Table connection closed.'));
    this.pending.clear();
  }
  /**
   * Say something in an Online Play conversation. Text never waits behind
   * an action and never reconnects the table: without an open connection,
   * or with no answer in ten seconds, it resolves as refused.
   */
  say(request: TextRequest): Promise<TextAck> {
    return this.ask(this.said, 'text', request, unsentText(request.id));
  }
  /**
   * Ask for a place in the voice of an Online Play conversation, or give it
   * up. It waits for no action and is never replayed, as with text.
   */
  voice(request: VoiceRequest): Promise<VoiceAnswer> {
    return this.ask(this.asked, 'voice', request, unansweredVoice(request.id));
  }
  /** One request beside the actions, and its answer, or `none` without one. */
  private ask<Request extends { id: string }, Answer>(
    waiting: Map<string, (answer?: Answer) => void>,
    type: string,
    request: Request,
    none: Answer,
  ): Promise<Answer> {
    const socket = this.socket;
    if (this.stopped || !this.open || socket?.readyState !== 1)
      return Promise.resolve(none);
    waiting.get(request.id)?.();
    return new Promise((resolve) => {
      const settle = (answer = none) => {
        this.clearTimer(timer);
        if (waiting.get(request.id) === settle) waiting.delete(request.id);
        resolve(answer);
      };
      const timer = this.setTimer(() => settle(), 10000);
      waiting.set(request.id, settle);
      try {
        socket.send(JSON.stringify({ type, ...request }));
      } catch {
        settle();
      }
    });
  }
  send(command: Command, id: string): Promise<ActionAck> | null {
    if (this.stopped || !this.options.code) return null;
    const existing = this.pending.get(id);
    if (existing) return existing.promise;
    if (this.pending.size >= 100)
      return Promise.reject(
        Error('Too many pending actions. Reconnect before continuing.'),
      );
    let resolve!: PendingAction['resolve'], reject!: PendingAction['reject'];
    const promise = new Promise<ActionAck>((ok, fail) => {
      resolve = ok;
      reject = fail;
    });
    this.pending.set(id, {
      command: structuredClone(command),
      promise,
      resolve,
      reject,
    });
    this.flush();
    return promise;
  }
  private flush() {
    if (
      !this.open ||
      this.inFlight ||
      !this.socket ||
      this.socket.readyState !== 1
    )
      return;
    const next = this.pending.entries().next().value;
    if (!next) return;
    const [id, pending] = next;
    this.inFlight = id;
    this.actionTimer = this.setTimer(() => {
      this.detach();
      this.down();
    }, 10000);
    try {
      this.socket.send(
        JSON.stringify({ type: 'action', id, command: pending.command }),
      );
    } catch {
      this.detach();
      this.down();
    }
  }
}
