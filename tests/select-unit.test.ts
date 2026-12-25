// The changed-only mode of the unit tests: which test files a change picks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path/posix';
import { importsOf, READS, selectUnitTests } from '../scripts/select-unit.mjs';

const TREE: Record<string, string> = {
  'tests/a.test.ts': "import { a } from '../lib/a.ts';",
  'tests/b.test.ts': "import {\n  b,\n} from '../lib/b.ts';",
  'tests/c.test.ts': "import type { A } from '../lib/a.ts';",
  'tests/d.test.ts': "import { db } from './helper.ts';",
  'tests/helper.ts': "import { readFileSync } from 'node:fs';",
  'lib/a.ts': "export * from './deep.ts';",
  'lib/b.ts': "const later = () => import('./a.ts');",
  'lib/deep.ts': 'export const a = 1;',
};
const tests = Object.keys(TREE).filter((path) => path.endsWith('.test.ts'));
const pick = (...changed: string[]) =>
  selectUnitTests({
    changed,
    tests,
    read: (path) => TREE[path] ?? null,
    reads: {
      'tests/c.test.ts': ['docs/report.md'],
      'tests/helper.ts': ['drizzle/'],
    },
  });

void test('a change picks the tests that import it, directly or through other modules', () => {
  assert.deepEqual(pick('lib/b.ts'), { files: ['tests/b.test.ts'] });
  // Through a re-export and a dynamic import; a type-only import loads
  // nothing.
  assert.deepEqual(pick('lib/deep.ts'), {
    files: ['tests/a.test.ts', 'tests/b.test.ts'],
  });
  // A deleted module still counts for whoever imports it.
  delete TREE['lib/deep.ts'];
  assert.equal(pick('lib/deep.ts').files.length, 2);
});

void test('a changed test file runs, and a file no test reaches picks nothing', () => {
  assert.deepEqual(pick('tests/c.test.ts'), { files: ['tests/c.test.ts'] });
  assert.deepEqual(pick('lib/unused.ts', 'docs/other.md'), { files: [] });
  assert.deepEqual(pick(), { files: [] });
});

void test('a file read from disk picks its readers, also through a helper', () => {
  assert.deepEqual(pick('docs/report.md'), { files: ['tests/c.test.ts'] });
  assert.deepEqual(pick('drizzle/0001_x.sql'), { files: ['tests/d.test.ts'] });
});

void test('a change nothing can trace picks every test and says why', () => {
  for (const path of [
    'package.json',
    'tsconfig.json',
    'scripts/run-unit.mjs',
    'scripts/quiet-reporter.mjs',
  ])
    assert.deepEqual(pick('lib/b.ts', path), {
      files: tests,
      reason: `${path} changed`,
    });
});

void test('every repository path a unit test reads from disk is in the table', () => {
  const self = 'tests/select-unit.test.ts';
  // A quoted path, or any quoted name handed straight to a read call; what
  // follows `from` is an import.
  const quoted =
    /(from\s+|(?:readFileSync|readdirSync|statSync|existsSync)\(\s*)?(['"`])([\w./-]+)\2/g;
  const missing: string[] = [];
  // The unit tests and the helpers they import, not the integration suites.
  const files = new Set(
    readdirSync('tests')
      .filter((name) => name.endsWith('.test.ts'))
      .map((name) => `tests/${name}`),
  );
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    for (const path of importsOf(file, source))
      if (/^tests\/[^/]+\.ts$/.test(path) && existsSync(path)) files.add(path);
    if (file === self || !/\b(read\w+|stat|exists|glob)Sync\(/.test(source))
      continue;
    // A pattern's folders cannot be read off it, so only ask for an entry.
    if (source.includes('globSync(') && !READS[file])
      missing.push(`${file}: the folders of its globSync pattern`);
    const imported = importsOf(file, source);
    for (const [, before = '', , text] of source.matchAll(quoted)) {
      if (before.startsWith('from') || (!before && !/\w[./]\w/.test(text)))
        continue;
      const path = text.startsWith('.') ? join('tests', text) : text;
      if (path.startsWith('/') || !existsSync(path)) continue;
      const listed = (READS[file] ?? []).some((entry) =>
        entry.endsWith('/') ? `${path}/`.startsWith(entry) : entry === path,
      );
      if (!listed && !imported.includes(path)) missing.push(`${file}: ${path}`);
    }
  }
  assert.deepEqual(missing, [], 'add them to READS in scripts/select-unit.mjs');
  for (const reader of Object.keys(READS))
    assert.ok(existsSync(reader), `${reader} is in READS but does not exist`);
});
