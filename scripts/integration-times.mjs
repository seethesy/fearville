// How long each integration suite takes, for the order in which
// scripts/run-integration.mjs starts them. The seconds are kept in
// scripts/integration-times.json, measured in CI.
//
// Every passing CI run prints its measured seconds as one line of JSON. To
// record them, pipe a log that holds the line into this script:
//
//   gh api repos/<owner>/<repo>/actions/jobs/<job id>/logs | node scripts/integration-times.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { text } from 'node:stream/consumers';
import { pathToFileURL } from 'node:url';

const FILE = new URL('./integration-times.json', import.meta.url);
const MARK = 'integration times: ';
// A lane this much above the mean leaves the others idle at the end.
const UNEVEN = 1.3;

/** The recorded seconds by suite. @returns {Record<string, number>} */
export function recordedTimes() {
  return JSON.parse(readFileSync(FILE, 'utf8'));
}

/**
 * The suites, longest first, so that the long ones don't all land at the end
 * of one lane. A suite with no recorded time counts as the median one.
 * @param {string[]} suites
 * @param {Record<string, number>} times
 */
export function longestFirst(suites, times) {
  const known = Object.values(times).sort((a, b) => a - b);
  const median = known[Math.floor(known.length / 2)] ?? 0;
  const seconds = (/** @type {string} */ suite) => times[suite] ?? median;
  return [...suites].sort(
    (a, b) => seconds(b) - seconds(a) || a.localeCompare(b),
  );
}

/**
 * Each lane's total, and a warning for a lane far above the mean.
 * @param {number[]} lanes seconds spent in suites, by lane
 * @returns {string[]} lines to print
 */
export function laneSummary(lanes) {
  const mean = lanes.reduce((sum, seconds) => sum + seconds, 0) / lanes.length;
  return [
    `lanes: ${lanes.map((seconds, i) => `lane${i + 1} ${seconds.toFixed(1)}s`).join(', ')}`,
    ...lanes.flatMap((seconds, i) =>
      seconds > mean * UNEVEN
        ? [
            `WARNING: lane${i + 1} took ${Math.round((seconds / mean - 1) * 100)}% longer than the mean lane. Record the suites' current times (scripts/integration-times.mjs), or split its longest suite.`,
          ]
        : [],
    ),
  ];
}

/**
 * The line a CI run prints.
 * @param {Record<string, number>} seconds measured, by suite
 */
export function timesLine(seconds) {
  return MARK + JSON.stringify(seconds);
}

/**
 * The measured seconds in a log, longest first, or null without the line.
 * @param {string} log
 * @returns {Record<string, number> | null}
 */
export function timesIn(log) {
  const line = log.split('\n').findLast((l) => l.includes(MARK + '{'));
  if (!line) return null;
  /** @type {Record<string, number>} */
  const times = JSON.parse(line.slice(line.indexOf(MARK) + MARK.length));
  return Object.fromEntries(
    longestFirst(Object.keys(times), times).map((suite) => [
      suite,
      times[suite],
    ]),
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const times = timesIn(await text(process.stdin));
  if (!times) throw new Error(`No line with "${MARK}" on standard input.`);
  writeFileSync(FILE, JSON.stringify(times, null, 2) + '\n');
  console.log(`Recorded ${Object.keys(times).length} suites.`);
}
