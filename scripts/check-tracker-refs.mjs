// Tracker reference check: `npm run check:refs`. Read-only; exits 1 on problems.
// Linear keys (FEAR-12, P-FEAR-12) belong in Linear, commit messages and PR
// bodies, never in code, comments, docs, tests or config: they go stale and
// say nothing to a reader without tracker access. `FEAR-123` is the one
// placeholder allowed, for docs that explain the key format.
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const PATTERN = /\b(?:P-)?FEAR-(\d+)\b/g;
const PLACEHOLDER = '123';
// Generated or vendored files that never hold hand-written text, and this
// check and its test, which name sample keys.
const EXCLUDED = [
  ':!scripts/check-tracker-refs.mjs',
  ':!tests/tracker-refs.test.ts',
  ':!package-lock.json',
  ':!mobile/package-lock.json',
  ':!lib/rite/bank-data.ts',
  ':!lib/puzzles/spell/words/',
  ':!drizzle/meta',
];

/** Tracker keys in `text`, as `{ line, key }`, placeholder excluded. */
export function findTrackerRefs(text) {
  const found = [];
  text.split('\n').forEach((content, index) => {
    for (const match of content.matchAll(PATTERN))
      if (match[1] !== PLACEHOLDER)
        found.push({ line: index + 1, key: match[0] });
  });
  return found;
}

function main() {
  const result = spawnSync(
    'git',
    ['grep', '-nIE', '(P-)?FEAR-[0-9]+', '--', '.', ...EXCLUDED],
    { encoding: 'utf8' },
  );
  if (result.status !== 0 && result.status !== 1)
    throw new Error(`git grep failed: ${result.stderr}`);
  const problems = [];
  for (const row of String(result.stdout).split('\n').filter(Boolean)) {
    const [, file, line, content] = /^(.*?):(\d+):(.*)$/.exec(row) ?? [];
    for (const { key } of findTrackerRefs(content ?? ''))
      problems.push(`${file}:${line}: tracker key ${key}`);
  }
  for (const problem of problems) console.log(problem);
  if (problems.length) {
    console.log(
      `tracker refs: ${problems.length} problem(s). Keys go in Linear, commits and PR bodies only; describe the behaviour instead (AGENTS.md, Rules).`,
    );
    process.exit(1);
  }
  console.log('tracker refs: ok');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await import('./check-shared-skills.mjs');
  main();
}
