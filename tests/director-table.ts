// A table object small enough to run in a unit test: the real queue, the
// real storage code on an in-memory database and the real server-turn
// method. Only the saved copy outside the object and the sockets are left
// out. Each commit bumps the revision and writes the game, the metadata
// and the server's state in one transaction, as the table object does.
import { DatabaseSync } from 'node:sqlite';
import { execute, tick } from '../lib/game/engine.ts';
import {
  ObjectParts,
  type TableMeta,
  type TableStorage,
} from '../lib/game/object-storage.ts';
import { SerialQueue } from '../lib/game/serial.ts';
import {
  directorAfterReload,
  directorWake,
  enableAutomatic,
  propose,
  type DirectorState,
} from '../lib/game/storyteller/director.ts';
import type { Step } from '../lib/game/storyteller/effects.ts';
import { organizedLanterns } from '../lib/game/storyteller/fixture.ts';
import {
  matchSecret,
  startAutomatic,
  STARTED,
} from '../lib/game/storyteller/start.ts';
import { directMethod } from '../lib/game/table-object/director.ts';
import type { TableContext } from '../lib/game/table-object/context.ts';
import type { Actor, Command, Game } from '../lib/game/types.ts';

function memoryStorage(): TableStorage {
  const db = new DatabaseSync(':memory:');
  return {
    sql: {
      exec(query: string, ...values: (string | number)[]) {
        const result = db.prepare(query).all(...values);
        return { toArray: () => result };
      },
    },
    transactionSync<T>(fn: () => T) {
      db.exec('BEGIN');
      try {
        const result = fn();
        db.exec('COMMIT');
        return result;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  } as unknown as TableStorage;
}

export const SEED = 'match-secret';

/** What happened at the table, in order, for a replay by hand. */
export type TableEvent =
  | { kind: 'act'; actor: Actor; command: Command; now: number }
  | { kind: 'alarm'; now: number }
  /** A server step, with the game and the state it was worked out from. */
  | {
      kind: 'step';
      step: Step;
      now: number;
      before: Game;
      director: DirectorState;
    };

export class FakeTable {
  queue = new SerialQueue();
  storage: TableStorage;
  parts: ObjectParts;
  game!: Game;
  meta!: TableMeta;
  background = false;
  /** Every commit's action, in order. */
  commits: string[] = [];
  /** Accepted commands, alarms and server steps, in order. */
  events: TableEvent[] = [];
  /** The secret the next start is given: one per start, as at a real table. */
  secret: () => string = matchSecret;
  /**
   * The scored-choices switch as the table reads it: on, off, or null when
   * the switches could not be read.
   */
  scored: boolean | null = true;
  /** Runs where the table object snapshots a starting game's progression. */
  started?: (g: Game) => Promise<void>;
  /** Runs after each commit, where the table object syncs game results. */
  settled?: (
    before: Game,
    next: Game,
    action: string,
    now: number,
  ) => Promise<void>;
  constructor(storage = memoryStorage()) {
    this.storage = storage;
    this.parts = new ObjectParts(storage);
  }
  /** A dealt Lanterns game handed to the server. */
  static automatic(seed = SEED, game = organizedLanterns(), scored = true) {
    const table = new FakeTable();
    const director = enableAutomatic(game, seed, scored);
    table.game = game;
    table.meta = {
      code: game.code,
      version: 1,
      created: 0,
      retainAt: Number.MAX_SAFE_INTEGER,
      director,
    };
    table.parts.save(table.game, table.meta);
    return table;
  }
  /** A lobby the server runs, as committed. */
  static lobby(game: Game) {
    const table = new FakeTable();
    table.game = game;
    table.meta = {
      code: game.code,
      version: 1,
      created: 0,
      retainAt: Number.MAX_SAFE_INTEGER,
    };
    table.parts.save(table.game, table.meta);
    return table;
  }
  get director(): DirectorState | undefined {
    return this.meta.director;
  }
  /**
   * The server's state as it stood when the table last dropped it (the
   * game finished or went back to the lobby), for a test to read.
   */
  dropped?: DirectorState;
  /** The server's state, or what it was when the table dropped it. */
  get record(): DirectorState {
    return (this.meta.director ?? this.dropped)!;
  }
  // The part of the table object's commit that the server's turn relies on.
  async commit(
    next: Game,
    _actor: Actor | undefined,
    action: string,
    _now: number,
    _removed?: string,
    _cause?: string,
    _receipt?: unknown,
    director?: DirectorState,
  ) {
    // The step behind a server commit is a pure function of what the turn
    // read, so it can be worked out again here for the record.
    if (action === 'director' && this.meta.director) {
      const p = propose(this.game, this.meta.director, this.meta.version, _now);
      if (p && 'step' in p)
        this.events.push({
          kind: 'step',
          step: p.step,
          now: _now,
          before: this.game,
          director: this.meta.director,
        });
    }
    const meta: TableMeta = { ...this.meta, version: this.meta.version + 1 };
    if (director) meta.director = director;
    if (!next.director) {
      if (meta.director) this.dropped = meta.director;
      delete meta.director;
    }
    this.parts.save(next, meta);
    const before = this.game;
    this.game = next;
    this.meta = meta;
    this.commits.push(action);
    await this.settled?.(before, next, action, _now);
  }
  private direct(now: number) {
    return directMethod.call(this as unknown as TableContext, now, this.scored);
  }
  /** The alarm: tick the clock, then give the server its turns. */
  alarm(now: number) {
    return this.queue.run(async () => {
      this.events.push({ kind: 'alarm', now });
      const next = structuredClone(this.game);
      if (tick(next, now)) await this.commit(next, undefined, 'alarm', now);
      return this.direct(now);
    });
  }
  /** A client's command, then the server's turns, in one queue slot. */
  act(actor: Actor, c: Command, now: number) {
    return this.queue.run(async () => {
      // The clock is caught up before the command is read.
      const caughtUp = structuredClone(this.game);
      if (tick(caughtUp, now)) await this.commit(caughtUp, actor, 'tick', now);
      const g = structuredClone(this.game);
      // The table object starts a game itself, with a secret of its own.
      const director =
        c.action === 'startAutomatic'
          ? startAutomatic(g, actor, this.secret(), now, this.scored !== false)
          : undefined;
      if (director) await this.started?.(g);
      const summary = director ? STARTED : execute(g, actor, c, now);
      await this.commit(
        g,
        actor,
        c.action,
        now,
        undefined,
        undefined,
        undefined,
        director,
      );
      this.events.push({ kind: 'act', actor, command: c, now });
      await this.direct(now);
      return summary;
    });
  }
  /** A change made to the committed game by the test itself. */
  edit(change: (g: Game) => void, now: number) {
    return this.queue.run(async () => {
      const g = structuredClone(this.game);
      change(g);
      await this.commit(g, undefined, 'test', now);
    });
  }
  /** When the table would next wake the server by itself. */
  wake(now: number) {
    return directorWake(this.game, this.meta.director, now);
  }
  /** The object is evicted and wakes again from its own storage. */
  evicted() {
    const table = new FakeTable(this.storage);
    const restored = table.parts.load()!;
    table.game = restored.game;
    table.meta = restored.meta;
    return table;
  }
  /** The game is reloaded from outside, as an administrator's revision is. */
  reload(loaded: Game, kept?: number) {
    this.meta = {
      ...this.meta,
      version: this.meta.version + 1,
      director: directorAfterReload(loaded, this.meta.director, kept),
    };
    this.game = loaded;
    this.parts.reset();
    this.parts.save(this.game, this.meta);
  }
}
