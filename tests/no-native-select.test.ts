import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// FEAR-68 AC1: every choice outside the admin pages is a bubble picker
// (components/bubble-picker.tsx). The Puzzle Room's puzzle controls keep
// theirs until FEAR-52 replaces them.
const ROOTS = ['app', 'components'];
const EXEMPT = ['components/admin/', 'components/puzzles/controls.tsx'];

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(tsx|ts|jsx|js)$/.test(name) ? [path] : [];
  });
}

void test('FEAR-68: no <select> or NativeSelect outside the admin pages', () => {
  const offenders = ROOTS.flatMap(sources)
    .map((path) => path.split('\\').join('/'))
    .filter((path) => !EXEMPT.some((e) => path.startsWith(e)))
    .flatMap((path) =>
      readFileSync(path, 'utf8')
        .split('\n')
        .map((line, i) => ({ path, line: i + 1, text: line }))
        .filter(({ text }) => /<select\b|\bNativeSelect\b/.test(text)),
    )
    .map(({ path, line, text }) => `${path}:${line}: ${text.trim()}`);
  assert.deepEqual(offenders, [], 'use BubblePicker instead');
});

void test('FEAR-68: the native select wrappers are gone', () => {
  assert.equal(existsSync('components/ui/native-select.tsx'), false);
  assert.equal(existsSync('components/ui/select.tsx'), false);
});
