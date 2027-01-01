import {
  assembleGame,
  splitGame,
  PART_LIMIT,
  type StoredGame,
} from './parts.ts';
import { savedGameValue } from './saved-state.ts';
import type { Game } from './types.ts';
import type { ActionAck } from './socket-protocol.ts';
import type { DirectorState } from './storyteller/director.ts';
import type { PendingEnd } from './table-object/voice.ts';

export type TableMeta = {
  code: string;
  version: number;
  /**
   * The revision that last changed what a setup or lifecycle command is
   * decided on (`decidedOn`). Absent while no commit has changed it.
   */
  revised?: number;
  created: number;
  /**
   * When the pages still connected are checked against their seats again, if
   * nothing changes before. How long a table that was left stays is not in
   * here: see `table-object/presence.ts`.
   */
  retainAt: number;
  timerThrough?: number;
  receipts?: Record<string, Omit<ActionAck, 'data' | 'serverNow'>[]>;
  /**
   * The server's own state for an automatic game. Written in the same
   * transaction as the game, and nowhere else: it is not in the game, so
   * no view, snapshot or saved copy outside this object holds it.
   */
  director?: DirectorState;
  projection?: {
    id: string;
    /** The D1 revision this projection replaces. */
    version: number;
    /** The revision it writes; absent in older intents (`version + 1`). */
    target?: number;
    /** Older single-commit intents. */
    credentialHash?: string;
    communication?: boolean;
    /** Every acting credential the projection covers. */
    credentials?: { hash: string; communication: boolean }[];
    syncRanked: boolean;
    removed?: string;
    /**
     * History entries whose rewind snapshot the saved copy does not hold
     * yet. Their text is in this object's storage, not in the game, so a
     * table that was reloaded before the projection ran still writes them.
     */
    snapshots?: string[];
  };
  /**
   * Voice rights the game took back and the voice service has not confirmed
   * as ended. Written with the change that ended them.
   */
  voiceEnds?: PendingEnd[];
  effects?: {
    before: Game['phase'];
    started: number;
    action: string;
    now: number;
  };
};
export type TableStorage = Pick<
  DurableObjectStorage,
  'sql' | 'transactionSync'
>;
/**
 * The table's key for proving what it delivered in a house
 * (`online/proof.ts`): random, made the first time one is needed and kept
 * in a table of its own in the object's storage. It is not content and no
 * part of the game, so no view, D1 row or reload of the game holds or
 * changes it; it goes when the object's storage is deleted. Without `make`
 * this only reads, and returns null when the table has never made one.
 */
export function proofKey(
  storage: TableStorage,
  make?: () => string,
): string | null {
  const known =
    storage.sql
      .exec(
        'SELECT name FROM sqlite_master WHERE type=? AND name=?',
        'table',
        'proof_key',
      )
      .toArray().length > 0;
  const kept = known
    ? storage.sql
        .exec<{ value: string }>('SELECT value FROM proof_key WHERE id=1')
        .toArray()[0]
    : undefined;
  if (kept || !make) return kept?.value ?? null;
  const value = make();
  storage.transactionSync(() => {
    storage.sql.exec(
      'CREATE TABLE IF NOT EXISTS proof_key (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL)',
    );
    storage.sql.exec('INSERT INTO proof_key(id,value) VALUES (1,?)', value);
  });
  return value;
}
/**
 * The history entries whose snapshot the saved copy still lacks: those a
 * pending projection already owed and those this commit carries, less any
 * a rewind has removed.
 */
