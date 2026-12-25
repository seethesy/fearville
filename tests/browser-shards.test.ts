// How the browser suite is split over CI's shards, and how its timings are
// read back from a report and a job log.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assignShards,
  medianTimings,
  shardSummary,
  specSeconds,
  timingsInLog,
} from '../scripts/browser-shards.mjs';

const SECONDS = Object.fromEntries(
  [40, 31, 28, 22, 20, 19, 12, 11, 9, 8, 6, 5, 5, 4, 3, 2, 2, 1].map(
    (seconds, i) => [`${String.fromCharCode(97 + i)}.spec.ts`, seconds],
  ),
);
const FILES = Object.keys(SECONDS);
const files = (shards: { files: string[] }[]) => shards.map((s) => s.files);

void test('every spec runs in exactly one shard and the shards take about the same time', () => {
  const shards = assignShards(FILES, SECONDS, 4);
  assert.deepEqual(files(shards).flat().sort(), FILES);
  const mean = Object.values(SECONDS).reduce((a, b) => a + b) / 4;
  for (const shard of shards) {
    assert.ok(Math.abs(shard.seconds - mean) < mean * 0.05, `${shard.seconds}`);
    assert.equal(
      shard.seconds,
      shard.files.reduce((total, file) => total + SECONDS[file], 0),
    );
  }
});

void test('the split does not depend on the order the files are listed in', () => {
  assert.deepEqual(
    assignShards([...FILES].reverse(), SECONDS, 6),
    assignShards(FILES, SECONDS, 6),
  );
});

void test('a spec without a timing counts as the median and runs once; a timing without a spec is ignored', () => {
  const shards = assignShards(
    ['new.spec.ts', 'a.spec.ts', 'b.spec.ts'],
    { 'a.spec.ts': 30, 'b.spec.ts': 10, 'gone.spec.ts': 14 },
    2,
  );
  assert.deepEqual(files(shards), [
    ['a.spec.ts'],
    ['new.spec.ts', 'b.spec.ts'],
  ]);
  assert.equal(shards[1].seconds, 14 + 10);
  // No timings at all still puts every file in a shard.
  assert.deepEqual(
    files(assignShards(FILES, {}, 6))
      .flat()
      .sort(),
    FILES,
  );
});

const run = (...durations: number[]) => ({
  tests: [
    {
      projectName: 'chromium',
      results: durations.map((duration) => ({ duration })),
    },
  ],
});
/** The same test in the WebKit job, whose report is merged with the shards'. */
const onWebKit = (duration: number) => ({
  tests: [{ projectName: 'webkit', results: [{ duration }] }],
});

void test('a report adds up each spec’s tests, nested ones too, with the last run of a repeated test and without the WebKit job', () => {
  assert.deepEqual(
    specSeconds({
      suites: [
        {
          file: 'b.spec.ts',
          specs: [run(1_000)],
          suites: [{ file: 'b.spec.ts', specs: [run(9_000, 2_240), run()] }],
        },
        { file: 'a.spec.ts', specs: [run(500), onWebKit(7_000)] },
      ],
    }),
    { 'a.spec.ts': 0.5, 'b.spec.ts': 3.2 },
  );
});

void test('the summary shows planned and actual seconds and warns only about a slow shard', () => {
  const shards = [
    { files: ['a.spec.ts'], seconds: 10 },
    { files: ['b.spec.ts', 'c.spec.ts'], seconds: 11 },
  ];
  const even = shardSummary(shards, {
    'a.spec.ts': 12,
    'b.spec.ts': 5,
    'c.spec.ts': 4,
  });
  assert.match(even, /\| 1 \| 1 \| 10 \| 12 \|\n\| 2 \| 2 \| 11 \| 9 \|/);
  assert.doesNotMatch(even, /Refresh/);
  assert.match(
    shardSummary(shards, { 'a.spec.ts': 20, 'b.spec.ts': 5 }),
    /60% longer than the mean.*Refresh tests\/browser\/timings\.json/,
  );
});

void test('fresh timings are read from the last such line of a job log', () => {
  const log = [
    '2026-01-01T00:00:00.0000000Z browser timings: {"a.spec.ts":1}',
    '2026-01-01T00:00:01.0000000Z browser timings: {"a.spec.ts":2.5}',
    '2026-01-01T00:00:02.0000000Z done',
  ].join('\r\n');
  assert.deepEqual(timingsInLog(log), { 'a.spec.ts': 2.5 });
  assert.equal(timingsInLog('nothing here'), null);
});

void test('several runs give the median of each spec that the last one ran', () => {
  assert.deepEqual(
    medianTimings([
      { 'a.spec.ts': 9, 'gone.spec.ts': 4 },
      { 'a.spec.ts': 5, 'b.spec.ts': 2 },
      { 'a.spec.ts': 6, 'b.spec.ts': 3 },
    ]),
    { 'a.spec.ts': 6, 'b.spec.ts': 2.5 },
  );
});
