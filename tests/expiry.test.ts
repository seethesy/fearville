import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EXPIRING_TABLES, pruneExpired } from '../lib/runtime/expiry.ts';
import { PUBLISHED_TEXT_MS } from '../lib/ui-text/published.ts';
import { dropPublishedText, publishedText } from '../lib/ui-text/published.ts';
import { UI_TEXT } from '../lib/ui-text/registry.ts';
import { statRowsSql } from '../lib/feedback/report.ts';
import { DEFAULT_AVATAR, normalizeAvatar } from '../lib/game/avatars.ts';
import {
  migrationNumberProblems,
  migrationSqlProblems,
} from '../scripts/check-migrations.mjs';
import { migratedD1 } from './sqlite-d1.ts';

type Sqlite = ReturnType<typeof migratedD1>['sqlite'];
type Column = {
  name: string;
  type: string;
  notnull: number;
  dflt_value: unknown;
  pk: number;
};
let filled = 0;

/** Insert a row, filling every required column the caller left out. */
function seed(sqlite: Sqlite, table: string, values: Record<string, unknown>) {
  const columns = sqlite
    .prepare(`PRAGMA table_info(${table})`)
    .all() as unknown as Column[];
  const row: Record<string, unknown> = {};
  for (const c of columns) {
    if (c.name in values) row[c.name] = values[c.name];
    else if (/INT/i.test(c.type) && c.pk)
      continue; // the database numbers it
    else if (c.notnull && c.dflt_value === null)
      row[c.name] = /INT|REAL/i.test(c.type) ? 0 : `${c.name}-${++filled}`;
  }
  const names = Object.keys(row);
  sqlite
    .prepare(
      `INSERT INTO ${table} (${names.join(',')}) VALUES (${names.map(() => '?').join(',')})`,
    )
    .run(...(Object.values(row) as (string | number | null)[]));
}
const keys = (sqlite: Sqlite, table: string, column: string) =>
  (
    sqlite.prepare(`SELECT ${column} AS k FROM ${table} ORDER BY 1`).all() as {
      k: string;
    }[]
  ).map((r) => r.k);

const NOW = 1_000_000;
const primary = (sqlite: Sqlite, table: string) =>
  (
    sqlite.prepare(`PRAGMA table_info(${table})`).all() as unknown as Column[]
  ).find((c) => c.pk)!.name;

void test('the scheduled cleanup deletes lapsed rows and nothing that still works', async () => {
  const { db, sqlite } = migratedD1();
  seed(sqlite, 'accounts', { id: 'admin' });
  seed(sqlite, 'accounts', { id: 'player' });
  seed(sqlite, 'sessions', { code: 'LIVE' });
  seed(sqlite, 'sessions', { code: 'SAND' });
  for (const table of EXPIRING_TABLES) {
    const key = primary(sqlite, table);
    const owner =
      table === 'members'
        ? { code: 'LIVE' }
        : table === 'account_sessions' || table === 'native_codes'
          ? { account: 'player' }
          : table === 'admin_confirmations'
            ? { admin: 'admin' }
            : {};
    seed(sqlite, table, { ...owner, [key]: 'lapsed', expires: NOW - 1 });
    seed(sqlite, table, { ...owner, [key]: 'edge', expires: NOW });
    seed(sqlite, table, { ...owner, [key]: 'live', expires: NOW + 1 });
  }
  // Admin views follow their account session.
  seed(sqlite, 'admin_views', { session: 'live', admin: 'admin' });
  seed(sqlite, 'admin_views', { session: 'lapsed', admin: 'admin' });
  seed(sqlite, 'admin_views', { session: 'never', admin: 'admin' });
  // Grants: an observer's follows its credential, any grant follows its
  // table, and a sandbox grant outlives its credential.
  seed(sqlite, 'admin_table_grants', {
    token: 'live',
    admin: 'admin',
    code: 'LIVE',
    mode: 'observe',
  });
  seed(sqlite, 'admin_table_grants', {
    token: 'lapsed',
    admin: 'admin',
    code: 'LIVE',
    mode: 'observe',
  });
  seed(sqlite, 'admin_table_grants', {
    token: 'sandbox-lapsed',
    admin: 'admin',
    code: 'SAND',
    mode: 'sandbox',
  });
  seed(sqlite, 'admin_table_grants', {
    token: 'sandbox-gone',
    admin: 'admin',
    code: 'GONE',
    mode: 'sandbox',
  });

  const deleted = await pruneExpired(db, NOW);

  for (const table of EXPIRING_TABLES) {
    assert.deepEqual(
      keys(sqlite, table, primary(sqlite, table)),
      ['live'],
      table,
    );
    assert.equal(deleted[table], 2, table);
  }
  assert.deepEqual(keys(sqlite, 'admin_views', 'session'), ['live']);
  assert.equal(deleted.admin_views, 2);
  assert.deepEqual(keys(sqlite, 'admin_table_grants', 'token'), [
    'live',
    'sandbox-lapsed',
  ]);
  assert.equal(deleted.admin_table_grants, 2);
  // The tables, accounts and everything else are untouched.
  assert.deepEqual(keys(sqlite, 'sessions', 'code'), ['LIVE', 'SAND']);
  assert.deepEqual(keys(sqlite, 'accounts', 'id'), ['admin', 'player']);

  // A second run has nothing left to do.
  const again = await pruneExpired(db, NOW);
  assert.deepEqual([...new Set(Object.values(again))], [0]);
});

