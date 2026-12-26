import { HEARTBEAT_MS } from './clock.ts';
import { CHECK } from './run.ts';
import {
  ATTEMPT_ELSEWHERE,
  ATTEMPT_GONE,
  type AttemptNotes,
  type AttemptState,
  type AttemptView,
} from './types.ts';

/** What the server said, or that it could not be reached (`status` 0). */
export type Said = {
  status: number;
  code?: string;
  state?: AttemptState;
  attempt?: AttemptView;
};
/** Sends one request; `last` for one that must outlive the page. */
export type Send = (
  body: Record<string, unknown>,
  last: boolean,
) => Promise<Said>;

/** What the playing screen shows of the line to the server. */
export type LineView = {
  /** The time played, as of `at` on this page's clock, and still running? */
  active: number;
  at: number;
  running: boolean;
  /** What this page did that the server has not confirmed yet. */
  waiting: boolean;
  /** The last request did not get through; the line keeps trying. */
  offline: boolean;
  /** The server confirmed the solve. */
  solved: boolean;
  /**
   * The line is over: the puzzle was opened somewhere else, is no longer
   * kept, or this page and the server disagree about it.
   */
  over?: 'elsewhere' | 'gone' | 'differs';
};

/** Moves are sent this long after one was made, several in one request. */
const GATHER_MS = 400;
/** Arrow keys on one Escape block count as one move while they come faster. */
const NUDGE_MS = 1500;
const RETRY_MS = [1000, 2000, 4000, 8000, 15_000];
/** A pause that got through this late was not when the clock stopped. */
const LATE_PAUSE_MS = 3000;
/** The page's own clock is right to within this. */
const DRIFT_MS = 1500;
const STEPS_AT_ONCE = 300;

/**
 * A puzzle's line to the server while it is on the screen. It sends each step
 * once and in order, keeps what cannot be sent until it can, and starts and
 * stops the clock.
 */
export class AttemptLine {
  /** Steps the server has not confirmed, oldest first. */
  private queue: string[] = [];
  /** The last of them may still change (`amend`). */
  private open = false;
  private notes?: AttemptNotes;
  /** Whether the clock should run, and since when it should not. */
  private wanted: boolean;
  private pausedAt = 0;
  /** The steps solve the puzzle: its time is over, once they are heard. */
  private finishing = false;
  private left = false;
  private busy = false;
  private failed = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private due = Infinity;
  private asked: { at: number; answer: (right: boolean) => void }[] = [];
  private known: AttemptState;
  private clock: { active: number; at: number };
  private over: LineView['over'];
  private seen: LineView;
  private readonly watching = new Set<() => void>();
  private readonly id: string;
  private readonly holder: string;
  private readonly send: Send;

  constructor(attempt: AttemptView, holder: string, send: Send) {
    this.id = attempt.id;
    this.holder = holder;
    this.send = send;
    this.known = attempt;
    this.wanted = attempt.running;
    this.clock = { active: attempt.active, at: Date.now() };
    this.seen = this.look();
  }

  /** The line as it stands; the same object until something changes. */
  readonly view = () => this.seen;
  readonly watch = (changed: () => void) => {
    this.watching.add(changed);
    return () => {
      this.watching.delete(changed);
    };
  };

  /** A step was taken. A nudge may be amended for a moment. */
  push(step: string, kind?: 'nudge' | 'solve') {
    this.queue.push(step);
    this.open = kind === 'nudge';
    if (kind === 'solve') this.finish();
    else this.sendIn(this.open ? NUDGE_MS : GATHER_MS);
    this.changed();
  }
  /** Whether the last step, a nudge, has not been sent yet. */
  get amendable() {
    return this.open;
  }
  /** The nudge went on to another place, or back to where it began (null). */
  amend(step: string | null, solves = false) {
    this.queue.pop();
    if (step === null) this.open = false;
    else this.queue.push(step);
    if (solves) this.finish();
    else this.sendIn(NUDGE_MS, true);
    this.changed();
  }
  /** Asks the server whether the answer is right, however long that takes. */
  check() {
    this.queue.push(CHECK);
    this.open = false;
    const at = this.known.seq + this.queue.length;
    this.sendIn(0);
    this.changed();
    return new Promise<boolean>((answer) => this.asked.push({ at, answer }));
  }
  note(notes: AttemptNotes) {
    this.notes = notes;
    this.sendIn(GATHER_MS);
  }

