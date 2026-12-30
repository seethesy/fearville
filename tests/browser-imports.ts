// Follows the imports of the files a browser loads, so that a test can say
// what never reaches one.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const FOLDERS = ['app', 'components', 'hooks', 'lib'];
// Type-only imports are gone from the bundle, so they do not count.
const IMPORT =
  /(?:^|[\s;}])(?:import|export)\s+(?!type\s)(?:[\w*{][^'"`;]*?\sfrom\s*)?(['"])((?:@|\.{1,2})\/[^'"]+)\1|\bimport\(\s*(['"`])((?:@|\.{1,2})\/[^'"`]+)\3/g;

function resolve(from: string, spec: string) {
  const path = spec.startsWith('@/')
    ? spec.slice(2)
    : normalize(join(dirname(from), spec));
  return ['', '.ts', '.tsx', '/index.ts', '/index.tsx']
    .map((end) => path + end)
    .find((file) => /\.\w+$/.test(file) && existsSync(join(root, file)));
}

/** Every source file a browser can load, with the file that brings it in. */
export function browserFiles() {
  const from = new Map<string, string>();
  for (const folder of FOLDERS)
    for (const name of readdirSync(join(root, folder), { recursive: true })) {
      const file = join(folder, String(name));
      if (!/\.tsx?$/.test(file)) continue;
      const source = readFileSync(join(root, file), 'utf8');
      if (/^(?:\s|\/\/.*|\/\*[^]*?\*\/)*['"]use client['"]/.test(source))
        from.set(file, 'the page');
    }
  // A Map also visits what is added while it is walked.
  for (const file of from.keys()) {
    if (!/\.tsx?$/.test(file)) continue;
    const source = readFileSync(join(root, file), 'utf8');
    for (const match of source.matchAll(IMPORT)) {
      const target = resolve(file, match[2] ?? match[4]);
      if (target && !from.has(target)) from.set(target, file);
    }
  }
  return from;
}
