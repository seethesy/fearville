// Plays the AI games an admin started, one after another, with nobody
// watching. It lives in a live table object of its own (GameTable, under a
// name no table code can have), whose alarm it wakes by, so a game goes on
// after a restart from where its storage has it. It has no players to
// connect, no row among the tables and no account: nothing it does can reach
// a real game, a push or anybody's stats.
import { BOTS_VERSION } from '../game/cpu/version.ts';
import { POLICY_VERSION } from '../game/storyteller/score.ts';
import { SerialQueue } from '../game/serial.ts';
import { logTableFault } from '../http/response.ts';
import type { LogSeat } from './entries.ts';
import type { MatchEvent } from './events.ts';
import { logOf, seatsOf } from './log.ts';
import { nextAt, startMatch, step } from './match.ts';
import {
  failRun,
  openGame,
  saveGame,
  saveRun,
  type RunState,
} from './record.ts';
import {
  FAST,
  gameOf,
  seedOf,
  type RunSettings,
  type Speed,
} from './settings.ts';
import { STARTS_AT, type Match } from './state.ts';

/** The name of the object that plays a run. No table code has a colon. */
export const runName = (id: string) => 'ai:' + id;

/**
 * The shortest time between two wakes. What falls due in it comes at once, as
 * nearly everything does at Fast.
 */
const REST = 1000;
/**
 * The most moments played in one wake, so that a big table never holds up
 * the thread for long: they take a tenth of a second at 20 players. One that
 * is behind rests all the same, so that real tables have their turn.
 */
const MOST_STEPS = 16;
const CATCH_UP = 200;
/** A wake later than this was no wake: the server was away, and time stood. */
const LATE = 5000;
/**
 * How often a run that cannot go on is tried again before it is given up, and
 * why it failed then. A build that cannot play a game seldom can the next time.
 */
const GIVES_UP = {
  play: { after: 3, why: 'this version of the app cannot play it' },
  save: { after: 12, why: 'it could not be saved' },
} as const;
const PART = 400_000;

type Run = {
  id: string;
  settings: RunSettings;
  state: RunState;
  /** Which game is on, from 1. */
  place: number;
  speed: Speed;
  /** The speed from the next game on, when it is another one. */
  next?: Speed;
  /** Table time read `table` at real time `real`. It stands while paused. */
  clock: { real: number; table: number };
  /** The game that is on, from when it has its number. */
  game?: {
    id: number;
    speeds: Speed[];
    /** The builds that played it; more than one after a deploy. */
    apps: string[];
    /** Real time played before `since`. */
    spent: number;
    since: number;
  };
  /** When the alarm is set for. */
  due: number;
  tries: number;
};
type Storage = Pick<
  DurableObjectStorage,
  | 'sql'
  | 'transactionSync'
  | 'getAlarm'
  | 'setAlarm'
  | 'deleteAlarm'
  | 'deleteAll'
>;
/** What the page of a running game shows. Everything after event `after`. */
export type RunView = {
  id: string;
  state: RunState;
  place: number;
  games: number;
  speed: Speed;
  /** The speed from the next game on, when it is another one. */
  next: Speed | null;
  script: RunSettings['script'];
  players: number;
  /**
   * Null between two games. Nobody can follow one at Fast: it comes without
   * its players and events, which are read once it is over.
   */
  game: {
    id: number;
    phase: Match['game']['phase'];
    cycle: number;
    /** Table time, and how far the running clock has to go. */
    at: number;
    seats: (LogSeat & { alive: boolean })[];
    events: MatchEvent[];
  } | null;
};
export type RunOrder =
  | { action: 'pause' }
  | { action: 'resume' }
  | { action: 'stop' }
  | { action: 'speed'; speed: Speed };

export class RunKeeper {
  private queue = new SerialQueue();
  private run?: Run;
  private match?: Match;
  private storage: Storage;
  private db: () => D1Database;
  private app: string;
  private now: () => number;
  private moveOn: () => Promise<void>;
  /** What it was at when something was thrown. */
  private at: keyof typeof GIVES_UP = 'save';
  constructor(
    storage: Storage,
    db: () => D1Database,
    app: string,
    now: () => number = () => Date.now(),
    /** Tells the queue that a lane is free. */
    moveOn: () => Promise<void> = async () => {},
  ) {
    this.storage = storage;
    this.db = db;
    this.app = app;
    this.now = now;
    this.moveOn = moveOn;
  }

