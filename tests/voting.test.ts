import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, newPlayer, type Game } from '../lib/game/types.ts';
import { execute, tick } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { voteChoice } from '../lib/game/view/fields.ts';
import { normalizeCommand } from '../lib/game/socket-protocol.ts';
const host = { id: 'host', host: true };
function setup() {
  const g = newGame('VOTING', 'Host');
  g.players = Array.from({ length: 5 }, (_, i) =>
    newPlayer('Voter ' + i, i + 1),
  );
  g.phase = 'voting';
  g.deadline = 100000;
  g.nominationRemaining = 60;
  g.active = {
    id: 'ballot',
    by: g.players[1].id,
    target: g.players[0].id,
    threshold: 3,
    votes: {},
  };
  return g;
}
void test('votes are public, and the Storyteller closes the vote once all eligible non-nominees answered', () => {
  const g = setup();
  g.players[4].alive = false;
  g.players[4].ghost = false;
  g.players[3].alive = false;
  for (const i of [1, 2])
    execute(
      g,
      { id: g.players[i].id, host: false },
      { action: 'vote', yes: i === 1, ballot: 'ballot' },
      100,
    );
  const v = view(g, { id: g.players[0].id, host: false }, 1, 100);
  assert.equal(v.active?.votes[g.players[1].id], true);
  assert.equal(v.active?.votes[g.players[2].id], false);
  assert.equal(
    v.controls.some((c) => c.action === 'vote'),
    false,
  );
  assert.equal(g.phase, 'voting');
  execute(
    g,
    { id: g.players[3].id, host: false },
    { action: 'vote', yes: false, ballot: 'ballot' },
    200,
  );
  assert.equal(g.phase, 'voting');
  execute(g, host, { action: 'advance' }, 200);
  assert.equal(g.active, null);
  assert.equal(g.phase, 'nomination');
  assert.equal(g.deadline, 60200);
  assert.equal(g.players[3].ghost, true);
  assert.equal(
    view(g, { id: g.players[0].id, host: false }, 2, 200).ballots[0].votes[
      g.players[1].id
    ],
    true,
  );
});
void test('nominee and stale ballots are rejected; waiting ballots keep their timer', () => {
  const g = setup();
  assert.throws(
    () =>
      execute(
        g,
        { id: g.players[0].id, host: false },
        { action: 'vote', yes: true },
        1,
      ),
    /eligible/,
  );
  assert.throws(
    () =>
      execute(
        g,
        { id: g.players[1].id, host: false },
        { action: 'vote', yes: true, ballot: 'old' },
        1,
      ),
    /changed/,
  );
  assert.equal(tick(g, 500), false);
  assert.equal(tick(g, 160_000), false);
  assert.equal(g.active!.id, 'ballot');
  execute(g, host, { action: 'advance' }, 160_000);
  assert.equal(g.active, null);
  assert.equal(g.ballots[0].count, 0);
});
void test('at a table the server runs, departed players do not delay completion or contribute votes', () => {
  const g = setup();
  g.director = {} as Game['director'];
  g.players[4].departed = true;
  g.active!.votes[g.players[4].id] = true;
  for (const i of [1, 2, 3])
    execute(
      g,
      { id: g.players[i].id, host: false },
      { action: 'vote', yes: false },
      100,
    );
  assert.equal(g.active, null);
  assert.equal(g.ballots[0].count, 0);
});
void test('at a table the server runs, abstentions are public responses and timeouts record missing eligible votes', () => {
  const automatic = () => {
    const g = setup();
    g.director = {} as Game['director'];
    return g;
  };
  const g = automatic();
  execute(
    g,
    { id: g.players[1].id, host: false },
    { action: 'vote', yes: null },
    100,
  );
  const v = view(g, { id: g.players[1].id, host: false }, 1, 100);
  assert.equal(v.active?.myVoteSubmitted, true);
  assert.equal(v.active?.votes[g.players[1].id], null);
  tick(g, 100000);
  assert.equal(g.ballots[0].votes[g.players[2].id], null);
  assert.ok(!Object.hasOwn(g.ballots[0].votes, g.players[0].id));
  assert.equal(g.deadline, 160000);
  const all = automatic();
  for (const p of all.players.slice(1))
    execute(all, { id: p.id, host: false }, { action: 'vote', yes: null }, 100);
  assert.equal(all.phase, 'nomination');
  assert.equal(all.deadline, 60100);
});
void test('dead players cannot be nominated even by Storyteller override', () => {
  const g = setup();
  g.phase = 'nomination';
  g.active = null;
  g.players[0].alive = false;
  for (const actor of [host, { id: g.players[1].id, host: false }]) {
    const c = view(g, actor, 1, 100).controls.find(
      (c) => c.action === 'nominate',
    )!;
    assert.ok(
      !c.fields
        .find((f) => f.key === 'target')
        ?.options?.some((o) => o.value === g.players[0].id),
    );
    assert.throws(
      () =>
        execute(
          g,
          actor,
          {
            action: 'nominate',
            by: g.players[1].id,
            target: g.players[0].id,
            override: true,
            reason: 'Test',
          },
          100,
        ),
      /Only living/,
    );
  }
});
void test('Storyteller can correct the latest ballot and refund or spend dead votes without extending time again', () => {
  const g = setup();
  g.players[3].alive = false;
  for (const p of g.players.slice(1))
    execute(g, host, { action: 'vote', player: p.id, yes: true }, 100);
  execute(g, host, { action: 'advance' }, 100);
  const deadline = g.deadline;
  const c = {
    action: 'correctVote',
    ballot: 'ballot',
    player: g.players[3].id,
    yes: null,
  };
  assert.equal(g.players[3].ghost, false);
  assert.throws(
    () => execute(g, { id: g.players[1].id, host: false }, c, 200),
    /Storyteller/,
  );
  execute(g, host, c, 200);
  assert.equal(g.players[3].ghost, true);
  assert.equal(g.ballots[0].count, 3);
  execute(g, host, { ...c, yes: true }, 300);
  assert.equal(g.players[3].ghost, false);
  assert.equal(g.ballots[0].count, 4);
  assert.equal(g.deadline, deadline);
  assert.equal(g.ballots.length, 1);
  assert.throws(
    () => execute(g, host, { ...c, player: g.players[0].id }, 400),
    /not eligible/,
  );
  assert.ok(
    !(
      'voterState' in
      view(g, { id: g.players[1].id, host: false }, 2, 400).ballots[0]
    ),
  );
});
void test('vote dialog starts on Abstain and submitting the default records an abstention', () => {
  const g = setup();
  const voter = { id: g.players[1].id, host: false };
  const field = (actor: typeof voter | typeof host) =>
    view(g, actor, 1, 100)
      .controls.find((c) => c.action === 'vote')!
      .fields.find((f) => f.key === 'yes')!;
  assert.equal(field(voter).value, 'null');
  assert.equal(field(host).value, 'null');
  const command = normalizeCommand({
    action: 'vote',
    ballot: 'ballot',
    yes: field(voter).value,
  });
  execute(g, voter, command, 100);
  assert.equal(g.active?.votes[voter.id], null);
  assert.equal(field(voter).value, 'null');
  execute(g, voter, { action: 'vote', yes: false, ballot: 'ballot' }, 100);
  assert.equal(field(voter).value, 'false');
  assert.equal(field(host).value, 'false');
  execute(g, voter, { action: 'vote', yes: true, ballot: 'ballot' }, 100);
  assert.equal(field(voter).value, 'true');
  assert.equal(voteChoice(g.active?.votes, g.players[2].id), 'null');
});
void test('a nomination without a nominee asks for one instead of reporting a missing player', () => {
  const g = setup();
  g.phase = 'nomination';
  g.active = null;
  const player = { id: g.players[1].id, host: false };
  for (const target of [undefined, ''])
    assert.throws(
      () => execute(g, player, { action: 'nominate', target }, 100),
      { message: 'Choose a nominee.' },
    );
  assert.throws(
    () =>
      execute(g, host, { action: 'nominate', target: g.players[2].id }, 100),
    { message: 'Choose a nominator.' },
  );
  assert.throws(
    () => execute(g, player, { action: 'nominate', target: 'nobody' }, 100),
    { message: 'Player not found.' },
  );
  assert.equal(g.phase, 'nomination');
});
void test('the threshold a vote shows follows a death during the vote and is the one the tally applies', () => {
  const g = setup();
  const voter = { id: g.players[1].id, host: false };
  const threshold = (actor: typeof voter | typeof host) =>
    view(g, actor, 1, 100).active?.threshold;
  assert.equal(threshold(voter), 3);
  assert.equal(threshold(host), 3);
  // Four of five alive: half, rounded up, is 2.
  g.players[4].alive = false;
  assert.equal(threshold(voter), 2);
  assert.equal(threshold(host), 2);
  for (const i of [1, 2, 3, 4])
    execute(
      g,
      { id: g.players[i].id, host: false },
      { action: 'vote', yes: i < 3, ballot: 'ballot' },
      100,
    );
  execute(g, host, { action: 'advance' }, 100);
  assert.equal(g.active, null);
  assert.equal(g.ballots[0].threshold, 2);
  assert.equal(g.ballots[0].count, 2);
});
