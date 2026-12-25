// The report of the weekly mutation run (scripts/mutation-report.mjs).
import assert from 'node:assert/strict';
import test from 'node:test';
import { easiest, score, summary } from '../scripts/mutation-report.mjs';

const source = 'if (a < b || c) {\n  end();\n}\nreturn a + b;\n';
let ids = 0;
const mutant = (
  status: string,
  mutatorName: string,
  replacement: string,
  [line, column, endLine, endColumn]: number[],
  tests = 1,
) => ({
  id: String(ids++),
  status,
  mutatorName,
  replacement,
  location: {
    start: { line, column },
    end: { line: endLine, column: endColumn },
  },
  coveredBy: Array.from({ length: tests }, (_, i) => String(i)),
});
const report = {
  name: 'lib/rite',
  leftOut: ['tests/long.test.ts'],
  files: {
    'lib/rite/a.ts': {
      source,
      mutants: [
        mutant('Killed', 'ConditionalExpression', 'false', [1, 5, 1, 15]),
        mutant('Timeout', 'BlockStatement', '{}', [1, 17, 3, 2]),
        mutant('Survived', 'EqualityOperator', 'a <= b', [1, 5, 1, 10], 9),
        mutant('Survived', 'LogicalOperator', 'a < b && c', [1, 5, 1, 15], 2),
        mutant('Survived', 'ArithmeticOperator', 'a - b', [4, 8, 4, 13]),
        mutant('NoCoverage', 'BooleanLiteral', 'true', [4, 1, 4, 7]),
        mutant('Ignored', 'StringLiteral', '""', [4, 1, 4, 7]),
      ],
    },
    'lib/rite/b.ts': {
      source,
      mutants: [
        mutant('Survived', 'BlockStatement', '{}', [1, 17, 3, 2]),
        mutant('Pending', 'ArithmeticOperator', 'a - b', [4, 8, 4, 13]),
      ],
    },
  },
};

void test('the score is the share of the tried changes that a test noticed', () => {
  assert.deepEqual(score(report), {
    percentage: (100 * 2) / 6,
    caught: 2,
    missed: 4,
    notRun: 1,
    untried: 1,
  });
  assert.equal(score({ files: {} }).percentage, null);
});

void test('the plainest missed changes come first, one per line of code', () => {
  assert.deepEqual(
    easiest([report]).map(({ file, line, from, to }) => [file, line, from, to]),
    [
      ['lib/rite/b.ts', 1, '{\n  end();\n}', '{}'],
      ['lib/rite/a.ts', 4, 'a + b', 'a - b'],
      ['lib/rite/a.ts', 1, 'a < b || c', 'a < b && c'],
    ],
  );
  assert.equal(easiest([report], 2).length, 2);
});

void test('the summary names what was not tried and shows code safely', () => {
  const text = summary([report]);
  assert.match(text, /^\| lib\/rite \| 33\.3% \| 2 \| 4 \| 1 \| 1 \|$/m);
  assert.match(
    text,
    /The time limit came before .*: `lib\/rite\/b\.ts` \(1\)\./,
  );
  assert.match(text, /too long: `tests\/long\.test\.ts`\./);
  assert.match(
    text,
    /^\| `lib\/rite\/a\.ts:1` \| <code>a &lt; b &#124;&#124; c<\/code> \| <code>a &lt; b &amp;&amp; c<\/code> \|$/m,
  );
});