  pause() {
    if (this.stop()) this.now();
  }
  private stop() {
    if (!this.wanted || this.known.solved) return false;
    // A solve on its way still needs the clock's word to be taken.
    if (this.finishing) return true;
    this.tick();
    this.wanted = false;
    this.pausedAt = Date.now();
    return true;
  }
  private finish() {
    this.tick();
    this.finishing = true;
    this.open = false;
    this.sendIn(0);
  }
  resume() {
    if (this.wanted || this.known.solved) return;
    this.wanted = true;
    this.clock.at = Date.now();
    this.now();
  }
  /** The puzzle left the screen. Resolves once the server has been told. */
  async leave() {
    this.left = true;
    this.stop();
    this.open = false;
    await this.tell(true);
    clearTimeout(this.timer);
  }
  /** The puzzle is on the screen (again). */
  enter() {
    if (!this.left) return this.sendIn(HEARTBEAT_MS);
    this.left = false;
    this.sendIn(GATHER_MS);
  }
  /** Tries again at once: the connection may be back. */
  readonly retry = () => {
    if (this.seen.offline) this.sendIn(0);
  };

  /** Sends what there is now, even while an earlier request is under way. */
  private now() {
    this.open = false;
    this.changed();
    void this.tell(true);
  }
  private sendIn(wait: number, again = false) {
    const due = Date.now() + wait;
    if (this.over || (!again && due >= this.due)) return;
    clearTimeout(this.timer);
    this.due = due;
    this.timer = setTimeout(() => {
      this.due = Infinity;
      this.open = false;
      if (!this.busy) void this.tell(false);
    }, wait);
  }

  private async tell(last: boolean) {
    if (this.over || this.known.solved) return;
    clearTimeout(this.timer);
    this.due = Infinity;
    const stopLate =
      !this.wanted &&
      this.known.running &&
      Date.now() - this.pausedAt > LATE_PAUSE_MS;
    // With the clock stopped the server takes no steps; they wait with it.
    const quiet = !this.wanted && !this.known.running;
    const notes = this.notes;
    const from = this.known.seq;
    const { id, holder } = this;
    this.busy = true;
    const said = await this.send(
      stopLate
        ? // The server stops the clock where it last heard from this page.
          { action: 'open', id, holder }
        : {
            action: 'play',
            id,
            holder,
            from,
            steps: quiet ? [] : this.queue.slice(0, STEPS_AT_ONCE),
            ...(notes ? { notes } : {}),
            ...(this.wanted === this.known.running ? {} : { run: this.wanted }),
            ...(this.left ? { leave: true } : {}),
          },
      last,
    );
    this.busy = false;
    const state = said.state ?? said.attempt;
    if (state) {
      this.failed = 0;
      if (!stopLate && this.notes === notes) this.notes = undefined;
      this.hear(state);
    } else if (said.code === ATTEMPT_ELSEWHERE) this.over = 'elsewhere';
    else if (said.code === ATTEMPT_GONE) this.over = 'gone';
    else if (said.status === 400) this.over = 'differs';
    else this.failed++;
    this.changed();
    this.goOn();
  }
  /** Takes in the server's word, unless a later one was heard before it. */
  private hear(state: AttemptState) {
    const late =
      state.seq < this.known.seq ||
      (state.seq === this.known.seq && state.active < this.known.active);
    if (late || this.known.solved) return;
    this.queue.splice(0, state.seq - this.known.seq);
    if (!this.queue.length) this.open = false;
    this.known = state;
    this.tick();
    if (
      state.solved ||
      !this.wanted ||
      Math.abs(this.clock.active - state.active) > DRIFT_MS
    )
      this.clock.active = state.active;
    this.asked = this.asked.filter(({ at, answer }) => {
      if (at > state.seq) return true;
      answer(state.solved);
      return false;
    });
  }
  private goOn() {
    if (this.over || this.known.solved || this.left) return;
    if (this.failed)
      this.sendIn(RETRY_MS[Math.min(this.failed, RETRY_MS.length) - 1], true);
    else if (this.wanted !== this.known.running || this.notes) this.sendIn(0);
    else if (this.wanted && this.queue.length)
      this.sendIn(this.open ? NUDGE_MS : 0);
    else if (this.wanted) this.sendIn(HEARTBEAT_MS);
  }

  /** Brings the page's own reading of the clock up to now. */
  private tick() {
    const now = Date.now();
    if (this.wanted && !this.finishing)
      this.clock.active += Math.max(0, now - this.clock.at);
    this.clock.at = now;
  }
  private look(): LineView {
    return {
      active: this.clock.active,
      at: this.clock.at,
      running: this.wanted && !this.finishing && !this.known.solved,
      waiting: this.queue.length > 0,
      offline: this.failed > 0,
      solved: this.known.solved,
      over: this.over,
    };
  }
  private changed() {
    this.seen = this.look();
    for (const changed of this.watching) changed();
  }
}
