import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// FEAR-25: the statistics table's sideways scroll region is keyboard reachable.
void test('statistics table scroll region is focusable, named by its caption and shows a focus ring', () => {
  const source = read('components/social/record.tsx');
  const region =
    source.match(
      /<section\s+className="statistics-table-wrap"[\s\S]*?>/,
    )?.[0] ?? '';
  assert.match(region, /aria-labelledby=\{captionId\}/);
  assert.match(region, /tabIndex=\{0\}/);
  assert.match(source, /<caption id=\{captionId\}>/);
  assert.match(
    read('app/globals.css'),
    /\.statistics-table-wrap:focus-visible\s*\{\s*outline:/,
  );
});

// FEAR-27: unknown URLs render a themed not-found page in the hub shell.
void test('not-found page uses the hub shell, names the problem and links to Play', () => {
  const source = read('app/not-found.tsx');
  assert.match(source, /<HubShell[\s\S]*title="Page not found\."/);
  assert.match(source, /<AppLink className="primary" href="\/">/);
  assert.match(read('REPO_MAP.md'), /`app\/not-found\.tsx`/);
});
