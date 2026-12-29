// Offline only: deals a thousand boards of each level of Lost Souls and Seal of
// Warding, twice, checks every one of them and writes the report on them. It
// takes a few minutes. Run:
// node --experimental-strip-types scripts/generate-room-boards-report.mjs
import { once } from 'node:events';
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import {
  dealAll,
  digestOf,
  problems,
  report,
  rowOf,
  SUBJECTS,
} from '../tests/room-boards-audit.ts';

const BOARDS = Number(process.argv[2] ?? 1000);
const AT_ONCE = 50;

/** One worker for each processor; each takes the next task when it is free. */
async function spread(tasks) {
  const done = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: availableParallelism() }, async () => {
      const worker = new Worker(new URL(import.meta.url));
      while (next < tasks.length) {
        const at = next++;
        worker.postMessage(tasks[at]);
        [done[at]] = await once(worker, 'message');
      }
      await worker.terminate();
    }),
  );
  return done;
}

if (!isMainThread) {
  parentPort.on('message', ({ game, level, seeds, again }) =>
    parentPort.postMessage(
      again
        ? seeds.map((seed) => ({
            board: SUBJECTS[game].deal(seed, level).board,
          }))
        : dealAll(game, level, seeds),
    ),
  );
} else {
  const tasks = [];
  for (const again of [false, true])
    for (const game of Object.keys(SUBJECTS))
      for (const level of [4, 3, 2, 1])
        for (let from = 0; from < BOARDS; from += AT_ONCE) {
          const seeds = Array.from(
            { length: Math.min(AT_ONCE, BOARDS - from) },
            (_, i) => `holdout ${from + i}`,
          );
          tasks.push({ game, level, again, seeds });
        }
  const done = await spread(tasks);
  const dealt = (game, level, again) =>
    done.flatMap((part, i) =>
      tasks[i].game === game &&
      tasks[i].level === level &&
      tasks[i].again === again
        ? part
        : [],
    );
  let same = true;
  const rows = [];
  for (const game of Object.keys(SUBJECTS))
    for (const level of [1, 2, 3, 4]) {
      const first = dealt(game, level, false);
      same &&= digestOf(first) === digestOf(dealt(game, level, true));
      rows.push(rowOf(game, level, first));
    }
  writeFileSync(
    new URL('../docs/room-boards.md', import.meta.url),
    report(rows, same),
  );
  console.log('Wrote docs/room-boards.md.');
  const wrong = Object.keys(SUBJECTS).flatMap((game) =>
    problems(rows.filter((row) => row.game === game)),
  );
  if (!same) wrong.push('A second run dealt other boards.');
  for (const each of wrong) console.error(each);
  if (wrong.length) process.exitCode = 1;
}
