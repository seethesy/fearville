import test from 'node:test';
import assert from 'node:assert/strict';

import { tonightState, type Prompt } from '../app/table/page/tonight.ts';

const prompt = (over: Partial<Prompt> = {}): Prompt =>
  ({
    task: 'kill',
    deadline: 60_000,
    round: '1:2',
    count: 1,
    options: [],
    choice: null,
    ...over,
  }) as Prompt;

void test('the Tonight card is quiet when no choice came tonight', () => {
  assert.equal(tonightState(null, null, 0), 'quiet');
});

void test('an open choice can be made until its timer ends', () => {
  assert.equal(tonightState(prompt(), null, 59_999), 'choosing');
  // A Sandbox choice has no deadline and stays open.
  assert.equal(
    tonightState(prompt({ deadline: null }), null, 1e12),
    'choosing',
  );
  // A sent choice can still be changed while the timer runs.
  const sent = prompt({ choice: { target: 'p2' } as Prompt['choice'] });
  assert.equal(tonightState(sent, null, 1000), 'choosing');
});

void test('after the window closes the card says what happened', () => {
  const sent = prompt({ choice: { target: 'p2' } as Prompt['choice'] });
  // The view drops the choice once the window closes.
  assert.equal(tonightState(null, sent, 30_000), 'sent');
  assert.equal(tonightState(null, prompt(), 60_000), 'ended');
  // The view can still carry it in the second the timer ends.
  assert.equal(tonightState(prompt(), null, 60_000), 'ended');
  // Taken back by the Storyteller before the timer ended.
  assert.equal(tonightState(null, prompt(), 30_000), 'closed');
});
