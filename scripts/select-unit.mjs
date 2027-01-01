// Picks the unit test files a change can affect, for the changed-only mode of
// scripts/run-unit.mjs. A test file is picked when it changed, or when it
// imports a changed file, directly or through other modules, or reads one
// from disk (READS). When that cannot be told, every file is picked; CI runs
// them all on the pull request anyway.
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path/posix';

/**
 * What tests, and the helpers they import, read from disk instead of
 * importing: the reader, then the paths, a folder ending in `/`. A test that
 * starts reading a file belongs here; tests/select-unit.test.ts fails on a
 * path that is missing.
 * @type {Record<string, string[]>}
 */
export const READS = {
  'tests/ability-kinds.test.ts': [
    'app/globals.css',
    'app/styles/motion.css',
    'components/ability-mark.tsx',
    'lib/game/hof/night.ts',
    'lib/game/hms/choices.ts',
  ],
  'tests/accessibility.test.ts': ['tests/browser/'],
  'tests/account-deletion-store.test.ts': ['drizzle/'],
  'tests/admin-browse.test.ts': ['drizzle/'],
  'tests/appearance-report.test.ts': [
    '.github/workflows/appearance.yml',
    'package.json',
  ],
  'tests/avatars.test.ts': ['public/avatars/backdrops/'],
  'tests/brand-images.test.ts': ['app/', 'components/', 'lib/', 'public/'],
  'tests/browser-waits.test.ts': ['tests/browser/'],
  'tests/bubble-picker.test.ts': [
    'app/table/page/fields.tsx',
    'app/table/page/lobby-seat-grid.tsx',
    'components/bubble-picker.tsx',
  ],
  'tests/celestials-text.test.ts': ['lib/game/hms/', 'lib/game/hms-view/'],
  'tests/changed-files.test.ts': [
    'lib/puzzles/spell/words/words-data.ts',
    'lib/rite/bank-data.ts',
    'public/rite/manifest.json',
    'scripts/generate-rite-bank.mjs',
  ],
  'tests/ai-keeper.test.ts': ['lib/ai-games/'],
  'tests/compare-balance.test.ts': ['scripts/compare-balance.mjs'],
  'tests/cpu-sight.test.ts': ['lib/'],
  'tests/death-animations-removed.test.ts': [
    'app/globals.css',
    'components/death-effect-picker.tsx',
    'components/death-effect.tsx',
    'drizzle/',
  ],
  'tests/expiry.test.ts': ['db/schema.ts', 'drizzle/'],
  'tests/feedback.test.ts': ['drizzle/'],
  'tests/focus-trap.test.ts': ['components/ui/dialog.tsx'],
  'tests/hms.test.ts': ['components/role-icon.tsx'],
  'tests/hof-decisions.test.ts': [
    'docs/horrors-decisions.md',
    'lib/game/',
    'lib/rite/engine/actions.ts',
  ],
  'tests/house-text.test.ts': [
    'components/online/',
    'lib/game/online/',
    'lib/game/table-object/',
  ],
  'tests/http-imports.test.ts': ['db/', 'lib/'],
  'tests/install-packages.test.ts': [
    'package-lock.json',
    'playwright.config.ts',
    'scripts/local-api-test-server.mjs',
    'scripts/run-browser.mjs',
    'tests/browser/',
  ],
  'tests/lobby-closure.test.ts': ['drizzle/'],
  'tests/ios-icon.test.ts': ['mobile/ios/App/App/Assets.xcassets/'],
  'tests/no-native-select.test.ts': ['app/', 'components/'],
  'tests/online-reports.test.ts': ['drizzle/'],
  'tests/part-store.test.ts': ['drizzle/'],
  'tests/privacy-manifest.test.ts': [
    'docs/privacy-data-inventory.md',
    'mobile/ios/App/App/PrivacyInfo.xcprivacy',
  ],
  'tests/puzzle-motion.test.ts': [
    'app/styles/motion.css',
    'components/rite/escape-scene.ts',
    'components/rite/night-rite/divination.tsx',
    'hooks/use-glide.ts',
  ],
  // Loads the table object, whose imports leave out the extension.
  'tests/ranks.test.ts': ['public/ranks/'],
  'tests/real-table.ts': ['db/', 'lib/'],
  'tests/rite-art.test.ts': [
    'app/styles/puzzles.css',
    'app/styles/rite/painted.css',
    'public/rite/',
  ],
  'tests/public-signals.test.ts': ['docs/storyteller-public-claims.md'],
  'tests/role-art.test.ts': ['app/', 'components/'],
  'tests/select-unit.test.ts': ['tests/'],
  'tests/signals-influence.test.ts': ['wrangler.jsonc'],
  'tests/signals-shadow.test.ts': [
    'docs/storyteller-public-influence.md',
    'tests/fixtures/influence-runs.json',
  ],
  'tests/sound-events.test.ts': [
    'docs/audio/sfx-events.md',
    'public/audio/sfx/',
  ],
  'tests/sqlite-d1.ts': ['drizzle/'],
  'tests/square-text.test.ts': [
    'app/',
    'components/',
    'drizzle/',
    'hooks/',
    'lib/',
  ],
  'tests/spell-boards-audit.ts': [
    'lib/puzzles/spell/verse/read-pairings.txt',
    'lib/puzzles/spell/words/words-data.ts',
  ],
  'tests/spell-verse.test.ts': ['lib/puzzles/spell/verse/read-pairings.txt'],
  'tests/spell-words.test.ts': ['app/', 'components/', 'hooks/', 'lib/'],
  'tests/staging-fixtures.test.ts': ['drizzle/'],
  'tests/staging-seed.test.ts': ['drizzle/'],
  'tests/storyteller-lookahead.test.ts': [
    'app/',
    'components/',
    'hooks/',
    'lib/',
    'worker.ts',
  ],
  'tests/storyteller-score.test.ts': ['docs/storyteller-clue-lab.md'],
  'tests/storyteller-setups.test.ts': [
    'docs/storyteller-lookahead.md',
    'docs/storyteller-opportunities.md',
    'docs/storyteller-standard-coverage.md',
  ],
  'tests/table-transport.test.ts': [
    'components/session-recap/finish.tsx',
    'hooks/use-table-socket.ts',
  ],
  'tests/tap-motion.test.ts': ['app/styles/motion.css'],
  'tests/trust-db.ts': ['drizzle/'],
  'tests/tutorials-qa.test.ts': [
    'app/globals.css',
    'components/role-reveal-card.tsx',
    'components/role-tips.tsx',
    'components/tutorials/',
  ],
  'tests/tutorials.test.ts': [
    'app/table/',
    'components/rite/',
    'components/tutorials/',
  ],
  'tests/ui-accessibility.test.ts': ['REPO_MAP.md', 'app/', 'components/'],
  'tests/view-fields.test.ts': ['tests/view-fields.txt'],
};

