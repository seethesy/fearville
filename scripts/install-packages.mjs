// Installs only the packages one CI job uses into node_modules, in a second
// or two instead of the ten that all of them take:
//
//   node scripts/install-packages.mjs browser
//
// It copies their entries out of package-lock.json and runs `npm ci` on the
// copy, so versions and checksums are the ones a full install has.
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * What each kind of job uses. tests/install-packages.test.ts fails when a
 * browser spec or its runner imports a package that is not here.
 * @type {Record<string, string[]>}
 */
export const JOBS = {
  // Format a pull request.
  formatter: ['oxfmt'],
  // Run browser specs against the built Worker. Wrangler brings Miniflare.
  browser: ['@axe-core/playwright', '@playwright/test', 'wrangler'],
  // Merge the reports of the browser shards.
  report: ['@playwright/test'],
};

/**
 * @typedef {{
 *   version?: string;
 *   dependencies?: Record<string, string>;
 *   optionalDependencies?: Record<string, string>;
 *   peerDependencies?: Record<string, string>;
 * }} Entry
 */

/**
 * The entries of a lockfile that `names` need, by their place in
 * node_modules.
 * @param {string[]} names
 * @param {Record<string, Entry>} packages
 */
export function neededPackages(names, packages) {
  /**
   * Where a package at `from` finds `name`: in its own node_modules, then in
   * each one above it.
   * @param {string} from
   * @param {string} name
   */
  const resolve = (from, name) => {
    for (let at = from; ; at = at.slice(0, at.lastIndexOf('node_modules/'))) {
      const place = `${at && `${at.replace(/\/$/, '')}/`}node_modules/${name}`;
      if (packages[place]) return place;
      if (!at) return undefined;
    }
  };
  // A Set also visits what is added while it is walked.
  const places = new Set(names.map((name) => `node_modules/${name}`));
  for (const place of places) {
    const entry = packages[place];
    if (!entry) throw new Error(`package-lock.json has no ${place}.`);
    // An optional or peer package that is not in the lockfile is not
    // installed by a full install either.
    for (const name of Object.keys({
      ...entry.dependencies,
      ...entry.optionalDependencies,
      ...entry.peerDependencies,
    })) {
      const found = resolve(place, name);
      if (found) places.add(found);
    }
  }
  return Object.fromEntries(
    [...places].sort().map((place) => [place, packages[place]]),
  );
}

function main() {
  const names = JOBS[process.argv[2]];
  if (!names) throw new Error(`Name one of: ${Object.keys(JOBS).join(', ')}.`);
  if (existsSync('node_modules'))
    throw new Error('node_modules is there already.');
  /** @param {string} file */
  const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
  const { dependencies, devDependencies } = read('package.json');
  const wanted = { ...dependencies, ...devDependencies };
  // `npm ci` refuses a lockfile whose versions these do not allow.
  const root = {
    name: 'part',
    private: true,
    dependencies: Object.fromEntries(names.map((name) => [name, wanted[name]])),
  };
  const lock = {
    name: root.name,
    lockfileVersion: 3,
    packages: {
      '': root,
      ...neededPackages(names, read('package-lock.json').packages),
    },
  };
  const folder = path.join('work', 'install');
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, 'package.json'), JSON.stringify(root));
  writeFileSync(path.join(folder, 'package-lock.json'), JSON.stringify(lock));
  const result = spawnSync(
    'npm',
    ['ci', '--no-audit', '--no-fund', '--loglevel=error'],
    { cwd: folder, stdio: 'inherit' },
  );
  if (result.status !== 0) process.exit(result.status ?? 1);
  renameSync(path.join(folder, 'node_modules'), 'node_modules');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
