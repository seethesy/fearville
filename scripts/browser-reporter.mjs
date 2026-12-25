// Playwright reporter that ends the output of a browser run with one block
// per test that failed or needed its retry, in the format of the unit and
// integration runners (`FAIL name (file)`, then the first line of the error):
//
//   FAIL a player votes with one tap (tests/browser/day-voting.spec.ts:41)
//   FLAKY the guest joins (tests/browser/lobby-guest.spec.ts:12)
//
// scripts/test-failures.mjs reads both back from a log.
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';

const LABEL = { unexpected: 'FAIL', flaky: 'FLAKY' };

export default class BrowserReporter {
  onBegin(_config, suite) {
    this.suite = suite;
  }

  onEnd() {
    for (const test of this.suite?.allTests() ?? []) {
      const label = LABEL[test.outcome()];
      if (!label) continue;
      // ['', project, file, ...describe blocks, title]
      const name = test.titlePath().slice(3).join(' › ');
      const file = path
        .relative(process.cwd(), test.location.file)
        .replaceAll('\\', '/');
      const failed = test.results.find((result) => result.error);
      const message = stripVTControlCharacters(
        failed?.error?.message ?? failed?.error?.value ?? 'No error message.',
      );
      console.log(
        `\n${label} ${name} (${file}:${test.location.line})\n${message.split('\n')[0]}`,
      );
    }
  }

  printsToStdio() {
    return true;
  }
}