// How every test runs: a change here can affect any of them, and no import
// shows it.
const RUNNER =
  /^scripts\/(run-unit|quiet-reporter|select-unit|changed-files)\.mjs$/;
// Files a test can only reach through an import or READS, so one that neither
// names affects no unit test. Any other kind (package.json, a config file)
// picks every test.
const TRACEABLE =
  /^(app|components|db|drizzle|hooks|lib|scripts|tests)\/|^worker\.ts$|^(docs|public|mobile|\.github|\.agents|\.claude)\/|\.md$/;

const IMPORT =
  /(?:^|[\s;}])(?:import|export)\s+(?!type\s)(?:[\w*{][^'"`;]*?\sfrom\s*)?(['"])(\.{1,2}\/[^'"]+)\1/g;
const DYNAMIC_IMPORT = /\bimport\(\s*(['"`])(\.{1,2}\/[^'"`?]+)/g;

/**
 * The repository files `source`, the text of `file`, loads. Type-only
 * imports are gone by the time a test runs, so they do not count.
 * @param {string} file
 * @param {string} source
 */
export function importsOf(file, source) {
  return [IMPORT, DYNAMIC_IMPORT].flatMap((pattern) =>
    [...source.matchAll(pattern)].map((match) => join(file, '..', match[2])),
  );
}

// An import without an extension can name a folder, which has no source.
/** @param {string} path */
function readSource(path) {
  return statSync(path, { throwIfNoEntry: false })?.isFile()
    ? readFileSync(path, 'utf8')
    : null;
}

/**
 * The files of `tests` that a change to `changed` can affect, or every one
 * with the reason.
 * @param {{
 *   changed: string[];
 *   tests: string[];
 *   read?: (path: string) => string | null;
 *   reads?: Record<string, string[]>;
 * }} input
 * @returns {{ files: string[]; reason?: string }}
 */
export function selectUnitTests({
  changed,
  tests,
  read = readSource,
  reads = READS,
}) {
  /** @type {Map<string, Set<string>>} */
  const importers = new Map();
  // A Set also visits what is added while it is walked, here and below.
  const seen = new Set(tests);
  for (const file of seen) {
    for (const target of importsOf(file, read(file) ?? '')) {
      const known = importers.get(target) ?? new Set();
      importers.set(target, known.add(file));
      seen.add(target);
    }
  }

  const readers = Object.keys(reads).filter((reader) =>
    changed.some((file) =>
      reads[reader].some((path) =>
        path.endsWith('/') ? file.startsWith(path) : file === path,
      ),
    ),
  );
  const affected = new Set([...changed, ...readers]);
  for (const file of affected) {
    for (const importer of importers.get(file) ?? []) affected.add(importer);
  }

  const unknown = changed.find(
    (file) =>
      RUNNER.test(file) || (!TRACEABLE.test(file) && !importers.has(file)),
  );
  if (unknown) return { files: tests, reason: `${unknown} changed` };
  return { files: tests.filter((file) => affected.has(file)) };
}
