// Phones keep pages from before a deploy open, so a field the views send may
// not disappear, or change its type, in the release that stops using it. The
// fields are listed in tests/view-fields.txt; how they are found, and which
// tables they are read from, is in tests/view-fields.ts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SNAPSHOT,
  UPDATE,
  fieldProblems,
  readSnapshot,
  viewFields,
  withNewFields,
  writeSnapshot,
  type ViewFields,
} from './view-fields.ts';

void test('the views send every field of the snapshot, with its type, and no other', () => {
  const problems = fieldProblems(
    readSnapshot(readFileSync('tests/view-fields.txt', 'utf8')),
    viewFields(),
  );
  assert.equal(problems.length, 0, problems.join('\n'));
});

void test('the snapshot holds field names and type names only', () => {
  const type = '(array|boolean|null|number|object|string)';
  const line = new RegExp(
    String.raw`^[a-zA-Z]+((\[\]|\{\})*(\.[a-zA-Z]\w*)?)*: ${type}( \| ${type})*$`,
  );
  for (const text of readFileSync('tests/view-fields.txt', 'utf8').split('\n'))
    if (text && !text.startsWith('#') && !/^\[\w+\]$/.test(text))
      assert.match(text, line);
});

const fields = (player: Record<string, string>): ViewFields => ({
  player: new Map(Object.entries(player)),
  storyteller: new Map([['host', 'boolean']]),
});
const saved = fields({ day: 'number', 'players[].alive': 'boolean' });

void test('a field that is gone, renamed or of another type breaks the rule', () => {
  assert.deepEqual(fieldProblems(saved, saved), []);
  const [gone, added] = fieldProblems(
    saved,
    fields({ day: 'number', 'players[].living': 'boolean' }),
  );
  assert.match(gone, /^players\[\]\.alive is gone from the player view\./);
  assert.match(gone, /keep it for one release \(docs\/deploy\.md\)/);
  assert.match(added, /^players\[\]\.living is new in the player view\./);
  const changed = fieldProblems(
    saved,
    fields({ day: 'string', 'players[].alive': 'boolean' }),
  );
  assert.equal(changed.length, 1);
  assert.match(changed[0], /^day in the player view was number and is now str/);
  assert.match(changed[0], /keep it for one release \(docs\/deploy\.md\)/);
});

void test('a new field fails until the command adds its line, and only that line', () => {
  const now = fields({ day: 'string', night: 'number' });
  const problems = fieldProblems(saved, now);
  assert.ok(problems.some((p) => p.startsWith('night is new in the player')));
  assert.ok(problems.some((p) => p.endsWith(`${SNAPSHOT}: ${UPDATE}`)));
  const next = withNewFields(saved, now);
  assert.deepEqual(readSnapshot(writeSnapshot(next)), next);
  const before = writeSnapshot(saved).split('\n');
  assert.deepEqual(
    writeSnapshot(next)
      .split('\n')
      .filter((line) => !before.includes(line)),
    ['night: number'],
  );
  assert.ok(before.every((line) => writeSnapshot(next).includes(line)));
  // What is gone or changed stays a problem.
  assert.equal(fieldProblems(next, now).length, 2);
});