const INDEXES: Record<string, [table: string, columns: string[]]> = {
  idx_rate_limits_expires: ['rate_limits', ['expires']],
  idx_lobby_closures_expires: ['lobby_closures', ['expires']],
  idx_account_seats_code_player: ['account_seats', ['code', 'player']],
  idx_games_code: ['games', ['code']],
  idx_account_sessions_expires: ['account_sessions', ['expires']],
  idx_oauth_flows_expires: ['oauth_flows', ['expires']],
  idx_native_codes_expires: ['native_codes', ['expires']],
};

void test('the migrations create the lookup and expiry indexes, and the queries use them', () => {
  const { sqlite } = migratedD1();
  for (const [name, [table, columns]] of Object.entries(INDEXES)) {
    const index = sqlite
      .prepare(
        "SELECT tbl_name FROM sqlite_master WHERE type='index' AND name=?",
      )
      .get(name) as { tbl_name: string } | undefined;
    assert.equal(index?.tbl_name, table, name);
    assert.deepEqual(
      (
        sqlite.prepare(`PRAGMA index_info(${name})`).all() as { name: string }[]
      ).map((c) => c.name),
      columns,
      name,
    );
  }
  const plan = (sql: string) =>
    (sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[])
      .map((r) => r.detail)
      .join('; ');
  for (const table of [
    'rate_limits',
    'lobby_closures',
    'account_sessions',
    'oauth_flows',
    'native_codes',
  ])
    assert.match(
      plan(`DELETE FROM ${table} WHERE expires<=1`),
      new RegExp(`USING (COVERING )?INDEX idx_${table}_expires`),
      table,
    );
  assert.match(
    plan("SELECT account FROM account_seats WHERE code='A' AND player='p'"),
    /idx_account_seats_code_player/,
  );
  assert.match(plan("SELECT id FROM games WHERE code='A'"), /idx_games_code/);
});

void test('adding the indexes to a database that already has rows keeps the rows', () => {
  const { sqlite } = migratedD1();
  const added = readFileSync('drizzle/0025_expiry_indexes.sql', 'utf8');
  sqlite.exec('PRAGMA foreign_keys = OFF');
  for (const name of Object.keys(INDEXES))
    if (added.includes(name)) sqlite.exec(`DROP INDEX ${name}`);
  seed(sqlite, 'accounts', { id: 'a' });
  seed(sqlite, 'rate_limits', { key: 'k', count: 3, expires: 9 });
  seed(sqlite, 'account_sessions', { hash: 'h', account: 'a', expires: 9 });
  seed(sqlite, 'account_seats', { code: 'A', player: 'p', account: 'a' });
  const before = {
    limits: sqlite.prepare('SELECT * FROM rate_limits').all(),
    sessions: sqlite.prepare('SELECT * FROM account_sessions').all(),
    seats: sqlite.prepare('SELECT * FROM account_seats').all(),
  };
  // Twice: the migration is safe to apply where the indexes already exist.
  for (let run = 0; run < 2; run++)
    for (const statement of added.split('--> statement-breakpoint'))
      sqlite.exec(statement);
  assert.deepEqual(
    {
      limits: sqlite.prepare('SELECT * FROM rate_limits').all(),
      sessions: sqlite.prepare('SELECT * FROM account_sessions').all(),
      seats: sqlite.prepare('SELECT * FROM account_seats').all(),
    },
    before,
  );
  assert.doesNotMatch(added, /\b(DROP|ALTER|DELETE|UPDATE|INSERT)\b/i);
  for (const statement of added
    .split('--> statement-breakpoint')
    .map((s) => s.replace(/^--.*$/gm, '').trim()))
    assert.match(statement, /^CREATE INDEX IF NOT EXISTS /);
});

