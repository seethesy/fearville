// node:test reporter for one integration suite: prints each failed case as
// `FAIL <suite>: <test> › <step>` with its error, and nothing for the rest.
// Used by scripts/run-integration.mjs.
import path from 'node:path';
import { causeOf, errorText } from './quiet-reporter.mjs';

/** Stack lines inside node:test, the same for every failure. */
const RUNNER_FRAMES =
  /\n +at .*\bnode:(?:internal\/test_runner|async_hooks).*/g;

export default async function* integrationReporter(source) {
  // The reporter runs in the suite's own process.
  const suite = path.parse(process.argv[1]).name;
  /** The names of the running test and its steps, outermost first. */
  const names = [];
  const reported = new Set();
  for await (const { type, data } of source) {
    if (type === 'test:start') {
      names.length = data.nesting;
      names[data.nesting] = data.name;
    } else if (type === 'test:fail') {
      const error = data.details?.error;
      const cause = causeOf(error);
      // A failed step also fails the test around it.
      if (error?.failureType === 'subtestsFailed' || reported.has(cause))
        continue;
      reported.add(cause);
      const title = [...names.slice(0, data.nesting), data.name].join(' › ');
      const text = errorText(error).replace(RUNNER_FRAMES, '');
      yield `FAIL ${suite}: ${title}\n${text}\n\n`;
    } else if (type === 'test:stderr' || type === 'test:stdout')
      yield data.message;
  }
}
