import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyChanges, specsToRepeat } from '../scripts/ci-changes.mjs';

void test('a PR that only deletes code still runs the code checks', () => {
  assert.deepEqual(classifyChanges(['lib/game/old-helper.ts']), {
    code: true,
    ui: true,
  });
  assert.deepEqual(classifyChanges(['scripts/old-tool.mjs', '']), {
    code: true,
    ui: false,
  });
});

void test('server, bundler and dependency changes run the browser suite', () => {
  for (const path of [
    'app/page.tsx',
    'components/x.tsx',
    'hooks/use-x.ts',
    'lib/game/view.ts',
    'db/schema.ts',
    'drizzle/0001_x.sql',
    'public/icon.svg',
    'tests/browser/lobby.spec.ts',
    'tests/components/role-picker.test.tsx',
    'worker.ts',
    'vite.config.ts',
    'playwright.config.ts',
    'package.json',
    'package-lock.json',
  ])
    assert.equal(classifyChanges([path]).ui, true, path);
  for (const path of [
    'scripts/check.mjs',
    'tests/rite.test.ts',
    'mobile/capacitor.config.ts',
    'library/x.ts',
    'lib.md',
  ])
    assert.equal(classifyChanges([path]).ui, false, path);
});

void test('docs-only changes skip code and browser checks', () => {
  assert.deepEqual(
    classifyChanges(['docs/features.md', 'README.md', 'Claude outputs/a.png']),
    { code: false, ui: false },
  );
  assert.deepEqual(classifyChanges([]), { code: false, ui: false });
});

void test('a commit on main always runs the code checks, and the browser suite only for what it covers', () => {
  const main = (paths: string[] | null) =>
    classifyChanges(paths, { main: true });
  assert.deepEqual(main(['docs/features.md']), { code: true, ui: false });
  assert.deepEqual(main([]), { code: true, ui: false });
  assert.deepEqual(main(['docs/features.md', 'app/page.tsx']), {
    code: true,
    ui: true,
  });
});

void test('everything runs when what changed is not known', () => {
  assert.deepEqual(classifyChanges(null), { code: true, ui: true });
  assert.deepEqual(classifyChanges(null, { main: true }), {
    code: true,
    ui: true,
  });
});

void test('the specs a pull request adds or changes are repeated, ten at most', () => {
  assert.deepEqual(
    specsToRepeat(
      [
        '3\t1\ttests/browser/hub.spec.ts',
        '40\t0\ttests/browser/new.spec.ts',
        '90\t2\ttests/browser/support.ts',
        '',
      ].join('\n'),
    ),
    {
      specs: ['tests/browser/new.spec.ts', 'tests/browser/hub.spec.ts'],
      left: [],
    },
  );
  assert.deepEqual(specsToRepeat('90\t2\ttests/browser/support.ts\n'), {
    specs: [],
    left: [],
  });

  const many = Array.from(
    { length: 12 },
    (_, index) => `${index}\t1\ttests/browser/s${index}.spec.ts`,
  ).join('\n');
  const { specs, left } = specsToRepeat(many);
  assert.equal(specs.length, 10);
  assert.equal(specs[0], 'tests/browser/s11.spec.ts');
  assert.deepEqual(left, [
    'tests/browser/s1.spec.ts',
    'tests/browser/s0.spec.ts',
  ]);
});