void test('published UI text is read once per 30 seconds and again right after a change', async () => {
  const { db, sqlite } = migratedD1();
  const [key, other] = Object.keys(UI_TEXT);
  let reads = 0;
  const counting = {
    prepare: (sql: string) => {
      reads++;
      return db.prepare(sql);
    },
  } as unknown as D1Database;
  const publish = (k: string, value: string) =>
    seed(sqlite, 'ui_text_versions', { key: k, value });
  dropPublishedText();
  publish(key, 'first');
  publish('not-a-registered-text', 'ignored');

  const first = await publishedText(counting, 1000);
  assert.equal(first[key].value, 'first');
  assert.deepEqual(Object.keys(first), [key]);
  assert.equal(reads, 1);

  // Published elsewhere: this isolate keeps its answer until it is 30 s old.
  publish(key, 'second');
  assert.equal(
    (await publishedText(counting, 1000 + PUBLISHED_TEXT_MS - 1))[key].value,
    'first',
  );
  assert.equal(reads, 1);
  const later = await publishedText(counting, 1000 + PUBLISHED_TEXT_MS);
  assert.equal(later[key].value, 'second');
  assert.ok(later[key].version > first[key].version);
  assert.equal(reads, 2);

  // Published here: the kept answer is dropped at once.
  publish(other, 'third');
  dropPublishedText();
  const fresh = await publishedText(counting, 1001 + PUBLISHED_TEXT_MS);
  assert.equal(fresh[other].value, 'third');
  assert.equal(reads, 3);
  dropPublishedText();
});

void test('feedback statistics read only the form and the answers', async () => {
  const { db, sqlite } = migratedD1();
  sqlite.exec('PRAGMA foreign_keys = OFF');
  for (const [id, created] of [
    ['old', 1],
    ['new', 2],
  ] as const)
    seed(sqlite, 'feedback_submissions', {
      id,
      form: 'bug:1',
      context: 'bug',
      answers: `{"id":"${id}"}`,
      client: '{"large":"context"}',
      game: '{"large":"context"}',
      created,
    });
  seed(sqlite, 'feedback_submissions', { id: 'idea', context: 'idea' });
  const rows = (
    await db
      .prepare(statRowsSql(' WHERE context=?'))
      .bind('bug', 5000)
      .all<Record<string, unknown>>()
  ).results;
  assert.deepEqual(
    rows.map((r) => ({ ...r })),
    [
      { form: 'bug:1', answers: '{"id":"new"}' },
      { form: 'bug:1', answers: '{"id":"old"}' },
    ],
  );
});

void test('a stored avatar that is no longer offered reads as the current default', () => {
  // `account_profiles.avatar` still defaults to a retired preset in the
  // database; nothing shows it, because every read goes through this.
  assert.equal(normalizeAvatar('ghost') ?? DEFAULT_AVATAR, DEFAULT_AVATAR);
  assert.match(
    readFileSync('db/schema.ts', 'utf8'),
    /avatar: text\('avatar'\)\.notNull\(\)\.default\('ghost'\)/,
  );
});

void test('a migration may not reuse a number', () => {
  const applied = [
    '0013_a.sql',
    '0014_storyteller_feedback.sql',
    '0014_trust_ledger.sql',
    '0015_b.sql',
    '0016_puzzle_generation.sql',
    '0016_ui_text_wiki.sql',
    '0017_c.sql',
  ];
  assert.deepEqual(migrationNumberProblems(applied), []);
  for (const added of ['0017_again.sql', '0014_third.sql', '0016_other.sql']) {
    const problems = migrationNumberProblems([...applied, added]);
    assert.equal(problems.length, 1, added);
    assert.match(problems[0], /^00\d\d: .+ share this number\./);
    assert.ok(problems[0].includes(added));
  }
  assert.match(
    migrationNumberProblems([...applied, 'next.sql'])[0],
    /^next\.sql: a migration is named/,
  );
});

