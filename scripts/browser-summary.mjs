// Writes the browser suite's job summary from the output of
// `playwright merge-reports`: the counts, the tests that failed and the ones
// that only passed on their retry.
//
//   node scripts/browser-summary.mjs browser-summary.txt
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { listItem, readFailures } from './test-failures.mjs';

/** @param {string} output */
export function browserSummary(output) {
  const counts = stripVTControlCharacters(output)
    .split(/\r?\n/)
    .map(
      (line) =>
        /^\s+(\d+ (?:failed|flaky|interrupted|skipped|did not run|passed))\b/.exec(
          line,
        )?.[1],
    )
    .filter(Boolean);
  const tests = readFailures(output);
  const section = (title, some) =>
    some.length ? ['', `### ${title}`, '', ...some.map(listItem)] : [];
  return [
    '## Browser suite',
    '',
    counts.length ? counts.join(', ') : 'No test results.',
    ...section(
      'Failed',
      tests.filter((test) => !test.flaky),
    ),
    ...section(
      'Flaky in this run',
      tests.filter((test) => test.flaky),
    ),
    '',
  ].join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href)
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY ?? '/dev/stdout',
    browserSummary(readFileSync(process.argv[2], 'utf8')),
  );
