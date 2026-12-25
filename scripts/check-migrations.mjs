// Migration check: `npm run check:migrations`. Read-only; exits 1 on
// problems.
// Numbers: D1 applies the files in `drizzle/` in name order and records each
// by name, so two files with one number run in an order nobody chose. Drizzle
// numbers a new migration from its journal (docs/deploy.md); this catches one
// that was numbered by hand or generated on a stale branch.
// SQL: every merge deploys, and a rolled back Worker keeps the migrated
// database, so a migration may only add. A file that drops, renames, rebuilds
// or deletes fails unless its first line says why (DESTRUCTIVE).
import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { splitStatements } from './sql-statements.mjs';

// The two numbers that were used twice before this check existed. Their
// files are applied everywhere and are never renamed.
const SHARED = {
  '0014': ['0014_storyteller_feedback.sql', '0014_trust_ledger.sql'],
  '0016': ['0016_puzzle_generation.sql', '0016_ui_text_wiki.sql'],
};

/**
 * Problems with the numbers of these migration file names, one line each:
 * a name that does not start with four digits, and a number more than one
 * file uses (apart from the known pairs, exactly as listed).
 */
export function migrationNumberProblems(files) {
  const problems = [];
  const byNumber = new Map();
  for (const file of [...files].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
    const number = /^(\d{4})_.+\.sql$/.exec(file)?.[1];
    if (!number) {
      problems.push(`${file}: a migration is named NNNN_name.sql.`);
      continue;
    }
    byNumber.set(number, [...(byNumber.get(number) ?? []), file]);
  }
  for (const [number, names] of byNumber) {
    if (names.length < 2) continue;
    const known = SHARED[number] ?? [];
    if (names.every((name) => known.includes(name))) continue;
    problems.push(
      `${number}: ${names.join(', ')} share this number.${
        known.length ? ` Only ${known.join(' and ')} may.` : ''
      } Delete the newer file, its journal entry and its snapshot, then generate it again (docs/deploy.md).`,
    );
  }
  return problems;
}

// The first line of a deliberate destructive step: the second release of a
// two-release change.
const DESTRUCTIVE = /^--[ \t]*destructive:[ \t]*(\S.*)/i;
const ADDITIVE_RULE =
  'Migrations are additive only; the second release of a removal starts the file with `-- destructive: <reason>` (docs/deploy.md).';

/**
 * One statement on one line, reduced to what the patterns below read: no
 * comments, empty strings, and every quoted identifier as "name" with only
 * word characters in it, so that no keyword is found in quoted text.
 */
function plainSql(statement) {
  return statement
    .replace(
      /--.*|\/\*[^]*?(?:\*\/|$)|'(?:[^']|'')*'|(["`])((?:(?!\1)[^]|\1\1)*)\1|\[([^\]]*)\]/g,
      (text, _quote, quoted, bracketed) => {
        const name = quoted ?? bracketed;
        if (name !== undefined) return ` "${name.replace(/\W/g, '_')}" `;
        return text[0] === "'" ? " '' " : ' ';
      },
    )
    .replace(/\s+/g, ' ')
    .replace(/ ?\. ?/g, '.')
    .trim();
}

/** The statements of `sql` outside trigger bodies, as `plainSql` text. */
function topLevelStatements(sql) {
  const statements = [];
  let inTrigger = false;
  for (const statement of splitStatements(sql).map(plainSql)) {
    // A trigger body holds whole statements, so its END stands alone.
    if (inTrigger) inTrigger = !/^END$/i.test(statement);
    else if (/^CREATE (?:TEMP(?:ORARY)? )?TRIGGER /i.test(statement))
      inTrigger = true;
    else statements.push(statement);
  }
  return statements;
}

/** Whether a column definition says NOT NULL and gives no default. */
function requiredWithoutDefault(definition) {
  // A NOT NULL inside a CHECK or an expression is not the column's own.
  let own = definition;
  while (/\([^()]*\)/.test(own)) own = own.replace(/\([^()]*\)/g, ' ');
  return /\bNOT NULL\b/i.test(own) && !/\bDEFAULT\s+(?!NULL\b)/i.test(own);
}

/**
 * What `sql` takes away from a Worker that knows only the old schema: the
 * kind of each statement and what it is about.
 */
function destructiveSteps(sql) {
  const statements = topLevelStatements(sql);
  const match = (pattern, text) =>
    (pattern.exec(text) ?? []).map((part) => part?.replaceAll('"', ''));
  // The generator changes a column by filling a `__new_` table and renaming
  // it over the old one: one step, reported at the rename.
  const rebuilt = statements.flatMap((statement) => {
    const [, from, to] = match(
      /^ALTER TABLE (\S+) RENAME TO (\S+)/i,
      statement,
    );
    return from?.includes('__new_') ? [to] : [];
  });
  return statements.flatMap((statement) => {
    const [, dropped] = match(/^DROP TABLE (?:IF EXISTS )?(\S+)/i, statement);
    if (dropped)
      return rebuilt.includes(dropped) ? [] : [`DROP TABLE ${dropped}`];

    const [, emptied] = match(/\bDELETE FROM (\S+)/i, statement);
    if (emptied) return [`DELETE FROM ${emptied}`];

    const [, table, change] = /^ALTER TABLE (\S+) (.+)/i.exec(statement) ?? [];
    if (!table) return [];
    const name = table.replaceAll('"', '');
    const [, column] = match(/^DROP (?:COLUMN )?(\S+)/i, change);
    if (column) return [`DROP COLUMN ${name}.${column}`];
    const [, to] = match(/^RENAME TO (\S+)/i, change);
    if (to)
      return [
        rebuilt.includes(to) ? `table rebuild of ${to}` : `RENAME of ${name}`,
      ];
    const [, renamed] = match(/^RENAME (?:COLUMN )?(\S+) TO /i, change);
    if (renamed) return [`RENAME of ${name}.${renamed}`];
    const [, added, definition] = match(/^ADD (?:COLUMN )?(\S+)(.*)/i, change);
    return added && requiredWithoutDefault(definition)
      ? [`ADD COLUMN ${name}.${added} is NOT NULL without a DEFAULT`]
      : [];
  });
}

/**
 * What the SQL of one migration file does against the additive rule, one
 * line each: dropping, renaming or rebuilding a table, dropping or renaming
 * a column, deleting rows, or adding a required column without a default.
 * Trigger bodies and UPDATE are not judged. A file marked DESTRUCTIVE has no
 * problems; `notice` names its steps and its reason for the reviewer.
 */
export function migrationSqlProblems(file, sql) {
  const steps = destructiveSteps(sql);
  const reason = DESTRUCTIVE.exec(sql)?.[1].trim();
  if (reason)
    return {
      problems: [],
      notice: `${file} is marked destructive (${steps.join(', ') || 'no such statement found'}): ${reason}`,
    };
  return {
    problems: steps.map((step) => `${file}: ${step}. ${ADDITIVE_RULE}`),
    notice: null,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const files = readdirSync('drizzle').filter((file) => file.endsWith('.sql'));
  const problems = migrationNumberProblems(files);
  for (const file of files) {
    const sql = readFileSync(`drizzle/${file}`, 'utf8');
    const { problems: found, notice } = migrationSqlProblems(file, sql);
    problems.push(...found);
    // The prefix carries the line into the summary of `npm run check`.
    if (notice) console.log(`migrations: ${notice}`);
  }
  for (const problem of problems) console.error(problem);
  console.log(
    problems.length
      ? `migrations: ${problems.length} problem(s)`
      : `migrations: ok (${files.length} files)`,
  );
  process.exit(problems.length ? 1 : 0);
}
