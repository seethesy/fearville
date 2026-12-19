// Migration number check: `npm run check:migrations`. Read-only; exits 1 on
// problems. D1 applies the files in `drizzle/` in name order and records
// each by name, so two files with one number run in an order nobody chose.
// Drizzle numbers a new migration from its journal (docs/deploy.md); this
// catches one that was numbered by hand or generated on a stale branch.
import { readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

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

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const files = readdirSync('drizzle').filter((file) => file.endsWith('.sql'));
  const problems = migrationNumberProblems(files);
  for (const problem of problems) console.error(problem);
  console.log(
    problems.length
      ? `migrations: ${problems.length} problem(s)`
      : `migrations: ok (${files.length} files)`,
  );
  process.exit(problems.length ? 1 : 0);
}
