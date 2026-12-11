// FEAR-6: the shared HTTP helpers stay free of domain imports, and the
// account service no longer reaches the game store.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

const root = new URL('..', import.meta.url).pathname;

function resolve(from: string, spec: string) {
  let base: string;
  if (spec.startsWith('@/')) base = spec.slice(2);
  else if (spec.startsWith('.')) base = normalize(join(dirname(from), spec));
  else return null;
  for (const candidate of [
    base,
    base + '.ts',
    base + '.tsx',
    join(base, 'index.ts'),
  ])
    if (/\.tsx?$/.test(candidate) && existsSync(join(root, candidate)))
      return candidate;
  return null;
}

// Every static import or re-export, type-only ones included.
function imports(file: string) {
  const source = readFileSync(join(root, file), 'utf8');
  const out: string[] = [];
  for (const m of source.matchAll(
    /(?:^|\n)\s*(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]/g,
  )) {
    const target = resolve(file, m[1]);
    if (target) out.push(target);
  }
  return out;
}

void test('lib/http imports nothing from a domain folder', () => {
  const files = [
    'lib/http.ts',
    ...readdirSync(join(root, 'lib/http')).map((f) => 'lib/http/' + f),
  ];
  for (const file of files)
    for (const target of imports(file))
      assert.ok(
        target.startsWith('lib/http') || target.startsWith('db/'),
        `${file} imports ${target}`,
      );
});

function reachable(start: string) {
  const seen = new Set<string>();
  const queue = [start];
  while (queue.length) {
    const file = queue.shift()!;
    if (seen.has(file)) continue;
    seen.add(file);
    queue.push(...imports(file));
  }
  return seen;
}

void test('lib/accounts/service.ts cannot reach lib/game/store.ts', () => {
  // The store still imports the account service, so the walk must find it.
  assert.ok(reachable('lib/game/store.ts').has('lib/accounts/service.ts'));
  assert.ok(!reachable('lib/accounts/service.ts').has('lib/game/store.ts'));
});