  // ------------------------------------------------------- what is kept

  private rows<T extends Record<string, SqlStorageValue>>(
    query: string,
    ...values: (string | number)[]
  ): T[] {
    return this.storage.sql.exec<T>(query, ...values).toArray();
  }
  private load(): Run | undefined {
    if (this.run) return this.run;
    // Reading an object that keeps no run must not make it keep anything.
    if (
      !this.rows(
        'SELECT name FROM sqlite_master WHERE type=? AND name=?',
        'table',
        'ai_run',
      ).length
    )
      return undefined;
    const [kept] = this.rows<{ state: string }>('SELECT state FROM ai_run');
    if (!kept) return undefined;
    this.run = JSON.parse(kept.state) as Run;
    const match = this.rows<{ state: string }>(
      'SELECT state FROM ai_match ORDER BY part',
    )
      .map((r) => r.state)
      .join('');
    this.match = match ? (JSON.parse(match) as Match) : undefined;
    return this.run;
  }
  /** Keeps the run and its game, with the events of the steps just played. */
  private keep(events: readonly MatchEvent[] = []) {
    const { run, match } = this;
    this.storage.transactionSync(() => {
      const { sql } = this.storage;
      sql.exec(
        'CREATE TABLE IF NOT EXISTS ai_run (id INTEGER PRIMARY KEY CHECK(id=1), state TEXT NOT NULL)',
      );
      sql.exec(
        'CREATE TABLE IF NOT EXISTS ai_match (part INTEGER PRIMARY KEY, state TEXT NOT NULL)',
      );
      sql.exec(
        'CREATE TABLE IF NOT EXISTS ai_events (first INTEGER PRIMARY KEY, last INTEGER NOT NULL, body TEXT NOT NULL)',
      );
      sql.exec(
        'INSERT INTO ai_run(id,state) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state',
        JSON.stringify(run),
      );
      const text = match ? JSON.stringify(match) : '';
      const parts = Math.ceil(text.length / PART);
      for (let part = 0; part < parts; part++)
        sql.exec(
          'INSERT INTO ai_match(part,state) VALUES (?,?) ON CONFLICT(part) DO UPDATE SET state=excluded.state',
          part,
          text.slice(part * PART, (part + 1) * PART),
        );
      sql.exec('DELETE FROM ai_match WHERE part>=?', parts);
      if (!match) sql.exec('DELETE FROM ai_events');
      if (events.length)
        sql.exec(
          'INSERT INTO ai_events(first,last,body) VALUES (?,?,?)',
          events[0].n,
          events.at(-1)!.n,
          JSON.stringify(events),
        );
    });
  }
  private events(after = 0): MatchEvent[] {
    return this.rows<{ body: string }>(
      'SELECT body FROM ai_events WHERE last>? ORDER BY first',
      after,
    )
      .flatMap((r) => JSON.parse(r.body) as MatchEvent[])
      .filter((e) => e.n > after);
  }

  // ---------------------------------------------------------- the clock

  private tableTime(now: number): number {
    const { clock, speed, state } = this.run!;
    return state === 'running'
      ? clock.table + (now - clock.real) * speed
      : clock.table;
  }
  /** Reads the clock and goes on from there, so its pace can change. */
  private rewind(now: number) {
    const { run } = this;
    run!.clock = { table: this.tableTime(now), real: now };
  }
  /** Counts the real time the game has taken up to now. */
  private tally(now: number) {
    const { game, state } = this.run!;
    if (!game) return;
    if (state === 'running') game.spent += now - game.since;
    game.since = now;
  }
  private async wakeAt(at: number) {
    this.run!.due = at;
    await this.storage.setAlarm(at);
  }
  /** Sets the alarm for the next thing to happen in the game. */
  private async schedule(now: number, behind = false) {
    const { run, match } = this;
    if (!run || run.state !== 'running') return;
    if (behind) return this.wakeAt(now + CATCH_UP);
    const next = match && nextAt(match);
    const real = next
      ? run.clock.real + (next - run.clock.table) / run.speed
      : now;
    return this.wakeAt(Math.max(now + REST, Math.ceil(real)));
  }

