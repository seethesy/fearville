// Fixture SQL is split into statements before the test server runs it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { splitStatements } from '../scripts/sql-statements.mjs';

void test('splits at semicolons and drops empty statements', () => {
  assert.deepEqual(
    splitStatements('INSERT INTO a VALUES (1);\nSELECT 1 ; ;\n'),
    ['INSERT INTO a VALUES (1)', 'SELECT 1'],
  );
  assert.deepEqual(splitStatements('SELECT 2'), ['SELECT 2']);
  assert.deepEqual(splitStatements(' \n;'), []);
});

void test('keeps semicolons inside strings and quoted names', () => {
  assert.deepEqual(
    splitStatements(
      `UPDATE s SET state='{"text":"a; b"}' WHERE code='1'; SELECT "x;y" FROM t`,
    ),
    [
      `UPDATE s SET state='{"text":"a; b"}' WHERE code='1'`,
      'SELECT "x;y" FROM t',
    ],
  );
});

void test('reads a doubled quote as part of the string', () => {
  assert.deepEqual(
    splitStatements(`INSERT INTO a VALUES ('O''Brien; yes');SELECT ''';'`),
    [`INSERT INTO a VALUES ('O''Brien; yes')`, `SELECT ''';'`],
  );
});

void test('ignores semicolons and quotes inside comments', () => {
  assert.deepEqual(
    splitStatements(
      "-- don't; split\nSELECT 1; /* it's; fine */ SELECT 2; -- done",
    ),
    ["-- don't; split\nSELECT 1", "/* it's; fine */ SELECT 2"],
  );
});
