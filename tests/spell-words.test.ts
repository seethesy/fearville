import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { wordTiers } from '../lib/puzzles/spell/words/words.ts';
import {
  ACCEPTED,
  EASY,
  RARER,
} from '../lib/puzzles/spell/words/words-data.ts';
import { browserFiles } from './browser-imports.ts';

const list = (rows: readonly string[]) => rows.join(' ').split(' ');
const kept = (name: string) =>
  readFileSync(
    new URL(`../lib/puzzles/spell/words/${name}`, import.meta.url),
    'utf8',
  )
    .split('\n')
    .filter(Boolean);
const GROUPS = { EASY, RARER, ACCEPTED };

void test('every word has 3 to 8 plain letters and stands in one group', () => {
  const seen = new Map<string, string>();
  for (const [name, rows] of Object.entries(GROUPS))
    for (const word of list(rows)) {
      assert.match(word, /^[a-z]{3,8}$/);
      assert.equal(seen.get(word), undefined, `${word} is in two groups`);
      seen.set(word, name);
    }
  assert.equal(wordTiers().size, seen.size);
});

void test('the groups are large enough to deal from and to accept extra words', () => {
  assert.ok(list(EASY).length >= 5000);
  assert.ok(list(RARER).length >= 10_000);
  assert.ok(list(ACCEPTED).length >= 20_000);
  assert.equal(wordTiers().get('house'), 'easy');
  assert.equal(wordTiers().get('candle'), 'rarer');
  assert.equal(wordTiers().get('candles'), 'accepted');
  assert.equal(wordTiers().get('candlez'), undefined);
});

void test('no excluded word is in any group', () => {
  const never = kept('never.txt');
  assert.ok(never.length > 500);
  assert.deepEqual(
    never.filter((word) => wordTiers().has(word)),
    [],
  );
});

void test('a word kept out of puzzles is only ever an extra word', () => {
  for (const word of kept('extra-only.txt'))
    assert.equal(wordTiers().get(word), 'accepted', word);
});

void test('the words and the lines never reach a browser', () => {
  const files = browserFiles();
  // The walk works: a page of the Puzzle Room is among them.
  assert.ok(files.has('components/puzzles/arcade.tsx'));
  assert.ok(files.has('lib/puzzles/run.ts'));
  for (const [file, by] of files)
    assert.ok(
      !/^lib\/puzzles\/spell\/(words\/|verse\/|deal|stages)/.test(file),
      `${by} brings ${file} to the browser`,
    );
});
