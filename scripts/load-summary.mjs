// Writes a table load test's numbers to the workflow run's summary, beside
// those of the previous scheduled run when its result is still stored.
//
//   node scripts/load-summary.mjs work/table-load.json work/previous-load/table-load.json
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const ms = (value) =>
  typeof value === 'number' ? `${value.toFixed(1)} ms` : 'n/a';
const load = (r) =>
  `${r.tables} × ${r.players} players, ${r.cycles} cycle${r.cycles === 1 ? '' : 's'}`;

const ROWS = [
  ['Started', (r) => r.startedAt ?? 'n/a'],
  ['Build', (r) => r.build ?? 'n/a'],
  ['Tables', load],
  ['Action round trip p50', (r) => ms(r.rtt?.p50)],
  ['Action round trip p95 (under 150 ms)', (r) => ms(r.rtt?.p95)],
  ['Action round trip p99', (r) => ms(r.rtt?.p99)],
  ['Fan-out p50', (r) => ms(r.push?.p50)],
  ['Fan-out p95', (r) => ms(r.push?.p95)],
  ['Fan-out p99', (r) => ms(r.push?.p99)],
  ['Errors', (r) => String(r.errors?.length ?? 'n/a')],
  ['Reconnects', (r) => String(r.reconnects ?? 'n/a')],
  ['Result', (r) => (r.passed ? 'Passed' : 'Failed')],
];

/** What went wrong, by kind: the report holds one entry per occurrence. */
function errorLines(errors = []) {
  const counts = new Map();
  for (const error of errors) {
    const text = [
      error.kind,
      error.stage,
      error.action,
      error.reason,
      error.message,
    ]
      .filter(Boolean)
      .join(', ');
    counts.set(text, (counts.get(text) ?? 0) + 1);
  }
  const lines = [...counts].map(([text, count]) => `- ${count} × ${text}`);
  // A player-account session lasts 30 days.
  if (errors.some(({ message }) => /create failed with HTTP 401/.test(message)))
    lines.push(
      '- The load account is signed out. Sign it in on staging again and replace `FEAR_LOAD_ACCOUNT_TOKEN` (docs/table-load.md).',
    );
  return lines;
}

/**
 * The summary as Markdown.
 * @param {object | null} report null when the runner wrote none
 * @param {object | null} [previous] the previous scheduled run's
 */
export function loadSummary(report, previous = null) {
  if (!report)
    return '### Staging table load\n\nThe load test ended before it wrote a result.\n';
  const cells = (label, read) =>
    `| ${label} | ${read(report)} |${previous ? ` ${read(previous)} |` : ''}`;
  return [
    `### Staging table load: ${report.passed ? 'passed' : 'failed'}`,
    '',
    `| | This run |${previous ? ' Previous scheduled run |' : ''}`,
    `| --- | --- |${previous ? ' --- |' : ''}`,
    ...ROWS.map(([label, read]) => cells(label, read)),
    '',
    ...(previous
      ? []
      : ['No result of an earlier scheduled run is stored to compare with.']),
    ...errorLines(report.errors),
    '',
  ].join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const read = (file) =>
    file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  const [report, previous] = process.argv.slice(2);
  const summary = loadSummary(read(report), read(previous));
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  else console.log(summary);
}
