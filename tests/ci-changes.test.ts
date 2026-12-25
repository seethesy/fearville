import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyChanges } from '../scripts/ci-changes.mjs';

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
