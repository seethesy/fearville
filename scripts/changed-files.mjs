// Which files a change touches, and which of those the formatter rewrites.
// Shared by `npm run check` and CI's `prepare` job, so both format the same
// files. As a command it prints the paths to format out of a list of changed
// ones: `node scripts/changed-files.mjs changed.txt`.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const FORMATTED = /\.(ts|tsx|js|mjs|cjs|jsx|json|css)$/;
// Drizzle writes `drizzle/meta`; it has no room for a header.
const SKIPPED = /^(package-lock\.json$|Claude outputs\/|drizzle\/meta\/)/;
// A generated file says so at its top. Further down, the word belongs to the
// script that writes the header.
const GENERATED = /\bGENERATED\b/;
const HEADER_LENGTH = 200;

/** @param {string[]} args */
function runGit(args) {
  const result = spawnSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return result.status === 0 ? result.stdout : null;
}

/**
 * The files that differ from where this branch left `origin/main`: committed,
 * staged, unstaged and new ones, deleted ones included, ignored ones not.
 * `complete` is false when `origin/main` is not available; the list then
 * holds only what the last commit does not.
 * @param {(args: string[]) => string | null} [git]
 */
export function changedFiles(git = runGit) {
  const base = git(['merge-base', 'origin/main', 'HEAD'])?.trim();
  const listed = [
    git(['diff', '--name-only', '--no-renames', '-z', base || 'HEAD']),
    git(['ls-files', '--others', '--exclude-standard', '-z']),
  ];
  if (listed.includes(null)) throw new Error('git could not list the changes.');
  const files = listed.flatMap((out) => String(out).split('\0'));
  return {
    complete: Boolean(base),
    files: [...new Set(files)].filter(Boolean).sort(),
  };
}

/**
 * The paths among `files` that the formatter rewrites: existing source files
 * that nobody generated.
 * @param {string[]} files
 */
export function formattable(files) {
  return files.filter(
    (file) =>
      FORMATTED.test(file) &&
      !SKIPPED.test(file) &&
      existsSync(file) &&
      !GENERATED.test(readFileSync(file, 'utf8').slice(0, HEADER_LENGTH)),
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [list = 'changed.txt'] = process.argv.slice(2);
  for (const file of formattable(readFileSync(list, 'utf8').split('\n')))
    console.log(file);
}
