// A Stryker reporter for scripts/run-mutation.mjs. Stryker names what it did
// not get to only when it finishes, which a run stopped at its time limit
// never does. So this writes down beforehand which changes the run is about to
// try (plan.json), and how long each test file took (times.json).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  commonTokens,
  declareClassPlugin,
  PluginKind,
  tokens,
} from '@stryker-mutator/api/plugin';

class PlanReporter {
  static inject = tokens(commonTokens.options);

  /** @param {import('@stryker-mutator/api/core').StrykerOptions} options */
  constructor(options) {
    this.folder = String(options.planFolder);
  }

  /** @param {import('@stryker-mutator/api/report').DryRunCompletedEvent} event */
  onDryRunCompleted({ result }) {
    const file = join(this.folder, 'times.json');
    this.write('times.json', {
      // A test file this run leaves out keeps the time it had.
      ...(existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}),
      ...Object.fromEntries(result.tests.map((t) => [t.id, t.timeSpentMs])),
    });
  }

  /** @param {import('@stryker-mutator/api/report').MutationTestingPlanReadyEvent} event */
  onMutationTestingPlanReady({ mutantPlans }) {
    /** @type {Record<string, import('./mutation-report.mjs').Mutant[]>} */
    const plan = {};
    for (const { mutant } of mutantPlans) {
      const { id, mutatorName, replacement, location } = mutant;
      (plan[relative('', mutant.fileName)] ??= []).push({
        id,
        mutatorName,
        replacement,
        // Reports count lines and columns from 1.
        location: { start: next(location.start), end: next(location.end) },
        status: 'Pending',
      });
    }
    this.write('plan.json', plan);
  }

  /**
   * @param {string} name
   * @param {unknown} value
   */
  write(name, value) {
    writeFileSync(join(this.folder, name), JSON.stringify(value));
  }
}

/** @param {{ line: number; column: number }} position */
function next({ line, column }) {
  return { line: line + 1, column: column + 1 };
}

export const strykerPlugins = [
  declareClassPlugin(PluginKind.Reporter, 'plan', PlanReporter),
];
