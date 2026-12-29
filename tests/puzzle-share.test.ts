import test from 'node:test';
import assert from 'node:assert/strict';
import { shareText } from '../lib/puzzles/share-text.ts';

const solved = { solved: true, active: 12_400 };
const score = { time: 1, effort: 1, modifier: 2, total: 118350, stars: 3 };

void test('a solved puzzle is shared with its level, time and score', () => {
  const view = { pattern: 'board', level: 2 } as const;
  assert.equal(
    shareText(view, { ...solved, score }),
    'I solved Escape Fearville Level 2 in 0:12 for 118,350 points. Can you beat it?',
  );
  // The time that was scored, where it differs from the clock.
  assert.match(
    shareText(view, { ...solved, score: { ...score, duration: 3_723_000 } }),
    / in 1:02:03 for /,
  );
});

void test('a puzzle without a score or a solve says no more than is known', () => {
  const view = { pattern: 'ritual', level: 7 } as const;
  assert.equal(
    shareText(view, solved),
    'I solved Ritual of Divination Level 7 in 0:12. Can you beat it?',
  );
  const invitation = 'Try this Ritual of Divination puzzle, Level 7.';
  assert.equal(shareText(view), invitation);
  assert.equal(shareText(view, { solved: false, active: 5 }), invitation);
});

void test('a campaign level is shared by its place in the campaign', () => {
  const view = { pattern: 'board', level: 1, stage: 5 } as const;
  assert.equal(
    shareText(view),
    'Try this Escape Fearville puzzle, Campaign Level 5.',
  );
});
