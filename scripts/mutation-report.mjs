// Sums up the mutation runs of scripts/run-mutation.mjs: the score of each
// folder, what the time limit left untried, and the missed changes that look
// easiest to catch. Run directly, it reads every report under work/mutation/
// and adds the summary to CI's job summary.
import { appendFileSync, globSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/**
 * @typedef {{ line: number; column: number }} Position
 * @typedef {{
 *   id: string;
 *   mutatorName: string;
 *   replacement?: string;
 *   location: { start: Position; end: Position };
 *   status: string;
 *   coveredBy?: string[];
 * }} Mutant One small change to the code, in the format of Stryker's reports.
 * @typedef {{
 *   name: string;
 *   leftOut: string[];
 *   files: Record<string, { source: string; mutants: Mutant[] }>;
 * }} Report One run; `leftOut` names the test files too slow to take part.
 */

const EASIEST = 30;
const PER_FILE = 3;
// From changes a test can hardly fail to notice, once it looks at the result,
// to those that often make no difference at all.
const KINDS = [
  'BlockStatement',
  'BooleanLiteral',
  'ConditionalExpression',
  'ArithmeticOperator',
  'LogicalOperator',
  'MethodExpression',
  'EqualityOperator',
];

/** @param {Pick<Report, 'files'>} report */
export function score({ files }) {
  /** @type {Record<string, number>} */
  const count = {};
  for (const { mutants } of Object.values(files))
    for (const { status } of mutants) count[status] = (count[status] ?? 0) + 1;
  const of = (/** @type {string} */ status) => count[status] ?? 0;
  // A change that hangs the tests is noticed too.
  const caught = of('Killed') + of('Timeout');
  const tried = caught + of('Survived');
  return {
    percentage: tried ? (100 * caught) / tried : null,
    caught,
    missed: of('Survived'),
    notRun: of('NoCoverage'),
    untried: of('Pending'),
  };
}

/**
 * The missed changes that look easiest to catch: the plainest kinds of change
 * first, then those in code the most test files run already. One per line of
 * code and three per file, so that one place does not fill the list.
 * @param {Report[]} reports
 */
export function easiest(reports, limit = EASIEST) {
  const kind = (/** @type {Mutant} */ { mutatorName }) => {
    const at = KINDS.indexOf(mutatorName);
    return at < 0 ? KINDS.length : at;
  };
  const missed = reports
    .flatMap(({ files }) =>
      Object.entries(files).flatMap(([file, { source, mutants }]) =>
        mutants
          .filter(({ status }) => status === 'Survived')
          .map((mutant) => ({ file, source, mutant })),
      ),
    )
    .sort(
      (a, b) =>
        kind(a.mutant) - kind(b.mutant) ||
        (b.mutant.coveredBy?.length ?? 0) - (a.mutant.coveredBy?.length ?? 0),
    );
  const lines = new Set();
  /** @type {Record<string, number>} */
  const perFile = {};
  return missed
    .filter(({ file, mutant }) => {
      const line = `${file}:${mutant.location.start.line}`;
      if (lines.has(line) || perFile[file] === PER_FILE) return false;
      lines.add(line);
      perFile[file] = (perFile[file] ?? 0) + 1;
      return true;
    })
    .slice(0, limit)
    .map(({ file, source, mutant }) => ({
      file,
      line: mutant.location.start.line,
      from: excerpt(source, mutant.location),
      to: mutant.replacement ?? mutant.mutatorName,
    }));
}

/**
 * @param {string} source
 * @param {Mutant['location']} location
 */
function excerpt(source, { start, end }) {
  const lines = source.split('\n').slice(start.line - 1, end.line);
  lines[lines.length - 1] = lines[lines.length - 1].slice(0, end.column - 1);
  lines[0] = lines[0].slice(start.column - 1);
  return lines.join('\n');
}

/** @param {Report[]} reports */
export function summary(reports) {
  const rows = reports.map((report) => {
    const s = score(report);
    const percentage =
      s.percentage === null ? '–' : `${s.percentage.toFixed(1)}%`;
    return `| ${report.name} | ${percentage} | ${s.caught} | ${s.missed} | ${s.notRun} | ${s.untried} |`;
  });
  const untried = reports.flatMap(({ files }) =>
    Object.entries(files).flatMap(([file, { mutants }]) => {
      const count = mutants.filter((m) => m.status === 'Pending').length;
      return count ? [`\`${file}\` (${count})`] : [];
    }),
  );
  const leftOut = [...new Set(reports.flatMap((report) => report.leftOut))]
    .map((file) => `\`${file}\``)
    .sort((a, b) => a.localeCompare(b));
  const list = easiest(reports).map(
    ({ file, line, from, to }) =>
      `| \`${file}:${line}\` | ${code(from)} | ${code(to)} |`,
  );
  return [
    '### Mutation tests',
    '',
    'How many small changes to the rules code the unit tests notice.',
    '',
    '| Folder | Score | Caught | Missed | No test runs it | Not tried yet |',
    '| --- | --- | --- | --- | --- | --- |',
    ...rows,
    '',
    untried.length
      ? `The time limit came before these; the next run starts with them: ${untried.join(', ')}.`
      : 'Every change was tried.',
    ...(leftOut.length
      ? [
          '',
          `Left out, because they take too long: ${leftOut.join(', ')}. A change that only they would notice counts as missed.`,
        ]
      : []),
    ...(list.length
      ? [
          '',
          `#### ${list.length} missed changes that look easiest to catch`,
          '',
          '| Where | Code | Changed to |',
          '| --- | --- | --- |',
          ...list,
        ]
      : []),
    '',
  ].join('\n');
}

/**
 * Code in a table cell: on one line, and short.
 * @param {string} text
 */
function code(text) {
  const line = text.replace(/\s+/g, ' ').trim();
  const short = line.length > 80 ? `${line.slice(0, 79)}…` : line;
  return `<code>${short
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/\|/g, '&#124;')
    .replace(/([*_`[\]\\~])/g, '\\$1')}</code>`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const reports = globSync('work/mutation/*/report.json')
    .sort()
    .map(
      (file) => /** @type {Report} */ (JSON.parse(readFileSync(file, 'utf8'))),
    );
  const text = summary(reports);
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
}
