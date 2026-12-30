import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  CLOSING,
  KINDS,
  LINES,
  NOT_WITH,
  OWN,
} from '../lib/puzzles/spell/verse/bank.ts';
import {
  linesOfWords,
  pairings,
  unread,
} from '../lib/puzzles/spell/verse/pairings.ts';
import { wordTiers } from '../lib/puzzles/spell/words/words.ts';
import { lineWidth } from './line-width.ts';

const dealable = (word: string) =>
  ['easy', 'rarer'].includes(wordTiers().get(word) ?? '');

void test('every word a verse can hide may be dealt and has a line', () => {
  const words = linesOfWords();
  for (const word of [
    ...Object.values(KINDS).flatMap((kind) => kind.split(/\s+/)),
    ...Object.keys(OWN),
  ]) {
    assert.ok(dealable(word), `${word} is never dealt`);
    assert.ok(words.get(word)?.length, `${word} has no line`);
  }
});

void test('no kind runs short of lines, and every line has its one blank', () => {
  for (const [kind, lines] of Object.entries(LINES))
    assert.ok(lines.length >= 8, `${kind} has ${lines.length} lines`);
  assert.ok(CLOSING.length >= 8);
  for (const [line] of pairings())
    assert.equal(line.split('{}').length, 2, line);
});

void test('a refused pairing names a line and words that would meet', () => {
  for (const [line, words] of Object.entries(NOT_WITH)) {
    const kinds = Object.entries(LINES)
      .filter(([, lines]) => lines.includes(line))
      .flatMap(([kind]) => KINDS[kind as keyof typeof KINDS].split(/\s+/));
    for (const word of words.split(' '))
      assert.ok(kinds.includes(word), `"${line}" never meets ${word}`);
  }
});

// Seventeen times the size of the letters is the parchment's width at 18 px,
// the size the verse has on a phone 390 px wide.
const WIDEST = 17;
void test('every line fits one row of the parchment with its longest word', () => {
  for (const [line, words] of pairings()) {
    const longest = words.length
      ? words
      : [...wordTiers().keys()].filter(dealable);
    for (const word of longest) {
      const width = lineWidth(line.replace('{}', word));
      assert.ok(width <= WIDEST, `${line} with ${word} is ${width} wide`);
    }
  }
});

void test('every pairing of a word and a line has been read', () => {
  const read = readFileSync(
    new URL('../lib/puzzles/spell/verse/read-pairings.txt', import.meta.url),
    'utf8',
  );
  // The pairings script shows what is new here, to be read.
  assert.deepEqual(unread(pairings(), read), []);
  assert.deepEqual(unread([['A new {} line.', ['bat']]], read), [
    ['A new {} line.', ['bat']],
  ]);
});