const DESTRUCTIVE_SQL: [kind: RegExp, sql: string][] = [
  [/DROP TABLE accounts\./, 'DROP TABLE `accounts`;'],
  [/DROP TABLE accounts\./, 'drop table if exists accounts'],
  [
    /DROP COLUMN accounts\.handle\./,
    'ALTER TABLE `accounts` DROP COLUMN `handle`;',
  ],
  [/DROP COLUMN accounts\.handle\./, 'ALTER TABLE accounts DROP handle;'],
  [/RENAME of accounts\./, 'ALTER TABLE `accounts` RENAME TO `players`;'],
  [
    /RENAME of accounts\.handle\./,
    'ALTER TABLE `accounts` RENAME COLUMN `handle` TO `name`;',
  ],
  [
    /RENAME of accounts\.handle\./,
    'ALTER TABLE accounts RENAME handle TO name;',
  ],
  [/DELETE FROM sessions\./, "DELETE FROM sessions WHERE code='A';"],
  [
    /DELETE FROM sessions\./,
    'WITH old AS (SELECT 1) DELETE /* all */ FROM `sessions`;',
  ],
  [
    /table rebuild of accounts\./,
    `PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE \`__new_accounts\` (\`id\` text PRIMARY KEY NOT NULL);
--> statement-breakpoint
INSERT INTO \`__new_accounts\`("id") SELECT "id" FROM \`accounts\`;--> statement-breakpoint
DROP TABLE \`accounts\`;--> statement-breakpoint
ALTER TABLE \`__new_accounts\` RENAME TO \`accounts\`;--> statement-breakpoint
PRAGMA foreign_keys=ON;`,
  ],
  [
    /ADD COLUMN accounts\.age is NOT NULL without a DEFAULT\./,
    'ALTER TABLE `accounts` ADD `age` integer NOT NULL;',
  ],
  [
    /ADD COLUMN accounts\.age is NOT NULL without a DEFAULT\./,
    'ALTER TABLE accounts ADD COLUMN age integer NOT NULL CHECK(age IN (1, 2));',
  ],
];

void test('a migration may not drop, rename, rebuild, delete or require', () => {
  for (const [kind, sql] of DESTRUCTIVE_SQL) {
    // Also after a statement and a trigger that are fine.
    const later = `CREATE TABLE a (id text);
CREATE TRIGGER t AFTER INSERT ON a BEGIN UPDATE a SET id='x'; END;
${sql}`;
    for (const text of [sql, later]) {
      const { problems, notice } = migrationSqlProblems('0099_x.sql', text);
      assert.equal(problems.length, 1, text);
      assert.match(problems[0], /^0099_x\.sql: .+additive only.+deploy\.md/);
      assert.match(problems[0], kind);
      assert.equal(notice, null);
    }
  }
});

void test('a marked destructive migration passes with a notice', () => {
  for (const [, sql] of DESTRUCTIVE_SQL) {
    const { problems, notice } = migrationSqlProblems(
      '0099_x.sql',
      `-- destructive: nothing reads it since the last release\n${sql}`,
    );
    assert.deepEqual(problems, []);
    assert.match(
      notice!,
      /^0099_x\.sql is marked destructive \(.+\): nothing reads it since the last release$/,
    );
  }
  // The marker needs its reason, on the first line.
  for (const marker of ['-- destructive:', '-- drops it\n-- destructive: old'])
    assert.equal(
      migrationSqlProblems('0099_x.sql', `${marker}\nDROP TABLE a;`).problems
        .length,
      1,
      marker,
    );
});

void test('additive statements, triggers, comments and quoted text pass the migration check', () => {
  for (const sql of [
    'CREATE TABLE a (id text NOT NULL REFERENCES b(id) ON DELETE cascade);',
    'ALTER TABLE a ADD b text;',
    "ALTER TABLE `a` ADD `b` text DEFAULT 'x' NOT NULL;",
    'ALTER TABLE a ADD COLUMN b integer NOT NULL DEFAULT (1 + (2));',
    'ALTER TABLE a ADD b text CHECK(b IS NOT NULL);',
    "UPDATE a SET b='c' WHERE d=1;",
    `CREATE TRIGGER t AFTER DELETE ON a WHEN json_valid(OLD.b) BEGIN
  DELETE FROM c WHERE d=(SELECT CASE WHEN e THEN 1 END FROM f);
  DELETE FROM g;
END;`,
    'CREATE TEMP TRIGGER t BEFORE INSERT ON a BEGIN DELETE FROM b; END',
    '-- DROP TABLE a;\n/* DELETE FROM a; */ CREATE INDEX i ON a (b);',
    "INSERT INTO a VALUES ('it''s; DROP TABLE a; DELETE FROM a');",
    'CREATE TABLE "DROP TABLE a" (`delete from b` text, [rename to c] text);',
    'ALTER TABLE a ADD `not null` text;',
  ])
    assert.deepEqual(
      migrationSqlProblems('0099_x.sql', sql),
      { problems: [], notice: null },
      sql,
    );
});
