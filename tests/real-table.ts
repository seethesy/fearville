// The real `GameTable` object in a unit test: its own storage on an in-memory
// SQLite database, D1 with every migration applied, and sockets that keep
// what they are sent. Nothing of the table is replaced, so what a test makes
// fail, fails where it would at a live table.
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createStatements } from '../lib/game/part-store.ts';
import type { TableMeta } from '../lib/game/object-storage.ts';
import type { GameTable } from '../lib/game/table-object/host.ts';
import type {
  SocketSeat,
  TableContext,
} from '../lib/game/table-object/context.ts';
import type { DirectorState } from '../lib/game/storyteller/director.ts';
import type { Actor, Game } from '../lib/game/types.ts';
import { migratedD1 } from './sqlite-d1.ts';

const ROOT = new URL('../', import.meta.url);
const RUNTIME = 'data:text/javascript,';
const environment: Record<string, unknown> = {};
Object.assign(globalThis, { workerEnvironment: environment });

// The Worker build resolves `@/`, paths without an extension and
// `cloudflare:workers`; here Node has to.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'cloudflare:workers')
      return {
        url:
          RUNTIME +
          encodeURIComponent(
            'export const env = globalThis.workerEnvironment;' +
              'export class DurableObject {' +
              'constructor(ctx, env) { this.ctx = ctx; this.env = env; } }',
          ),
        shortCircuit: true,
      };
    const url = specifier.startsWith('@/')
      ? new URL(specifier.slice(2), ROOT)
      : specifier.startsWith('.') && context.parentURL?.startsWith('file:')
        ? new URL(specifier, context.parentURL)
        : null;
    if (!url) return next(specifier, context);
    const path = fileURLToPath(url);
    const file = [path, path + '.ts', path + '/index.ts'].find(
      (p) => existsSync(p) && /\.\w+$/.test(p),
    );
    return next(file ? pathToFileURL(file).href : specifier, context);
  },
});

export class TestSocket {
  sent: string[] = [];
  closed?: { code?: number; reason?: string };
  /** Set to make every later send throw it. */
  broken?: unknown;
  private seat: unknown;
  constructor(seat: SocketSeat) {
    this.seat = seat;
  }
  send(frame: string) {
    if (this.broken) throw this.broken;
    this.sent.push(frame);
  }
  close(code?: number, reason?: string) {
    this.closed ??= { code, reason };
  }
  serializeAttachment(seat: unknown) {
    this.seat = structuredClone(seat);
  }
  deserializeAttachment() {
    return structuredClone(this.seat);
  }
}

/** A credential's hash for a seat; the Storyteller's is `credential-host`. */
export const credentialOf = (id: string) => 'credential-' + id;
export const actorFor = (id: string): Actor => ({
  id,
  host: id === 'host',
  credentialHash: credentialOf(id),
});

/**
 * A live table playing `game`, as it stands after waking: loaded from its
 * own storage and equal to its saved copy. `director` is the server's state
 * when the server runs the game; both AI Storyteller switches are on.
 */
export async function openTable(game: Game, director?: DirectorState) {
  const { GameTable: Table } = await import('../lib/game/table-object/host.ts');
  const { db } = migratedD1();
  environment.DB = db;
  environment.ENVIRONMENT = 'local';
  const created = Date.now();
  for (const key of ['ai', 'ai.scoring'])
    await db
      .prepare(
        "INSERT INTO feature_flags (key,environment,value,updated_by,updated_at) VALUES (?,'local','\"on\"','test',0)",
      )
      .bind(key)
      .run();
  await db.batch(createStatements(db, game, created));
  for (const id of ['host', ...game.players.map((p) => p.id)])
    await db
      .prepare(
        'INSERT INTO members (token_hash,code,player,host,expires) VALUES (?,?,?,?,?)',
      )
      .bind(
        credentialOf(id),
        game.code,
        id,
        id === 'host' ? 1 : 0,
        created + 3_600_000,
      )
      .run();
  const own = new DatabaseSync(':memory:');
  const waiting: Promise<unknown>[] = [];
  const sockets: TestSocket[] = [];
  let alarm: number | null = null;
  const storage = {
    sql: {
      exec(query: string, ...values: (string | number)[]) {
        const rows = own.prepare(query).all(...values);
        return { toArray: () => rows, [Symbol.iterator]: () => rows.values() };
      },
    },
    transactionSync<T>(run: () => T) {
      own.exec('BEGIN');
      try {
        const result = run();
        own.exec('COMMIT');
        return result;
      } catch (error) {
        own.exec('ROLLBACK');
        throw error;
      }
    },
    setAlarm: async (at: number) => void (alarm = at),
    deleteAlarm: async () => void (alarm = null),
  };
  const ctx = {
    storage,
    waitUntil: (work: Promise<unknown>) => void waiting.push(work),
    getWebSockets: () => sockets.filter((socket) => !socket.closed),
  };
  const table = new Table(
    ctx as unknown as DurableObjectState,
    environment as unknown as Cloudflare.Env,
  ) as GameTable;
  // The object's private state, as its own methods see it.
  const inside = table as unknown as TableContext;
  const meta: TableMeta = {
    code: game.code,
    version: 0,
    created,
    retainAt: created + 86_400_000,
    ...(director && { director }),
  };
  inside.parts.save(game, meta);
  await inside.current(game.code);
  return {
    table,
    inside,
    storage,
    /** The table's saved copy; `db.batch` and the rest can be replaced. */
    db,
    /** When the object next wakes by itself. */
    alarmAt: () => alarm,
    /** Connect a seat, or the Storyteller as `host`. */
    connect(id: string, session = 'session-' + id) {
      const actor = actorFor(id);
      const socket = new TestSocket({
        code: game.code,
        actor,
        viewer: actor,
        sandboxHost: false,
        session,
      });
      sockets.push(socket);
      return socket;
    },
    /** Wait for what the table goes on doing after it answered. */
    async settled() {
      while (waiting.length) await waiting.shift();
    },
  };
}
