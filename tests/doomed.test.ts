// Who carries the Doomed plank: the player the votes in the viewer's own
// view would execute, live while the vote is open and by the published count
// once it has closed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { doomedPlayer } from '../app/table/page/doomed.ts';
import { buildFixture } from '../lib/staging/fixtures.ts';
import { view } from '../lib/game/view.ts';

const NOW = Date.now();
type Ballot = Parameters<typeof doomedPlayer>[0]['ballots'][number];
const voters = ['a', 'b', 'c', 'd', 'e', 'f'];

/** A table with an open vote on `target`, `yes` of the voters for it. */
function table(yes: number, target = 'x', ballots: Partial<Ballot>[] = []) {
  return {
    code: 'TEST',
    phase: 'voting',
    players: [...voters, 'x', 'y', 'z'].map((id) => ({
      id,
      publicAlive: true,
    })),
    active: {
      id: 'live',
      target,
      threshold: 3,
      eligible: voters,
      votes: Object.fromEntries(voters.map((id, i) => [id, i < yes])),
    },
    ballots,
  } as unknown as Parameters<typeof doomedPlayer>[0];
}
const closed = (target: string, count: number, more: Partial<Ballot> = {}) => ({
  id: `closed-${target}`,
  target,
  count,
  threshold: 3,
  votes: {},
  eligible: voters,
  ...more,
});

void test('the plank lands on the vote that reaches the number needed and lifts when it drops below', () => {
  assert.equal(doomedPlayer(table(2)), '');
  assert.equal(doomedPlayer(table(3)), 'x');
  assert.equal(doomedPlayer(table(2)), '');
});

void test('it lifts from the leader on a tie and moves to a player with more votes', () => {
  const before = [closed('y', 4)];
  assert.equal(doomedPlayer(table(3, 'x', before)), 'y');
  assert.equal(doomedPlayer(table(4, 'x', before)), '');
  assert.equal(doomedPlayer(table(5, 'x', before)), 'x');
});

void test('a closed vote counts what was published for it, not the visible Yes votes', () => {
  const yes = { a: true, b: true, c: true };
  const game = {
    ...table(0),
    phase: 'nomination' as const,
    active: null,
    ballots: [closed('x', 2, { votes: yes })] as Ballot[],
  };
  assert.equal(doomedPlayer(game), '');
  // Until this device has read the result out, it is still the open vote.
  assert.equal(doomedPlayer(game, game.ballots[0]), 'x');
});

void test('two tied players carry none, the leader keeps it to the end of the day, and an executed player no more', () => {
  const day = (...ballots: Partial<Ballot>[]) => ({
    ...table(0, 'x', ballots),
    phase: 'dayReview' as const,
    active: null,
  });
  assert.equal(doomedPlayer(day(closed('x', 4), closed('y', 4))), '');
  const led = day(closed('x', 4), closed('y', 3));
  assert.equal(doomedPlayer(led), 'x');
  assert.equal(doomedPlayer({ ...led, phase: 'night' }), '');
  // The Storyteller executed somebody else, or nobody.
  assert.equal(doomedPlayer({ ...led, execution: 'x' }), 'x');
  assert.equal(doomedPlayer({ ...led, execution: 'y' }), '');
  assert.equal(doomedPlayer({ ...led, noExecution: true }), '');
  led.players.find((p) => p.id === 'x')!.publicAlive = false;
  assert.equal(doomedPlayer(led), '');
});

void test('a player’s view says nothing about a vote that was counted differently', () => {
  const g = buildFixture('day-review', NOW);
  const ballot = g.ballots[0];
  ballot.invalid = [Object.keys(ballot.votes)[0]];
  const seat = g.players[2].id;
  const seen = view(g, { id: seat, host: false }, 1, NOW);
  assert.deepEqual(Object.keys(seen.ballots[0]).sort(), [
    'by',
    'correctable',
    'count',
    'eligible',
    'id',
    'target',
    'threshold',
    'votes',
  ]);
  assert.ok(!JSON.stringify(seen).includes('"invalid"'));
  // And the plank is where the Storyteller sees it.
  assert.equal(
    doomedPlayer(seen),
    doomedPlayer(view(g, { id: 'host', host: true }, 1, NOW)),
  );
});