  // -------------------------------------------------- one game after another

  start(id: string, settings: RunSettings): Promise<void> {
    return this.queue.run(async () => {
      if (this.load()) return;
      const now = this.now();
      this.run = {
        id,
        settings,
        state: 'running',
        place: 1,
        speed: settings.speed,
        clock: { real: now, table: STARTS_AT },
        due: now,
        tries: 0,
      };
      this.keep();
      await this.wakeAt(now);
    });
  }

  private async begin(now: number) {
    const run = this.run!;
    const { settings } = run;
    // The same one if this is tried again.
    const seed = seedOf(run.id, run.place, settings);
    this.at = 'play';
    const match = startMatch(gameOf(settings, seed));
    this.at = 'save';
    const id = await openGame(
      this.db(),
      {
        run: run.id,
        place: run.place,
        seed,
        script: settings.script,
        players: settings.seats.length,
        style: settings.storyteller.style,
        speed: run.speed,
        app: this.app,
        policy: POLICY_VERSION,
        bots: BOTS_VERSION,
      },
      now,
    );
    this.match = match;
    run.game = {
      id,
      speeds: [run.speed],
      apps: [this.app],
      spent: 0,
      since: now,
    };
    run.clock = { real: now, table: STARTS_AT };
  }

  /** Plays what is due. True when there is more than one wake may play. */
  private play(now: number): { events: MatchEvent[]; behind: boolean } {
    const run = this.run!;
    const match = this.match!;
    if (run.game!.apps.at(-1) !== this.app) run.game!.apps.push(this.app);
    const events: MatchEvent[] = [];
    for (let i = 0; i < MOST_STEPS; i++) {
      const at = nextAt(match);
      if (at === null || at > this.tableTime(now))
        return { events, behind: false };
      for (const e of step(match)) events.push(e);
    }
    return { events, behind: !match.ending };
  }

  /** The game is over, or was stopped: its record goes to D1. */
  private async finish(now: number) {
    const run = this.run!;
    const { match } = this;
    if (match && run.game) {
      const { id, speeds, apps, spent } = run.game;
      const stopped = !match.ending;
      await saveGame(
        this.db(),
        logOf(match, this.events(), {
          id,
          place: run.place,
          of: run.settings.games,
          speeds,
          realMs: spent,
          app: apps.join(', then '),
          policy: match.director?.policy ?? POLICY_VERSION,
          // After a deploy, the bots that finished it.
          bots: BOTS_VERSION,
          stopped,
        }),
        now,
      );
    }
    const last = run.state === 'stopped' || run.place >= run.settings.games;
    if (last && run.state !== 'stopped') run.state = 'done';
    if (!last) {
      run.place++;
      run.speed = run.next ?? run.speed;
      delete run.next;
    }
    await saveRun(this.db(), run.id, run).run();
    delete this.match;
    delete run.game;
    run.tries = 0;
    if (!last) return this.keep();
    // Before anything is forgotten: if it fails, the same end is tried again.
    await this.moveOn();
    // D1 has it all. What the object kept is no use to anybody.
    this.run = undefined;
    await this.storage.deleteAlarm();
    await this.storage.deleteAll();
  }

