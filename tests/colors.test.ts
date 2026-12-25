// The color check flags colors written outside the token file.
import test from 'node:test';
import assert from 'node:assert/strict';
import { findColors } from '../scripts/check-colors.mjs';

void test('flags colors in a stylesheet with their line', () => {
  assert.deepEqual(
    findColors(
      '.a {\n  color: #ed7a28;\n  border: 1px solid rgb(1 2 3 / 40%);\n  background: white;\n}',
      true,
    ),
    [
      { line: 2, color: '#ed7a28' },
      { line: 3, color: 'rgb(1 2 3 / 40%)' },
      { line: 4, color: 'white' },
    ],
  );
});

void test('allows tokens, black, comments, and color words in names', () => {
  assert.deepEqual(
    findColors(
      '/* was #ed7a28 */\n.gold,\n#red {\n  --red: var(--gold);\n  color: var(--red-text);\n  box-shadow: 0 1px 2px #0008, 0 0 0 1px rgba(0, 0, 0, 0.5);\n}',
      true,
    ),
    [],
  );
});

void test('flags quoted and bracketed colors in code, not anchors', () => {
  assert.deepEqual(
    findColors(
      "const a = '#ed7a28';\nconst b = 'bg-[#123]';\n<a href=\"#faces\">red</a>;",
      false,
    ),
    [
      { line: 1, color: '#ed7a28' },
      { line: 2, color: '#123' },
    ],
  );
});
