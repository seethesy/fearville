import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// The statistics table's sideways scroll region is keyboard reachable.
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

// Unknown URLs render a themed not-found page in the hub shell.
void test('not-found page uses the hub shell, names the problem and links to Play', () => {
  const source = read('app/not-found.tsx');
  assert.match(source, /<HubShell[\s\S]*title="Page not found\."/);
  assert.match(source, /<AppLink className="primary" href="\/">/);
  assert.match(read('REPO_MAP.md'), /`app\/not-found\.tsx`/);
});

// Page and panel headers are the title only.
void test('no page or component uses an eyebrow line, and the hub shell takes no subtitle', () => {
  const files = (dir: string): string[] =>
    readdirSync(new URL(`../${dir}`, import.meta.url), {
      withFileTypes: true,
    }).flatMap((entry) =>
      entry.isDirectory()
        ? // `app/styles/globals/` is imported by nothing.
          `${dir}/${entry.name}` === 'app/styles/globals'
          ? []
          : files(`${dir}/${entry.name}`)
        : /\.(tsx|ts|css)$/.test(entry.name)
          ? [`${dir}/${entry.name}`]
          : [],
    );
  const offenders = [...files('app'), ...files('components')].filter((path) =>
    /eyebrow/i.test(read(path)),
  );
  assert.deepEqual(offenders, []);
  const shell = read('components/hub/shell.tsx');
  assert.doesNotMatch(shell, /subtitle/);
  assert.doesNotMatch(shell, /tagline/);
});
