// Decides which CI jobs a pull request needs from its changed paths
// (added, modified, renamed or deleted, one per line in changed.txt).
// `code`: anything besides docs runs `check` and `integration`.
// `ui`: anything that renders pages or serves their APIs, or the browser or
// component tests themselves, runs the browser suite and the component tests.
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const DOCS = /^(docs\/|Claude outputs\/)|\.md$/;
const UI =
  /^(app|components|hooks|lib|db|drizzle|public|tests\/browser|tests\/components)\/|^(worker\.ts|vite\.config\.ts|playwright\.config\.ts|package\.json|package-lock\.json)$/;

/** @param {string[]} paths */
export function classifyChanges(paths) {
  const changed = paths.filter((path) => path !== '');
  return {
    code: changed.some((path) => !DOCS.test(path)),
    ui: changed.some((path) => UI.test(path)),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [file = 'changed.txt'] = process.argv.slice(2);
  const { code, ui } = classifyChanges(readFileSync(file, 'utf8').split('\n'));
  const lines = `code=${code}\nui=${ui}\n`;
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, lines);
  process.stdout.write(lines);
}
