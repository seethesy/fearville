// Writes a package.json and a package-lock.json that hold only the formatter,
// for CI's `prepare` job to install in about a second instead of every
// package: `node scripts/formatter-lock.mjs <folder>`, then `npm ci` there.
// The entries are the repository's own, so the version and the checksums are
// the ones `npm run check` formats with.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * The manifest and lockfile for oxfmt and what it depends on.
 * @param {{ devDependencies: Record<string, string> }} manifest package.json
 * @param {{ packages: Record<string, { version?: string; dependencies?: Record<string, string>; optionalDependencies?: Record<string, string> }> }} lock package-lock.json
 */
export function formatterLock(manifest, lock) {
  const version = manifest.devDependencies.oxfmt;
  /** @type {typeof lock.packages} */
  const packages = {};
  // A Set also visits what is added while it is walked.
  const names = new Set(['oxfmt']);
  for (const name of names) {
    const entry = lock.packages[`node_modules/${name}`];
    if (!entry) throw new Error(`package-lock.json has no ${name}.`);
    packages[`node_modules/${name}`] = entry;
    for (const needed of Object.keys({
      ...entry.dependencies,
      ...entry.optionalDependencies,
    }))
      names.add(needed);
  }
  if (packages['node_modules/oxfmt'].version !== version)
    throw new Error('package.json and package-lock.json differ on oxfmt.');
  const root = {
    name: 'formatter',
    private: true,
    dependencies: { oxfmt: version },
  };
  return {
    manifest: root,
    lock: {
      name: root.name,
      lockfileVersion: 3,
      packages: { '': root, ...packages },
    },
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const folder = process.argv[2];
  if (!folder) throw new Error('Name the folder to write to.');
  /** @param {string} file */
  const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
  const { manifest, lock } = formatterLock(
    read('package.json'),
    read('package-lock.json'),
  );
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, 'package.json'), JSON.stringify(manifest));
  writeFileSync(path.join(folder, 'package-lock.json'), JSON.stringify(lock));
}
