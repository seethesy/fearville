import test from 'node:test';
import assert from 'node:assert/strict';

import {
  choiceAnswers,
  choiceClock,
  choiceRole,
  choiceSignature,
  chosenPlayers,
  sentTimeline,
  shownChoice,
  tonightState,
  type Prompt,
} from '../app/table/page/tonight.ts';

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

void test('the last player to send sees their choice as sent', () => {
  // Once every choice is in, the window closes at once: the view drops the
  // choice before it ever carries this player's pick.
  assert.equal(tonightState(null, prompt(), 30_000, true), 'sent');
  assert.equal(tonightState(null, prompt(), 90_000, true), 'sent');
  // While the window is open, the choice stays open to change.
  assert.equal(tonightState(prompt(), null, 30_000, true), 'choosing');
});

void test('the countdown reads whole seconds and turns urgent at 20', () => {
  const at = (left: number) => choiceClock(100_000, 100_000 - left * 1000, 60);
  assert.deepEqual(at(42), {
    seconds: 42,
    share: 0.7,
    urgent: false,
    total: 60_000,
  });
  assert.equal(at(21).urgent, false);
  assert.equal(at(20).urgent, true);
  assert.equal(at(19).urgent, true);
  // Part of a second shows as the next whole second.
  assert.equal(choiceClock(100_000, 99_500, 60).seconds, 1);
  // At and past zero.
  assert.deepEqual(at(0), {
    seconds: 0,
    share: 0,
    urgent: true,
    total: 60_000,
  });
  assert.equal(at(-5).seconds, 0);
});

void test('added time keeps the bar within its track', () => {
  // 90 seconds left on a 60-second timer: the bar is full, not over.
  assert.equal(choiceClock(90_000, 0, 60).share, 1);
});

void test('the card names the role its task key starts with, and none for a masked key', () => {
  const known = (id: string) => ['detective', 'doctor'].includes(id);
  assert.equal(choiceRole('detective:p1', known), 'detective');
  assert.equal(choiceRole('choice', known), null);
  assert.equal(choiceRole('unknown:p1', known), null);
});

void test('the sent card shows the chosen players in order, and a pass names none', () => {
  assert.deepEqual(chosenPlayers({ target: 'a', target2: 'b', target3: '' }), [
    'a',
    'b',
  ]);
  assert.deepEqual(chosenPlayers({ pass: true, target: 'a' }), []);
  assert.deepEqual(
    chosenPlayers({ target: '', guesses: [{ player: 'c', role: 'doctor' }] }),
    ['c'],
  );
  // This device's copy and the server's copy of one choice are one event.
  assert.equal(
    choiceSignature({ target: 'a', target2: undefined }),
    choiceSignature({ target: 'a', target2: '', text: '', flag: false }),
  );
  assert.notEqual(
    choiceSignature({ target: 'a' }),
    choiceSignature({ target: 'b' }),
  );
});

void test('only answers to this card, sent to this player, show on it', () => {
  const game = {
    gameStartedAt: 7,
    night: 2,
    me: 'p1',
    messages: [
      { id: '1', to: 'p1', answers: '7:2:detective:p1' },
      { id: '2', to: 'p1', answers: '7:1:detective:p1' },
      { id: '3', to: 'p1' },
      { id: '4', to: 'p2', answers: '7:2:detective:p1' },
    ],
  } as unknown as Parameters<typeof choiceAnswers>[0];
  assert.deepEqual(
    choiceAnswers(game, { task: 'detective:p1' }).map((m) => m.id),
    ['1'],
  );
});

void test('the sent card’s timing depends only on how many were chosen and the mark', () => {
  const one = sentTimeline(1, 900);
  assert.deepEqual(sentTimeline(1, 900), one);
  assert.ok(one.mark < one.status && one.status < one.end);
  assert.ok(sentTimeline(3, 900).status > one.status);
  // No mark: the sent line follows the players.
  assert.equal(sentTimeline(1, 0).status, 440);
});

void test('a changed choice shows what this device sent until the server catches up', () => {
  const a = { target: 'a' };
  const b = { target: 'b' };
  const before = choiceSignature(a);
  // Sent B over A: the view still holds A, so B shows.
  assert.deepEqual(shownChoice(a, { choice: b, before }), b);
  // The view dropped the choice before the echo: B still shows.
  assert.deepEqual(shownChoice(null, { choice: b, before }), b);
  // The echo arrived.
  assert.deepEqual(shownChoice(b, { choice: b, before }), b);
  // Another of the player's devices changed it to C afterwards: C shows.
  const c = { target: 'c' };
  assert.deepEqual(shownChoice(c, { choice: b, before }), c);
  // The first send of the night: nothing was held before.
  assert.deepEqual(shownChoice(null, { choice: a, before: '' }), a);
  assert.deepEqual(shownChoice(a, null), a);
});
