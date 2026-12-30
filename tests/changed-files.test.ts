// The files `npm run check` and CI treat as changed, and the ones they format.
import test from 'node:test';
import assert from 'node:assert/strict';
import { changedFiles, formattable } from '../scripts/changed-files.mjs';

/** Answers like git, and records what it was asked. */
function fakeGit(answers: Record<string, string | null>) {
  const asked: string[] = [];
  const git = (args: string[]) => {
    asked.push(args.join(' '));
    return answers[args[0]] ?? null;
  };
  return { asked, git };
}

void test('changes are everything since the branch left origin/main, new files included', () => {
  const { asked, git } = fakeGit({
    'merge-base': 'abc123\n',
    diff: 'lib/b.ts\0lib/with space.ts\0',
    'ls-files': 'lib/a.ts\0',
  });
  assert.deepEqual(changedFiles(git), {
    complete: true,
    files: ['lib/a.ts', 'lib/b.ts', 'lib/with space.ts'],
  });
  assert.match(asked[1], /^diff .* abc123$/);
});

void test('without origin/main the list holds the uncommitted files and says it is not complete', () => {
  const { asked, git } = fakeGit({ diff: 'lib/b.ts\0', 'ls-files': '' });
  assert.deepEqual(changedFiles(git), {
    complete: false,
    files: ['lib/b.ts'],
  });
  assert.match(asked[1], /^diff .* HEAD$/);
});

void test('the formatter takes existing source files that nobody generated', () => {
  assert.deepEqual(
    formattable([
      'lib/http.ts',
      'package.json',
      'app/globals.css',
      // Writes a generated header, and is not generated itself.
      'scripts/generate-rite-bank.mjs',
      'AGENTS.md',
      'package-lock.json',
      'lib/deleted-file.ts',
      'lib/rite/bank-data.ts',
      'lib/puzzles/spell/words/words-data.ts',
      'public/rite/manifest.json',
      'drizzle/meta/_journal.json',
    ]),
    [
      'lib/http.ts',
      'package.json',
      'app/globals.css',
      'scripts/generate-rite-bank.mjs',
    ],
  );
});
