import { HEARTBEAT_MS } from './clock.ts';
import { CHECK } from './run.ts';
import {
  ATTEMPT_ELSEWHERE,
  ATTEMPT_GONE,
  type AttemptNotes,
  type AttemptState,
  type AttemptView,
  type ConcededAnswer,
} from './types.ts';

const NOT_CONCEDED =
  'No connection. The puzzle is still paused. Try again when you are back online.';

/** What the server said, or that it could not be reached (`status` 0). */
export type Said = {
  status: number;
  code?: string;
  state?: AttemptState;
  /** How a conceded puzzle is solved. */
  answer?: ConcededAnswer;
  error?: string;
};
/** Sends one request; `last` for one that must outlive the page. */
export type Send = (
  body: Record<string, unknown>,
  last: boolean,
) => Promise<Said>;

/**
 * Steps with the one that solves the puzzle, or a check, among them that the
 * server has not confirmed: enough for another page to say them again.
 */
export type Unheard = {
  holder: string;
  from: number;
  steps: string[];
  /** The time these steps were played up to. */
  until: number;
};

/** What the playing screen shows of the line to the server. */
export type LineView = {
  /** The answer to these steps decides whether the puzzle is solved. */
  deciding?: Unheard;
  result?: AttemptState;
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
  /** The server confirmed that the puzzle was given up. */
  conceded: boolean;
  /** How it is solved, once the server has said so. */
  answer?: ConcededAnswer;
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
/** A pause, or the end of one, that waited this long to be sent says so. */
const LATE_MS = 3000;
/** How often the page looks at the time, and the gap that means it slept. */
const LOOK_MS = 5000;
const ASLEEP_MS = 30_000;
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
  /** Whether the clock should run. */
  private wanted: boolean;
  /** The steps solve the puzzle: its time is over, once they are heard. */
  private finishing = false;
  private left = false;
  /** The last steps are on their way before the puzzle is given up. */
  private conceding = false;
  private answer?: ConcededAnswer;
  /** The server knows that it was left. */
  private parted = false;
  private parting?: Promise<void>;
  private sending = 0;
  private issued = 0;
  private answered = 0;
  private failed = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private due = Infinity;
  private asked: { at: number; answer: (right: boolean) => void }[] = [];
  private known: AttemptState;
  private clock: { active: number; at: number };
  /** The clock when the server was last heard from. */
  private heard: { active: number; at: number };
  /** When this page was last awake. */
  private awake = Date.now();
  private looking?: ReturnType<typeof setTimeout>;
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
    this.heard = { ...this.clock };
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
    const answered = new Promise<boolean>((answer) =>
      this.asked.push({ at, answer }),
    );
    this.sendIn(0);
    this.changed();
    return answered;
  }
  note(notes: AttemptNotes) {
    this.notes = notes;
    this.sendIn(GATHER_MS);
  }

  /** Nothing more can be played: the puzzle is solved or given up. */
  private get ended() {
    return this.known.solved || !!this.known.conceded;
  }

  pause() {
    if (this.stop()) this.now();
  }
  private stop() {
    if (!this.wanted || this.ended) return false;
    // A solve on its way still needs the clock's word to be taken.
    if (this.finishing) return true;
    this.tick();
    this.wanted = false;
    return true;
  }
  private finish() {
    this.tick();
    this.finishing = true;
    this.open = false;
    this.sendIn(0);
  }
  resume() {
    if (this.wanted || this.ended) return;
    this.wanted = true;
    this.awake = this.clock.at = Date.now();
    this.now();
  }
  /**
   * The puzzle left the screen. Resolves once the server has been told, or
   * could not be: the line then keeps trying, and called again it tries at
   * once.
   */
  leave() {
    this.left = true;
    clearTimeout(this.looking);
    this.stop();
    this.open = false;
    return (this.parting ??= this.part().finally(() => {
      this.parting = undefined;
    }));
  }
  private async part() {
    // Steps kept through a pause need a word of their own before the last.
    for (let words = 0; words < 5 && !this.parted; words++) {
      await this.tell(true);
      if (this.failed || this.over || this.ended) return;
    }
  }
  /**
   * Gives the puzzle up. Its clock stands still, so the steps the server does
   * not have yet go first, and it answers from the position on the screen.
   * Resolves to why that failed, the puzzle still paused, or to nothing: then
   * `view()` says how it ended. Asked again after it was given up, it fetches
   * the answer again.
   */
  async concede(): Promise<string | undefined> {
    if (this.conceding) return;
    this.conceding = true;
    try {
      this.stop();
      for (let words = 0; words < 5 && this.unheard; words++) {
        await this.tell(true);
        if (this.failed) return NOT_CONCEDED;
      }
      if (this.over || this.known.solved) return;
      if (this.unheard) return NOT_CONCEDED;
      const { id, holder } = this;
      const said = await this.send({ action: 'concede', id, holder }, true);
      if (said.state) {
        this.answer = said.answer;
        this.hear(said.state);
      } else if (said.code === ATTEMPT_ELSEWHERE) this.over = 'elsewhere';
      else if (said.code === ATTEMPT_GONE) this.over = 'gone';
      else return (said.status && said.error) || NOT_CONCEDED;
    } finally {
      this.conceding = false;
      this.changed();
    }
  }
  /** Something here still has to reach the server before a last word. */
  private get unheard() {
    return (
      !this.over &&
      !this.ended &&
      (this.known.running || !!this.queue.length || !!this.notes)
    );
  }
  /** The puzzle is on the screen (again). */
  enter() {
    this.lookAgain();
    if (!this.left) return this.sendIn(HEARTBEAT_MS);
    this.left = this.parted = false;
    this.sendIn(GATHER_MS);
  }
  private lookAgain() {
    clearTimeout(this.looking);
    this.looking = setTimeout(() => {
      const { wanted } = this;
      this.tick();
      if (wanted !== this.wanted) this.now();
      this.lookAgain();
    }, LOOK_MS);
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
      if (this.left) void this.leave();
      else if (!this.sending) void this.tell(false);
    }, wait);
  }

  private async tell(last: boolean) {
    if (this.over || this.ended) return;
    clearTimeout(this.timer);
    this.due = Infinity;
    this.tick();
    const { id, holder, notes, wanted, left } = this;
    const { seq: from, running } = this.known;
    // With the clock stopped the server takes no steps. They wait until it
    // goes on, or start it for a moment when the puzzle is left or given up.
    const closing = left || this.conceding;
    const quiet = !wanted && !running && !(closing && this.queue.length);
    const run = wanted || (!running && !quiet);
    const played = this.clock.active - this.heard.active;
    const idle = Math.max(0, Date.now() - this.heard.at - played);
    const request = ++this.issued;
    this.sending++;
    const said = await this.send(
      {
        action: 'play',
        id,
        holder,
        from,
        steps: quiet ? [] : this.queue.slice(0, STEPS_AT_ONCE),
        ...(notes ? { notes } : {}),
        ...(run === running ? {} : { run }),
        ...((running ? idle : played) > LATE_MS ? { idle } : {}),
        ...(left ? { leave: true } : {}),
      },
      last,
    );
    this.sending--;
    // Pause and leave may overtake a save. Its late failure must not put a
    // newer, confirmed board offline or discard an accepted path.
    if (
      request < this.answered &&
      (!said.state || said.state.seq <= this.known.seq)
    ) {
      if (!this.sending && !this.left) this.goOn();
      return;
    }
    this.answered = Math.max(request, this.answered);
    const { state } = said;
    if (state) {
      this.failed = 0;
      if (this.notes === notes) this.notes = undefined;
      this.hear(state);
      this.parted =
        left && !this.known.running && !this.queue.length && !this.notes;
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
    if (late || this.ended) return;
    this.queue.splice(0, state.seq - this.known.seq);
    if (!this.queue.length) this.open = false;
    this.known = state;
    this.tick();
    if (
      this.ended ||
      !this.wanted ||
      Math.abs(this.clock.active - state.active) > DRIFT_MS
    )
      this.clock.active = state.active;
    this.heard = { ...this.clock };
    this.asked = this.asked.filter(({ at, answer }) => {
      if (at > state.seq) return true;
      answer(state.solved);
      return false;
    });
  }
  private goOn() {
    if (this.over || this.ended) return;
    if (this.failed)
      this.sendIn(RETRY_MS[Math.min(this.failed, RETRY_MS.length) - 1], true);
    else if (this.left) return;
    else if (this.wanted !== this.known.running || this.notes) this.sendIn(0);
    else if (this.wanted && this.queue.length)
      this.sendIn(this.open ? NUDGE_MS : 0);
    else if (this.wanted) this.sendIn(HEARTBEAT_MS);
  }

  /**
   * Brings the page's own reading of the clock up to now. A computer that
   * went to sleep with the puzzle on the screen paused it then.
   */
  private tick() {
    const now = Date.now();
    const asleep = now - this.awake > ASLEEP_MS;
    if (this.wanted && !this.finishing) {
      const until = asleep ? this.awake : now;
      this.clock.active += Math.max(0, until - this.clock.at);
      if (asleep) this.wanted = false;
    }
    this.awake = this.clock.at = now;
  }
  private look(): LineView {
    const decided = !this.finishing && !this.asked.length;
    return {
      ...(decided || !this.queue.length || this.known.solved
        ? {}
        : {
            deciding: {
              holder: this.holder,
              from: this.known.seq,
              steps: [...this.queue],
              until: this.heard.at + this.clock.active - this.heard.active,
            },
          }),
      active: this.clock.active,
      at: this.clock.at,
      running: this.wanted && !this.finishing && !this.ended,
      waiting: this.queue.length > 0,
      offline: this.failed > 0,
      solved: this.known.solved,
      conceded: !!this.known.conceded,
      answer: this.answer,
      ...(this.known.solved ? { result: this.known } : {}),
      over: this.over,
    };
  }
  private changed() {
    this.seen = this.look();
    for (const changed of this.watching) changed();
  }
}
