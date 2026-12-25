// Decides which CI jobs a commit needs from its changed paths (added,
// modified, renamed or deleted, one per line in changed.txt).
// `code`: anything besides docs runs `check` and `integration`; on main they
// always run.
// `ui`: anything that renders pages or serves their APIs, or the browser or
// component tests themselves, runs the browser suite and the component tests.
//
// `specs`: the browser specs a pull request adds or changes, which run three
// more times; at most ten, the ones with the most changed lines. They come
// from `git diff --numstat` (added, removed, path).
//
//   node scripts/ci-changes.mjs changed.txt specs.txt   a pull request
//   node scripts/ci-changes.mjs changed.txt --main      a commit on main
//
// On main the paths are everything since the last main commit whose CI
// passed, not only the newest merge: a commit whose browser suite failed or
// was cancelled stays in the list until a run that includes it is green.
// Without the file (no such commit) everything runs.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const DOCS = /^(docs\/|Claude outputs\/)|\.md$/;
const UI =
  /^(app|components|hooks|lib|db|drizzle|public|tests\/browser|tests\/components)\/|^(worker\.ts|vite\.config\.ts|playwright\.config\.ts|package\.json|package-lock\.json)$/;

const SPEC = /^tests\/browser\/[\w./-]+\.spec\.ts$/;
const MOST_SPECS = 10;

/** @param {string} numstat */
export function specsToRepeat(numstat) {
  const changed = numstat
    .split('\n')
    .map((line) => {
      const [added, removed, path = ''] = line.split('\t');
      return { path, lines: Number(added) + Number(removed) };
    })
    .filter(({ path }) => SPEC.test(path))
    .sort((a, b) => b.lines - a.lines || a.path.localeCompare(b.path))
    .map(({ path }) => path);
  return {
    specs: changed.slice(0, MOST_SPECS),
    left: changed.slice(MOST_SPECS),
  };
}

/**
 * @param {string[] | null} paths null when what changed is not known
 * @param {{ main?: boolean }} [options]
 */
export function classifyChanges(paths, { main = false } = {}) {
  if (!paths) return { code: true, ui: true };
  const changed = paths.filter((path) => path !== '');
  return {
    code: main || changed.some((path) => !DOCS.test(path)),
    ui: changed.some((path) => UI.test(path)),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2);
  const [file = 'changed.txt', numstat] = args.filter(
    (arg) => !arg.startsWith('--'),
  );
  const { code, ui } = classifyChanges(
    existsSync(file) ? readFileSync(file, 'utf8').split('\n') : null,
    { main: args.includes('--main') },
  );
  const { specs, left } = specsToRepeat(
    numstat ? readFileSync(numstat, 'utf8') : '',
  );
  const lines = `code=${code}\nui=${ui}\nspecs=${specs.join(' ')}\n`;
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, lines);
  process.stdout.write(lines);
  if (left.length && process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `${specs.length + left.length} browser specs changed. The ${specs.length} with the most changed lines run three more times; these do not: ${left.map((path) => `\`${path}\``).join(', ')}.\n`,
    );
}
