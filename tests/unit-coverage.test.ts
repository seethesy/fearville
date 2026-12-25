// The coverage floors of the rules code: what counts, and what fails.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  belowFloor,
  countUnloaded,
  measure,
  report,
} from '../scripts/unit-coverage.mjs';

const SOURCES: Record<string, string> = {
  'lib/game/a.ts': 'export const a = 1;\n',
  'lib/game/shape.ts':
    "import type { B } from './b.ts';\nexport type A = B;\nexport interface C {\n  a: A;\n}\nexport type { B };\n",
  'lib/game/object/host.ts': 'export const host = 1;\n',
  'lib/rite/b.ts': 'export const b = 1;\n',
};
const LCOV = `TN:
SF:lib/game/a.ts
BRF:20
BRH:19
LH:99
LF:100
end_of_record
SF:lib/rite/b.ts
BRF:0
BRH:0
LH:10
LF:10
end_of_record
`;
const config = {
  floors: {
    'lib/game/': { lines: 98, branches: 94 },
    'lib/rite/': { lines: 98, branches: 94 },
  },
  leftOut: { 'lib/game/object/': 'needs the runtime' },
};
const run = (sources = SOURCES, floors = config.floors) =>
  measure({
    lcov: LCOV,
    sources: Object.keys(sources),
    read: (file) => sources[file],
    config: { ...config, floors },
  });

void test('each folder has its own percentages, without types and what is left out', () => {
  const measured = run();
  assert.deepEqual(
    measured.folders.map(({ folder, value }) => ({ folder, ...value })),
    [
      { folder: 'lib/game/', lines: 99, branches: 95 },
      { folder: 'lib/rite/', lines: 100, branches: 100 },
    ],
  );
  assert.deepEqual(measured.types, ['lib/game/shape.ts']);
  assert.deepEqual(belowFloor(measured.folders), []);
});

void test('a file no test loads counts as 0% covered and is listed', () => {
  const source =
    'export function pick(a?: number) {\n  if (a) return a;\n  return a ?? 1;\n}\n';
  assert.deepEqual(countUnloaded(source), { lines: [0, 4], branches: [0, 3] });
  const measured = run({ ...SOURCES, 'lib/game/new.ts': source });
  const [game] = measured.folders;
  assert.deepEqual(game.unloaded, [{ file: 'lib/game/new.ts', lines: 4 }]);
  assert.deepEqual(game.value, { lines: 95.1, branches: 82.6 });
  assert.match(report(measured, config), /- `lib\/game\/new\.ts` \(4 lines\)/);
});

void test('a value below its floor is named with its folder and floor', () => {
  const measured = run(SOURCES, {
    ...config.floors,
    'lib/game/': { lines: 99.5, branches: 94 },
  });
  assert.deepEqual(belowFloor(measured.folders), [
    'lib/game/: 99% of lines covered by unit tests, below the floor of 99.5%.',
  ]);
});
