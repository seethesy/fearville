// A D1-compatible wrapper over node:sqlite with every migration applied, so
// the real SQL runs in a unit test. A batch runs in one transaction and
// rolls back on any error, like D1.
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

type Value = string | number | null;

export function migratedD1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  for (const file of readdirSync('drizzle')
    .filter((f) => f.endsWith('.sql'))
    .sort())
    for (const statement of readFileSync(`drizzle/${file}`, 'utf8').split(
      '--> statement-breakpoint',
    ))
      if (statement.trim()) sqlite.exec(statement);
  const changes = (sql: string, params: Value[]) => ({
    meta: { changes: Number(sqlite.prepare(sql).run(...params).changes) },
  });
  const statement = (sql: string, params: Value[] = []) => ({
    sql,
    params,
    bind: (...values: unknown[]) => statement(sql, values as Value[]),
    run: async () => changes(sql, params),
    first: async (column?: string) => {
      const row = sqlite.prepare(sql).get(...params) ?? null;
      return (row && column ? row[column] : row) as never;
    },
    all: async () => ({
      results: sqlite.prepare(sql).all(...params) as never[],
    }),
  });
  const db = {
    prepare: (sql: string) => statement(sql),
    batch: async (list: ReturnType<typeof statement>[]) => {
      sqlite.exec('BEGIN');
      try {
        const results = list.map((s) => ({
          ...(/^\s*SELECT/i.test(s.sql)
            ? { results: sqlite.prepare(s.sql).all(...s.params) }
            : changes(s.sql, s.params)),
        }));
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
  return { db: db as unknown as D1Database, sqlite };
}
