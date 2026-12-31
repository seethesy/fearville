// Offline only: plays games between CPU players and writes the report on
// what their public talk would change. Run:
// node --experimental-strip-types scripts/generate-influence-report.mjs
// With `record` it first plays the larger run the report quotes, on every
// core, and writes tests/fixtures/influence-runs.json (about six minutes on
// four cores).
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  isMainThread,
  parentPort,
  Worker,
  workerData,
} from 'node:worker_threads';
import {
  influenceReport,
  playJob,
  RECORD,
  recordJobs,
  recordOf,
} from '../tests/influence-report.ts';

/** Every job's row, in the order of the jobs, whichever core played it. */
async function record(jobs) {
  const rows = [];
  const cores = Math.min(availableParallelism(), jobs.length);
  await Promise.all(
    Array.from(
      { length: cores },
      (_, at) =>
        new Promise((done, fail) => {
          const worker = new Worker(new URL(import.meta.url), {
            workerData: { at, cores },
          });
          worker.on('message', ([i, row]) => (rows[i] = row));
          worker.on('error', fail);
          worker.on('exit', (code) =>
            code ? fail(Error(`A core stopped with ${code}.`)) : done(),
          );
        }),
    ),
  );
  return rows;
}

const jobs = recordJobs();
if (!isMainThread) {
  for (let i = workerData.at; i < jobs.length; i += workerData.cores)
    parentPort.postMessage([i, playJob(jobs[i])]);
} else {
  if (process.argv[2] === 'record') {
    const kept = recordOf(jobs, await record(jobs));
    writeFileSync(RECORD, JSON.stringify(kept, null, 2));
    // One game to a line, so that a new run can be compared with the last.
    execFileSync('node_modules/.bin/oxfmt', [fileURLToPath(RECORD)], {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
    });
    console.log('Wrote tests/fixtures/influence-runs.json.');
  }
  writeFileSync(
    new URL('../docs/storyteller-public-influence.md', import.meta.url),
    influenceReport().text,
  );
  console.log('Wrote docs/storyteller-public-influence.md.');
}
