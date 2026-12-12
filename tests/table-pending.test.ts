// FEAR-82: per-control pending state and the player's own optimistic vote and
// nomination on the live table (app/table/page/pending.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  controlValues,
  pendingKey,
  pendingState,
  predictOwn,
  withPredictions,
} from '../app/table/page/pending.ts';
import type { GameView } from '../lib/game/view.ts';

const player = (id: string) => ({ id, nominated: false, hasNominated: false });

function view(over: Record<string, unknown> = {}): GameView {
  return {
    me: 'p1',
    host: false,
    sandboxHost: false,
    observer: false,
    phase: 'voting',
    version: 7,
    players: [player('p1'), player('p2'), player('p3')],
    active: {
      id: 'b1',
      by: 'p2',
      target: 'p3',
      threshold: 2,
      myVote: null,
      myVoteSubmitted: false,
      votes: { p2: true },
      eligible: ['p1', 'p2'],
    },
    ...over,
  } as unknown as GameView;
}

void test('Storyteller phase controls share one key; seat corrections do not', () => {
  assert.equal(pendingKey('advance', {}, true), 'host');
  assert.equal(
    pendingKey('pause', { phaseToken: '1:1:discovery' }, true),
    'host',
  );
  assert.equal(pendingKey('finishDay', {}, true), 'host');
  assert.equal(pendingKey('edit', { player: 'p2' }, true), 'edit:p2');
  assert.equal(
    pendingKey('setPlayerStatus', { player: 'p2' }, true),
    'setPlayerStatus:p2',
  );
  assert.notEqual(
    pendingKey('assignRole', { player: 'p1' }, true),
    pendingKey('assignRole', { player: 'p2' }, true),
  );
});

void test('player controls pend on their own action; seat and bodyguard pairs share one', () => {
  assert.equal(pendingKey('vote', { yes: 'true' }, false), 'vote');
  assert.equal(pendingKey('nominate', { target: 'p2' }, false), 'nominate');
  assert.equal(
    pendingKey('claimSeat', {}, false),
    pendingKey('leaveSeat', {}, false),
  );
  assert.equal(
    pendingKey('bodyguardAccept', {}, false),
    pendingKey('bodyguardDecline', {}, false),
  );
  assert.notEqual(
    pendingKey('vote', {}, false),
    pendingKey('mvpVote', {}, false),
  );
});

void test('pendingState: the in-flight control is sending, a conflicting one is blocked', () => {
  const pending = new Map([['host', 'advance']]);
  assert.equal(pendingState(pending, 'host', 'advance'), 'sending');
  assert.equal(pendingState(pending, 'host', 'pause'), 'blocked');
  assert.equal(pendingState(pending, 'edit:p2', 'edit'), 'idle');
  assert.equal(pendingState(new Map(), 'host', 'advance'), 'idle');
});

void test('controlValues sends each field default, empty when unset', () => {
  assert.deepEqual(
    controlValues({
      action: 'edit',
      title: '',
      description: '',
      fields: [
        { key: 'player', label: '', type: 'hidden', value: 'p2' },
        { key: 'notes', label: 'Notes', type: 'text' },
      ],
    }),
    { player: 'p2', notes: '' },
  );
});

void test('a player’s own vote shows as cast until the ack', () => {
  const game = view();
  const p = predictOwn(game, 'vote', { yes: 'false', ballot: 'b1' }, 1);
  assert.ok(p);
  const shown = withPredictions(game, [p]);
  assert.equal(shown.active?.myVote, false);
  assert.equal(shown.active?.myVoteSubmitted, true);
  assert.deepEqual(shown.active?.votes, { p2: true, p1: false });
  // The server view is untouched; dropping the prediction rolls it back.
  assert.equal(game.active?.myVoteSubmitted, false);
  assert.equal(withPredictions(game, []), game);
  // Abstain is a cast vote too.
  const abstain = predictOwn(game, 'vote', { yes: 'null', ballot: 'b1' }, 2)!;
  assert.equal(withPredictions(game, [abstain]).active?.votes.p1, null);
});

void test('a vote prediction for a closed or replaced ballot is ignored', () => {
  const p = predictOwn(view(), 'vote', { yes: 'true', ballot: 'b1' }, 1)!;
  const next = view({
    active: { ...view().active!, id: 'b2', votes: {} },
  });
  assert.deepEqual(withPredictions(next, [p]).active?.votes, {});
  const closed = view({ phase: 'nomination', active: null });
  assert.equal(withPredictions(closed, [p]), closed);
  assert.equal(
    predictOwn(view(), 'vote', { yes: 'true', ballot: 'old' }, 1),
    null,
  );
  assert.equal(
    predictOwn(view(), 'vote', { yes: 'maybe', ballot: 'b1' }, 1),
    null,
  );
});

void test('a player’s own nomination marks nominator and nominee', () => {
  const game = view({ phase: 'nomination', active: null });
  const p = predictOwn(game, 'nominate', { target: 'p3' }, 1)!;
  const shown = withPredictions(game, [p]);
  assert.equal(shown.players.find((x) => x.id === 'p1')?.hasNominated, true);
  assert.equal(shown.players.find((x) => x.id === 'p3')?.nominated, true);
  assert.equal(shown.players.find((x) => x.id === 'p2')?.nominated, false);
  // Once the server moved on (defense or voting) the prediction adds nothing.
  const moved = view({ phase: 'defense' });
  assert.equal(withPredictions(moved, [p]), moved);
});

void test('the Storyteller, sandbox and observer views never predict', () => {
  for (const over of [
    { host: true },
    { sandboxHost: true },
    { observer: true },
  ])
    assert.equal(
      predictOwn(view(over), 'vote', { yes: 'true', ballot: 'b1' }, 1),
      null,
    );
  assert.equal(predictOwn(view(), 'mvpVote', { player: 'p2' }, 1), null);
  assert.equal(
    predictOwn(view({ phase: 'nomination' }), 'nominate', { target: '' }, 1),
    null,
  );
});
