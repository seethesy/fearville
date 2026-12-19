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
  type DirectorState,
} from '../lib/game/storyteller/director.ts';
import { lanternsFixture } from '../lib/game/storyteller/fixture.ts';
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

export class FakeTable {
  queue = new SerialQueue();
  storage: TableStorage;
  parts: ObjectParts;
  game!: Game;
  meta!: TableMeta;
  background = false;
  /** Every commit's action, in order. */
  commits: string[] = [];
  constructor(storage = memoryStorage()) {
    this.storage = storage;
    this.parts = new ObjectParts(storage);
  }
  /** A dealt Lanterns game handed to the server. */
  static automatic(seed = SEED, game = lanternsFixture()) {
    const table = new FakeTable();
    const director = enableAutomatic(game, seed);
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
  get director(): DirectorState | undefined {
    return this.meta.director;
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
    const meta: TableMeta = { ...this.meta, version: this.meta.version + 1 };
    if (director) meta.director = director;
    if (!next.director) delete meta.director;
    this.parts.save(next, meta);
    this.game = next;
    this.meta = meta;
    this.commits.push(action);
  }
  private direct(now: number) {
    return directMethod.call(this as unknown as TableContext, now);
  }
  /** The alarm: tick the clock, then give the server its turns. */
  alarm(now: number) {
    return this.queue.run(async () => {
      const next = structuredClone(this.game);
      if (tick(next, now)) await this.commit(next, undefined, 'alarm', now);
      return this.direct(now);
    });
  }
  /** A client's command, then the server's turns, in one queue slot. */
  act(actor: Actor, c: Command, now: number) {
    return this.queue.run(async () => {
      const g = structuredClone(this.game);
      const summary = execute(g, actor, c, now);
      await this.commit(g, actor, c.action, now);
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