  /** The alarm. */
  wake(): Promise<void> {
    return this.queue.run(async () => {
      const run = this.load();
      if (!run || run.state === 'paused') return;
      const now = this.now();
      try {
        await this.goOn(now);
      } catch (error) {
        await this.retry(error, now);
      }
    });
  }
  private async goOn(now: number) {
    const run = this.run!;
    if (run.state === 'stopped') return this.finish(now);
    // Nobody saw the time the server was away, so the game did not either.
    const late = now - run.due;
    if (late > LATE && !run.tries) {
      run.clock.real += late;
      if (run.game) run.game.since += late;
    }
    if (!this.match) await this.begin(now);
    if (!this.match!.ending) {
      this.at = 'play';
      const { events, behind } = this.play(now);
      this.at = 'save';
      run.tries = 0;
      if (this.match!.ending) this.tally(now);
      this.keep(events);
      if (!this.match!.ending) return this.schedule(now, behind);
    }
    await this.finish(now);
    await this.schedule(now);
  }
  /**
   * D1 could not be reached, or a game cannot go on under this build. The
   * storage still has it as it was before this wake, so it is read again.
   */
  private async retry(error: unknown, now: number) {
    const run = this.run;
    if (!run) return;
    logTableFault(error, 'AiGames.wake', runName(run.id));
    const tries = run.tries + 1;
    this.run = undefined;
    this.match = undefined;
    const kept = this.load();
    if (!kept) return;
    kept.tries = tries;
    const { after, why } = GIVES_UP[this.at];
    this.at = 'save';
    if (tries > after) {
      // Given up: nothing more of it is played. The queue says so now, or
      // when it is next looked at and nothing keeps the run.
      try {
        await failRun(this.db(), kept.id, why, now);
        await this.moveOn();
      } catch (e) {
        logTableFault(e, 'AiGames.giveUp', runName(kept.id));
      }
      await this.storage.deleteAlarm();
      await this.storage.deleteAll();
      this.run = undefined;
      this.match = undefined;
      return;
    }
    this.keep();
    await this.wakeAt(now + Math.min(300_000, 5000 * 2 ** (tries - 1)));
  }

  // ------------------------------------------------- what an admin can do

  /** Does what is asked, or answers false when the run is over. */
  order(o: RunOrder): Promise<boolean> {
    return this.queue.run(async () => {
      const run = this.load();
      if (!run) return false;
      const now = this.now();
      const { game } = run;
      switch (o.action) {
        case 'pause':
          if (run.state !== 'running') return true;
          this.rewind(now);
          this.tally(now);
          run.state = 'paused';
          this.keep();
          await this.storage.deleteAlarm();
          break;
        case 'resume':
          if (run.state !== 'paused') return true;
          run.state = 'running';
          run.clock.real = now;
          if (game) game.since = now;
          await this.schedule(now);
          this.keep();
          break;
        case 'speed':
          delete run.next;
          // A game can be followed from its start to its end, or not at all.
          if (game && (o.speed === FAST) !== (run.speed === FAST))
            run.next = o.speed;
          else if (o.speed !== run.speed) {
            this.rewind(now);
            run.speed = o.speed;
            game?.speeds.push(o.speed);
            await this.schedule(now);
          }
          this.keep();
          break;
        case 'stop':
          this.rewind(now);
          this.tally(now);
          run.state = 'stopped';
          this.keep();
          try {
            await this.finish(now);
          } catch (error) {
            // It is stopped either way. The alarm saves it later.
            await this.retry(error, now);
          }
          return true;
      }
      await saveRun(this.db(), run.id, run).run();
      return true;
    });
  }

  /**
   * Whether it has a run to play. One that lost its alarm goes on: an alarm
   * that failed too often is not sent again.
   */
  keeps(): Promise<boolean> {
    return this.queue.run(async () => {
      const run = this.load();
      if (!run) return false;
      if (run.state !== 'paused' && (await this.storage.getAlarm()) === null)
        await this.wakeAt(this.now());
      return true;
    });
  }

  /** The run as its page shows it, or null once it is over. */
  view(game: number, after: number): Promise<RunView | null> {
    return this.queue.run(async () => {
      const run = this.load();
      if (!run) return null;
      const { match } = this;
      const { settings } = run;
      const fast = run.speed === FAST;
      return {
        id: run.id,
        state: run.state,
        place: run.place,
        games: settings.games,
        speed: run.speed,
        next: run.next ?? null,
        script: settings.script,
        players: settings.seats.length,
        game:
          match && run.game
            ? {
                id: run.game.id,
                phase: match.game.phase,
                cycle:
                  match.game.phase === 'night'
                    ? match.game.night
                    : match.game.day,
                at: Math.max(0, this.tableTime(this.now()) - STARTS_AT),
                seats: fast
                  ? []
                  : seatsOf(match).map((s, i) => ({
                      ...s,
                      alive: match.game.players[i].alive,
                    })),
                // The page asks for what it has not got, of the game it shows.
                events: fast
                  ? []
                  : this.events(game === run.game.id ? after : 0),
              }
            : null,
      };
    });
  }
}
