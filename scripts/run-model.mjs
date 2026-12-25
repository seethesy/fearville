// Plays generated games against the rules engine (tests/engine-model.ts):
// `npm run test:model`. Prints one line per script, or for a broken promise
// the seed, the commands that lead to it and the command that replays it.
//   --runs     games per script (500)
//   --seed     repeats a run (a fresh seed)
//   --script   only this script (all of them, side by side)
//   --moves    the most moves in a game (40)
//   --seats    the most players at a table (20)
//   --path     replays the one failing game a message names, with the same
//              --script, --seed, --moves and --seats
import { spawn } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { SCRIPTS } from '../lib/game/types.ts';
import { runModel } from '../tests/engine-model.ts';

const { values } = parseArgs({
  options: {
    runs: { type: 'string', default: '500' },
    seed: { type: 'string', default: String(randomInt(2 ** 31)) },
    script: { type: 'string' },
    moves: { type: 'string', default: '40' },
    seats: { type: 'string', default: '20' },
    path: { type: 'string' },
  },
});
const { script, path, ...numbers } = values;
const usage = (/** @type {string} */ message) => {
  console.error(message);
  process.exit(2);
};
for (const [name, value] of Object.entries(numbers))
  if (!/^\d+$/.test(value)) usage(`--${name} takes a whole number.`);
if (path && !script) usage('--path needs the --script it belongs to.');

if (!script) {
  // Each script plays in a process of its own, with the same seed.
  const codes = await Promise.all(
    Object.keys(SCRIPTS).map(async (name) => {
      const child = spawn(
        process.execPath,
        [
          ...process.execArgv,
          fileURLToPath(import.meta.url),
          `--script=${name}`,
          ...Object.entries(numbers).map(([key, value]) => `--${key}=${value}`),
        ],
        { stdio: 'inherit' },
      );
      const [code] = await once(child, 'close');
      return code;
    }),
  );
  process.exit(codes.every((code) => code === 0) ? 0 : 1);
}

if (!isScript(script))
  usage(`--script is one of ${Object.keys(SCRIPTS).join(', ')}.`);
else {
  const started = performance.now();
  try {
    const commands = await runModel({
      script,
      runs: Number(numbers.runs),
      seed: Number(numbers.seed),
      moves: Number(numbers.moves),
      seats: Number(numbers.seats),
      path,
    });
    const seconds = Math.round((performance.now() - started) / 1000);
    console.log(
      `${SCRIPTS[script]}: ${path ? 'that game' : `${numbers.runs} games`}, ${commands} commands, every promise kept (seed ${numbers.seed}, ${seconds}s)`,
    );
  } catch (error) {
    // The header scripts/test-failures.mjs looks for in a job's log.
    console.error(`FAIL generated ${script} games (tests/engine-model.ts)`);
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}

/**
 * @param {string} name
 * @returns {name is import('../lib/game/types.ts').RoleScript}
 */
function isScript(name) {
  return Object.hasOwn(SCRIPTS, name);
}
