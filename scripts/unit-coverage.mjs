// Holds the fast unit tier's coverage of the rules code to its floors:
// `npm run test:coverage`, and the `coverage` step of CI's `check` job.
// Reads what `scripts/run-unit.mjs --coverage` measured, prints the line and
// branch percentages of each folder in scripts/coverage-floors.json and exits
// 1 when one is below its floor. In CI the job summary gets them too, with
// the files no test loaded.
import {
  appendFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

export const REPORT = 'work/coverage/unit.lcov';
/**
 * @type {{
 *   floors: Record<string, Percentages>;
 *   leftOut: Record<string, string>;
 * }}
 */
export const CONFIG = JSON.parse(
  readFileSync(new URL('coverage-floors.json', import.meta.url), 'utf8'),
);

/**
 * Test files that run without coverage. They sweep over every role, seat or
 * puzzle: a third of the time a measured run takes, for about one percent of
 * the lines, all in code that other tests reach too.
 */
export const UNMEASURED = [
  'tests/hidden-info-leak.test.ts',
  'tests/rite-generation-movement.test.ts',
  'tests/rite-generation-reasoning.test.ts',
  'tests/scoped-update.test.ts',
  'tests/storyteller-deal.test.ts',
];

/**
 * @typedef {{ lines: number; branches: number }} Percentages
 * @typedef {{ lines: [hit: number, all: number]; branches: [hit: number, all: number] }} Counts
 * @typedef {{
 *   folder: string;
 *   value: Percentages;
 *   floor: Percentages;
 *   unloaded: { file: string; lines: number }[];
 * }} Folder
 */

/** The `node --test` options that write the report. */
export function coverageOptions() {
  rmSync(REPORT, { force: true });
  mkdirSync(path.dirname(REPORT), { recursive: true });
  return [
    '--experimental-test-coverage',
    ...Object.keys(CONFIG.floors).map(
      (folder) => `--test-coverage-include=${folder}**`,
    ),
    ...Object.keys(CONFIG.leftOut).map(
      (left) =>
        `--test-coverage-exclude=${left}${left.endsWith('/') ? '**' : ''}`,
    ),
    '--test-reporter=lcov',
    `--test-reporter-destination=${REPORT}`,
  ];
}

/**
 * The counts of every file a test loaded, by path.
 * @param {string} lcov
 */
export function readLcov(lcov) {
  /** @type {Map<string, Counts>} */
  const files = new Map();
  for (const record of lcov.split('end_of_record')) {
    const file = /^SF:(.+)$/m.exec(record)?.[1];
    if (!file) continue;
    const count = (/** @type {string} */ key) =>
      Number(new RegExp(`^${key}:(\\d+)$`, 'm').exec(record)?.[1] ?? 0);
    files.set(file.replaceAll('\\', '/'), {
      lines: [count('LH'), count('LF')],
      branches: [count('BRH'), count('BRF')],
    });
  }
  return files;
}

const BRANCHES = new Set([
  ts.SyntaxKind.CaseClause,
  ts.SyntaxKind.CatchClause,
  ts.SyntaxKind.ConditionalExpression,
  ts.SyntaxKind.DefaultClause,
  ts.SyntaxKind.DoStatement,
  ts.SyntaxKind.ForInStatement,
  ts.SyntaxKind.ForOfStatement,
  ts.SyntaxKind.ForStatement,
  ts.SyntaxKind.IfStatement,
  ts.SyntaxKind.WhileStatement,
]);
const SHORT_CIRCUITS = new Set([
  ts.SyntaxKind.AmpersandAmpersandToken,
  ts.SyntaxKind.BarBarToken,
  ts.SyntaxKind.QuestionQuestionToken,
]);

/** @param {string} source */
const parse = (source) => ts.createSourceFile('source.ts', source, 99, false);

/**
 * Whether a file holds only types, so there is nothing in it to run.
 * @param {string} source
 */
export function onlyTypes(source) {
  return parse(source).statements.every(
    (statement) =>
      ts.isInterfaceDeclaration(statement) ||
      ts.isTypeAliasDeclaration(statement) ||
      (ts.isImportDeclaration(statement) &&
        statement.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword) ||
      (ts.isExportDeclaration(statement) && statement.isTypeOnly),
  );
}

/**
 * What a file no test loaded adds to its folder, all of it uncovered. Node
 * cannot count the branches of a file it never ran, so they are read off the
 * source: one for each function and for each place where the code can go two
 * ways.
 * @param {string} source
 * @returns {Counts}
 */
export function countUnloaded(source) {
  let branches = 0;
  /** @param {ts.Node} node */
  const visit = (node) => {
    if (
      BRANCHES.has(node.kind) ||
      (ts.isFunctionLike(node) && 'body' in node && node.body) ||
      (ts.isBinaryExpression(node) &&
        SHORT_CIRCUITS.has(node.operatorToken.kind))
    )
      branches++;
    ts.forEachChild(node, visit);
  };
  visit(parse(source));
  return {
    lines: [0, source.replace(/\n$/, '').split('\n').length],
    branches: [0, branches],
  };
}

/**
 * The percentages of each folder that has a floor. A source file missing from
 * the report counts as 0% covered; one that holds only types never counts.
 * @param {{
 *   lcov: string;
 *   sources: string[];
 *   read: (file: string) => string;
 *   config?: typeof CONFIG;
 * }} input
 */
export function measure({ lcov, sources, read, config = CONFIG }) {
  const loaded = readLcov(lcov);
  const left = Object.keys(config.leftOut);
  /** @type {string[]} */
  const types = [];
  const folders = Object.entries(config.floors).map(([folder, floor]) => {
    const total = { lines: [0, 0], branches: [0, 0] };
    /** @type {Folder['unloaded']} */
    const unloaded = [];
    for (const file of sources.filter(
      (name) =>
        name.startsWith(folder) &&
        !left.some((path) => name === path || name.startsWith(path)),
    )) {
      const source = read(file);
      if (onlyTypes(source)) {
        types.push(file);
        continue;
      }
      const counts = loaded.get(file) ?? countUnloaded(source);
      if (!loaded.has(file)) unloaded.push({ file, lines: counts.lines[1] });
      for (const kind of /** @type {const} */ (['lines', 'branches']))
        for (const i of [0, 1]) total[kind][i] += counts[kind][i];
    }
    // Rounded down, so a value just below its floor never reads as equal.
    const percent = (/** @type {number[]} */ [hit, all]) =>
      all ? Math.floor((hit / all) * 1000) / 10 : 100;
    return {
      folder,
      value: {
        lines: percent(total.lines),
        branches: percent(total.branches),
      },
      floor,
      unloaded,
    };
  });
  return { folders, types };
}

/**
 * One line for each percentage below its floor.
 * @param {Folder[]} folders
 */
export function belowFloor(folders) {
  return folders.flatMap(
    ({ folder, value, floor }) =>
      /** @type {const} */ (['lines', 'branches'])
        .filter((kind) => value[kind] < floor[kind])
        .map(
          (kind) =>
            `${folder}: ${value[kind]}% of ${kind} covered by unit tests, below the floor of ${floor[kind]}%.`,
        ),
  );
}

/**
 * The job summary, in Markdown.
 * @param {ReturnType<typeof measure>} measured
 */
export function report({ folders, types }, config = CONFIG) {
  const unloaded = folders.flatMap((folder) => folder.unloaded);
  return [
    '## Unit test coverage',
    '',
    '| Folder | Lines | Floor | Branches | Floor |',
    '| --- | --- | --- | --- | --- |',
    ...folders.map(
      ({ folder, value, floor }) =>
        `| \`${folder}\` | ${value.lines}% | ${floor.lines}% | ${value.branches}% | ${floor.branches}% |`,
    ),
    '',
    unloaded.length
      ? 'No unit test loads these files; they count as 0% covered:'
      : 'Unit tests load every file.',
    ...unloaded.map(({ file, lines }) => `- \`${file}\` (${lines} lines)`),
    '',
    'Left out:',
    ...Object.entries(config.leftOut).map(
      ([path, reason]) => `- \`${path}\`: ${reason}`,
    ),
    ...types.map((file) => `- \`${file}\`: types only`),
    '',
  ].join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const measured = measure({
    lcov: readFileSync(REPORT, 'utf8'),
    sources: Object.keys(CONFIG.floors)
      .flatMap((folder) =>
        readdirSync(folder, { recursive: true, encoding: 'utf8' }).map(
          (name) => folder + name.replaceAll('\\', '/'),
        ),
      )
      .filter((file) => file.endsWith('.ts'))
      .sort(),
    read: (file) => readFileSync(file, 'utf8'),
  });
  const summary = report(measured);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  const below = belowFloor(measured.folders);
  if (below.length) {
    console.log(below.join('\n'));
    console.log(
      'Add tests for the new code, or see docs/testing.md#coverage-floors.',
    );
    process.exitCode = 1;
  } else if (process.env.GITHUB_STEP_SUMMARY) {
    for (const { folder, value } of measured.folders)
      console.log(
        `coverage: ${folder} ${value.lines}% lines, ${value.branches}% branches`,
      );
  } else console.log(summary);
}
