import test from 'node:test';
import assert from 'node:assert/strict';
import { puzzleNotice } from '../app/table/page/puzzle-notice.ts';

const players = [
  { id: 'me', name: 'Ann' },
  { id: 'wren', name: 'Wren' },
];
const game = (over: Partial<Parameters<typeof puzzleNotice>[0]> = {}) => ({
  host: false,
  phase: 'discussion' as const,
  me: 'me',
  players,
  active: null,
  nightConfirmation: null,
  ...over,
});
const vote = (target: string, myVoteSubmitted = false) => ({
  phase: 'voting' as const,
  active: { target, myVoteSubmitted },
});
const said = (...args: Parameters<typeof puzzleNotice>) =>
  puzzleNotice(...args)?.text ?? null;

void test('an open puzzle says what the game wants, and nothing else', () => {
  assert.equal(said(game(), false), null);
  assert.equal(said(game({ phase: 'night' }), false), null);
  assert.deepEqual(puzzleNotice(game({ phase: 'night' }), true), {
    kind: 'night',
    text: 'Your night choice is waiting.',
    action: 'Go to Tonight',
  });
  assert.equal(said(game(vote('wren')), false), 'The vote on Wren is open.');
  assert.equal(said(game(vote('me')), false), 'The vote on you is open.');
  assert.equal(said(game({ phase: 'ended' }), true), 'The game is over.');
});

void test('an answered vote needs no notice, except for the Storyteller who runs it', () => {
  assert.equal(said(game(vote('wren', true)), false), null);
  assert.equal(
    said(game({ ...vote('wren', true), host: true, me: '' }), false),
    'The vote on Wren is open.',
  );
});

void test('only the Storyteller hears of a choice to confirm', () => {
  const nightConfirmation = { choice: { id: 'c' } };
  const night = { phase: 'night' as const, nightConfirmation };
  assert.equal(
    said(game({ ...night, host: true }), false),
    'A night choice is waiting for you.',
  );
  assert.equal(said(game(night), false), null);
});
