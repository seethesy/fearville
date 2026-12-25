// Which spec files each shard of the browser suite runs, by measured time.
// `npm run test:browser -- --shard=2/6` (scripts/run-browser.mjs) runs the
// second list. The seconds each spec takes are in tests/browser/timings.json;
// one that is missing there counts as the median and still runs.
//
//   node scripts/browser-shards.mjs --summary report.json 6
//       what CI's `browser` job runs on the merged JSON report: adds planned
//       and actual seconds per shard to the job summary, and prints the fresh
//       seconds per spec as one line of the log
//   node scripts/browser-shards.mjs --refresh run1.log run2.log run3.log
//       writes the median of those lines, from the downloaded logs of the job,
//       to tests/browser/timings.json; CI's machines differ in speed by up to
//       a third, so several runs give a better split than one
import {
  appendFileSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { pathToFileURL } from 'node:url';

const FOLDER = 'tests/browser';
const TIMINGS = `${FOLDER}/timings.json`;
const MARK = 'browser timings: ';
// Above this many times the mean, the slowest shard is worth a new split.
const UNEVEN = 1.3;

/** @param {number[]} numbers */
const sum = (numbers) => numbers.reduce((total, n) => total + n, 0);

/** @param {number[]} numbers */
function median(numbers) {
  const sorted = [...numbers].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  if (!sorted.length) return 1;
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * Split `files` over `count` shards: the longest first, each to the shard
 * with the least time so far. The order of `files` does not matter, so every
 * shard works out the same split on its own.
 * @param {string[]} files
 * @param {Record<string, number>} seconds
 * @param {number} count
 */
export function assignShards(files, seconds, count) {
  const usual = median(Object.values(seconds));
  const timed = files
    .map((file) => ({ file, seconds: seconds[file] ?? usual }))
    .sort((a, b) => b.seconds - a.seconds || (a.file < b.file ? -1 : 1));
  const shards = Array.from({ length: count }, () => ({
    /** @type {string[]} */
    files: [],
    seconds: 0,
  }));
  for (const spec of timed) {
    const shard = shards.reduce((least, next) =>
      next.seconds < least.seconds ? next : least,
    );
    shard.files.push(spec.file);
    shard.seconds += spec.seconds;
  }
  return shards;
}

/** The split of the suite as it is on disk. @param {number} count */
export function browserShards(count) {
  return assignShards(
    readdirSync(FOLDER).filter((file) => file.endsWith('.spec.ts')),
    JSON.parse(readFileSync(TIMINGS, 'utf8')),
    count,
  );
}

/**
 * @typedef {{
 *   file: string;
 *   specs: {
 *     tests: { projectName: string; results: { duration: number }[] }[];
 *   }[];
 *   suites?: Suite[];
 * }} Suite
 */

/**
 * Seconds per spec file in a Playwright JSON report, in the shards' Chromium:
 * the merged report also holds the WebKit run, a job of its own. A test that
 * ran twice counts with its last run.
 * @param {{ suites: Suite[] }} report
 */
export function specSeconds(report) {
  /** @param {Suite} suite @returns {number} */
  const milliseconds = (suite) =>
    sum(
      suite.specs
        .flatMap((spec) => spec.tests)
        .filter((test) => test.projectName === 'chromium')
        .map((test) => test.results.at(-1)?.duration ?? 0),
    ) + sum((suite.suites ?? []).map(milliseconds));
  /** @type {Record<string, number>} */
  const seconds = {};
  for (const suite of report.suites)
    seconds[suite.file] =
      (seconds[suite.file] ?? 0) + milliseconds(suite) / 1000;
  return Object.fromEntries(
    Object.keys(seconds)
      .sort()
      .map((file) => [file, Math.round(seconds[file] * 10) / 10]),
  );
}

/**
 * The job summary: planned and actual seconds of each shard, with a warning
 * when the slowest one is far above the mean.
 * @param {{ files: string[]; seconds: number }[]} shards
 * @param {Record<string, number>} actual
 */
export function shardSummary(shards, actual) {
  const took = shards.map(({ files }) =>
    sum(files.map((file) => actual[file] ?? 0)),
  );
  const mean = sum(took) / took.length;
  const slowest = Math.max(...took);
  const rows = shards.map(
    (shard, i) =>
      `| ${i + 1} | ${shard.files.length} | ${Math.round(shard.seconds)} | ${Math.round(took[i])} |`,
  );
  return [
    '### Test seconds per shard',
    '',
    '| Shard | Spec files | Planned | Actual |',
    '| --- | --- | --- | --- |',
    ...rows,
    '',
    slowest > UNEVEN * mean
      ? `**The slowest shard took ${Math.round((slowest / mean - 1) * 100)}% longer than the mean.** Refresh ${TIMINGS} (docs/testing.md, Shards by time).`
      : `The slowest shard took ${Math.round((slowest / mean - 1) * 100)}% longer than the mean.`,
    '',
  ].join('\n');
}

/**
 * The seconds per spec in a job log, or null without the line.
 * @param {string} log
 * @returns {Record<string, number> | null}
 */
export function timingsInLog(log) {
  const line = log.split('\n').findLast((text) => text.includes(MARK));
  return line ? JSON.parse(line.slice(line.indexOf(MARK) + MARK.length)) : null;
}

/**
 * The median of several runs, for the specs of the last one.
 * @param {Record<string, number>[]} runs
 */
export function medianTimings(runs) {
  return Object.fromEntries(
    Object.keys(runs.at(-1) ?? {}).map((file) => [
      file,
      Math.round(
        median(runs.map((run) => run[file]).filter((n) => n !== undefined)) *
          10,
      ) / 10,
    ]),
  );
}

function main() {
  const [mode, ...rest] = process.argv.slice(2);
  if (!rest.length || !['--summary', '--refresh'].includes(mode))
    throw new Error(
      'Use --summary <report.json> <shards> or --refresh <log> [<log> ...].',
    );
  if (mode === '--refresh') {
    const runs = rest.map((file) => {
      const seconds = timingsInLog(readFileSync(file, 'utf8'));
      if (!seconds) throw new Error(`${file} has no "${MARK.trim()}" line.`);
      return seconds;
    });
    const seconds = medianTimings(runs);
    writeFileSync(TIMINGS, `${JSON.stringify(seconds, null, 2)}\n`);
    console.log(`${TIMINGS}: ${Object.keys(seconds).length} specs`);
    return;
  }
  const [file, count] = rest;
  const actual = specSeconds(JSON.parse(readFileSync(file, 'utf8')));
  const summary = shardSummary(browserShards(Number(count)), actual);
  console.log(`${summary}\n${MARK}${JSON.stringify(actual)}`);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n${summary}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
