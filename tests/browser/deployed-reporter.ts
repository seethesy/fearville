// Adds the deployed smoke's result to the workflow run's summary: one line
// per test, and the step a failed one stopped at.
import { appendFileSync } from 'node:fs';
import type {
  FullResult,
  Reporter,
  TestCase,
  TestResult,
} from '@playwright/test/reporter';

export default class DeployedReporter implements Reporter {
  private lines: string[] = [];

  onTestEnd(test: TestCase, result: TestResult) {
    const step = result.steps.find(
      ({ category, error }) => category === 'test.step' && error,
    );
    this.lines.push(
      `- ${result.status}: ${test.title}${step ? `, at “${step.title}”` : ''}${result.retry ? ' (second try)' : ''}, ${(result.duration / 1000).toFixed(1)} s`,
    );
  }

  onEnd(result: FullResult) {
    const summary = [
      `### Browser smoke on staging: ${result.status}`,
      ...this.lines,
      ...(result.status === 'timedout'
        ? ['- The run reached its time limit.']
        : []),
      '',
    ].join('\n');
    if (process.env.GITHUB_STEP_SUMMARY)
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  }
}