export function pendingSnapshots(owed: readonly string[] = [], next: Game) {
  const carried = next.history.filter((h) => h.before).map((h) => h.id);
  const live = new Set(next.history.map((h) => h.id));
  return [...new Set([...owed, ...carried])].filter((id) => live.has(id));
}
export class ObjectParts {
  private stored: StoredGame | null = null;
  private storage: TableStorage;
  constructor(storage: TableStorage) {
    this.storage = storage;
  }
  private exists() {
    return (
      this.storage.sql
        .exec(
          'SELECT name FROM sqlite_master WHERE type=? AND name=?',
          'table',
          'metadata',
        )
        .toArray().length > 0
    );
  }
  load() {
    if (!this.exists()) return null;
    const metadata = this.storage.sql
      .exec<{ state: string }>('SELECT state FROM metadata WHERE id=1')
      .toArray()[0];
    if (!metadata) return null;
    const parts = new Map(
      this.storage.sql
        .exec<{ key: string; state: string }>(
          'SELECT key,state FROM parts WHERE key NOT LIKE ?',
          'snapshot:%',
        )
        .toArray()
        .map((r) => [r.key, r.state]),
    );
    const core = parts.get('core');
    if (!core) throw Error('Stored table is incomplete.');
    parts.delete('core');
    this.stored = { core, parts };
    return {
      game: savedGameValue(assembleGame(core, parts).game, false),
      meta: JSON.parse(metadata.state) as TableMeta,
    };
  }
  save(g: Game, meta: TableMeta) {
    const snapshots = g.history.filter((h) => h.before);
    const next = splitGame({
      ...g,
      history: g.history.map((h) => ({ ...h, before: '' })),
    });
    this.storage.transactionSync(() => {
      // Initialize on the first write. Constructing or reading an empty
      // object must not recreate billable storage after deleteAll().
      this.storage.sql.exec(
        'CREATE TABLE IF NOT EXISTS parts (key TEXT PRIMARY KEY, state TEXT NOT NULL)',
      );
      this.storage.sql.exec(
        'CREATE TABLE IF NOT EXISTS metadata (id INTEGER PRIMARY KEY CHECK(id=1), state TEXT NOT NULL)',
      );
      const put = (key: string, state: string) =>
        this.storage.sql.exec(
          'INSERT INTO parts(key,state) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET state=excluded.state',
          key,
          state,
        );
      if (this.stored?.core !== next.core) put('core', next.core);
      for (const [key, state] of next.parts)
        if (this.stored?.parts.get(key) !== state) put(key, state);
      for (const key of this.stored?.parts.keys() ?? [])
        if (!next.parts.has(key))
          this.storage.sql.exec('DELETE FROM parts WHERE key=?', key);
      for (const entry of snapshots) {
        // Rewind snapshots can contain heavy chat; each string chunk is at
        // most 300 KB in UTF-8, regardless of the size of the whole snapshot.
        this.storage.sql.exec(
          'DELETE FROM parts WHERE key LIKE ?',
          `snapshot:${entry.id}:%`,
        );
        for (let offset = 0; offset < entry.before.length;) {
          let end = Math.min(entry.before.length, offset + 100_000);
          // SQLite converts isolated surrogate halves to replacement chars.
          // Keep UTF-16 pairs intact at chunk boundaries.
          const last = entry.before.charCodeAt(end - 1);
          if (end < entry.before.length && last >= 0xd800 && last <= 0xdbff)
            end--;
          put(
            `snapshot:${entry.id}:${String(offset).padStart(10, '0')}`,
            entry.before.slice(offset, end),
          );
          offset = end;
        }
      }
      const live = new Set(g.history.map((h) => h.id));
      for (const row of this.storage.sql
        .exec<{ key: string }>(
          'SELECT key FROM parts WHERE key LIKE ?',
          'snapshot:%',
        )
        .toArray())
        if (!live.has(row.key.split(':')[1]))
          this.storage.sql.exec('DELETE FROM parts WHERE key=?', row.key);
      const text = JSON.stringify(meta);
      if (new TextEncoder().encode(text).length >= PART_LIMIT)
        throw Error('Table metadata is too large.');
      this.storage.sql.exec(
        'INSERT INTO metadata(id,state) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state',
        text,
      );
    });
    this.stored = next;
  }
  /** Put the stored snapshot text back on these history entries. */
  restore(g: Game, ids: readonly string[] = []) {
    for (const entry of g.history)
      if (!entry.before && ids.includes(entry.id))
        entry.before = this.snapshot(entry.id);
  }
  snapshot(id: string) {
    if (!this.exists()) return '';
    return this.storage.sql
      .exec<{ state: string }>(
        'SELECT state FROM parts WHERE key LIKE ? ORDER BY key',
        `snapshot:${id}:%`,
      )
      .toArray()
      .map((r) => r.state)
      .join('');
  }
  reset() {
    if (!this.exists()) {
      this.stored = null;
      return;
    }
    this.storage.transactionSync(() => {
      this.storage.sql.exec('DELETE FROM parts');
      this.storage.sql.exec('DELETE FROM metadata');
    });
    this.stored = null;
  }
}
