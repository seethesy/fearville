// The Storyteller's tools for an open nomination: withdraw it, clear an
// answer, answer for everyone still waiting, and close the vote themselves
// when they entered answers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, newPlayer, type Game } from '../lib/game/types.ts';
import { execute, tick } from '../lib/game/engine.ts';
import { canApplyLatest } from '../lib/game/concurrency.ts';
import { normalizeCommand } from '../lib/game/socket-protocol.ts';
import { view } from '../lib/game/view.ts';

const host = { id: 'host', host: true };
const P = (g: Game, n: number) => g.players[n - 1];
const as = (g: Game, n: number) => ({ id: P(g, n).id, host: false });
const seen = (g: Game, n: number, now = 100) => view(g, as(g, n), 1, now);
const offered = (g: Game, action: string) =>
  view(g, host, 1, 100).controls.find((c) => c.action === action);

/** Six players: Player 1 has nominated Player 2, and the vote is open. */
function voting() {
  const g = newGame('VOTING', 'Host');
  g.players = Array.from({ length: 6 }, (_, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    role: i ? 'doctor' : 'monster',
  }));
  g.day = 1;
  g.night = 1;
  g.phase = 'nomination';
  g.deadline = 60_000;
  execute(
    g,
    host,
    { action: 'nominate', by: P(g, 1).id, target: P(g, 2).id },
    0,
  );
  execute(g, host, { action: 'advance' }, 0);
  assert.equal(g.phase, 'voting');
  return g;
}
const act = (g: Game, c: Record<string, unknown>, now = 100) =>
  execute(
    g,
    host,
    { ballot: g.active?.id ?? '', ...c, action: String(c.action) },
    now,
  );
const enter = (g: Game, n: number, yes: boolean | null, now = 100) =>
  act(g, { action: 'vote', player: P(g, n).id, yes }, now);
const answer = (g: Game, n: number, yes: boolean | null, now = 100) =>
  execute(
    g,
    as(g, n),
    { action: 'vote', yes, ballot: g.active?.id ?? '' },
    now,
  );

void test('a withdrawn nomination leaves nothing behind: both can nominate and be nominated again today', () => {
  for (const phase of ['defense', 'voting']) {
    const g = voting();
    if (phase === 'defense') execute(g, host, { action: 'undo' }, 50);
    assert.equal(g.phase, phase);
    if (phase === 'voting') answer(g, 3, true);
    const ballot = g.active!.id;
    assert.ok(offered(g, 'withdrawNomination'));
    act(g, { action: 'withdrawNomination' });
    assert.equal(g.phase, 'nomination');
    assert.equal(g.active, null);
    assert.equal(g.deadline, 100 + g.timers.nomination * 1000);
    assert.deepEqual([g.nominators, g.nominees, g.ballots], [[], [], []]);
    for (const n of [1, 2, 3]) {
      const v = seen(g, n);
      assert.deepEqual(v.ballots, []);
      const form = v.controls.find((c) => c.action === 'nominate');
      if (n !== 2)
        assert.ok(
          form?.fields[0]?.options?.some((o) => o.value === P(g, 2).id),
          'Player 2 can be nominated again',
        );
      // The table is told, and not by whom the vote went.
      assert.equal(v.log.at(-1)!.text, 'The nomination of P2 was withdrawn.');
    }
    // The same nomination again, by the same player.
    execute(g, as(g, 1), { action: 'nominate', target: P(g, 2).id }, 200);
    assert.equal(g.phase, 'defense');
    // A tap for the nomination that is gone does nothing to the new one.
    assert.throws(
      () => act(g, { action: 'withdrawNomination', ballot }, 300),
      /nomination is over/,
    );
  }
});

void test('a withdrawal made while the vote opened still applies, and one Undo takes it back', () => {
  const g = voting();
  answer(g, 3, true);
  act(g, { action: 'withdrawNomination', phaseToken: '1:1:defense' });
  assert.equal(g.phase, 'nomination');
  execute(g, host, { action: 'undo' }, 200);
  assert.equal(g.phase, 'voting');
  assert.deepEqual(g.active!.votes, { [P(g, 3).id]: true });
  assert.deepEqual(g.nominees, [P(g, 2).id]);
});

void test('a second nomination of the same player keeps its place when the other is withdrawn', () => {
  const g = voting();
  execute(g, host, { action: 'advance' }, 100);
  execute(
    g,
    host,
    {
      action: 'nominate',
      by: P(g, 1).id,
      target: P(g, 2).id,
      override: true,
    },
    200,
  );
  act(g, { action: 'withdrawNomination' }, 300);
  assert.deepEqual(g.nominators, [P(g, 1).id]);
  assert.deepEqual(g.nominees, [P(g, 2).id]);
  assert.equal(g.ballots.length, 1);
});

void test('everyone waiting is answered in one step that one Undo takes back', () => {
  for (const yes of [false, null]) {
    const g = voting();
    answer(g, 1, true);
    answer(g, 3, true);
    const before = structuredClone(g.active!.votes);
    act(g, { action: 'fillVotes', yes });
    assert.deepEqual(g.active!.votes, {
      ...before,
      [P(g, 4).id]: yes,
      [P(g, 5).id]: yes,
      [P(g, 6).id]: yes,
    });
    // Everyone has answered, and the vote waits for the Storyteller.
    assert.equal(g.phase, 'voting');
    assert.equal(tick(g, 200), false);
    assert.equal(g.phase, 'voting');
    assert.equal(offered(g, 'fillVotes'), undefined);
    assert.match(
      g.decisions!.at(-1)!.text,
      yes === null
        ? /^Everyone waiting abstains on P2: P4, P5, P6\./
        : /^Everyone waiting votes no on P2: P4, P5, P6\./,
    );
    assert.ok(g.decisions!.at(-1)!.playerIds?.includes(P(g, 5).id));
    execute(g, host, { action: 'undo' }, 300);
    assert.deepEqual(g.active!.votes, before);
    assert.throws(
      () => act(g, { action: 'fillVotes', yes: true }, 400),
      /no or abstain/,
    );
  }
});

void test('a dead player keeps their last vote until somebody answers for them', () => {
  const g = voting();
  P(g, 5).alive = false;
  P(g, 6).alive = false;
  P(g, 6).ghost = false;
  act(g, { action: 'fillVotes', yes: false });
  assert.deepEqual(
    Object.keys(g.active!.votes).sort(),
    [1, 3, 4].map((n) => P(g, n).id).sort(),
  );
  // Only the dead one is left waiting: nothing more to fill.
  assert.equal(offered(g, 'fillVotes'), undefined);
  assert.throws(
    () => act(g, { action: 'fillVotes', yes: false }),
    /Nobody is waiting/,
  );
  const unspent = structuredClone(g);
  execute(unspent, host, { action: 'advance' }, 200);
  assert.equal(P(unspent, 5).ghost, true);
  // Entered for them, their yes is counted and spent.
  enter(g, 5, true);
  execute(g, host, { action: 'advance' }, 200);
  assert.equal(P(g, 5).ghost, false);
  assert.equal(g.ballots[0].count, 1);
});

void test('a cleared answer counts as waiting again, on the player’s own phone too', () => {
  const g = voting();
  answer(g, 3, true);
  assert.equal(seen(g, 3).active!.myVoteSubmitted, true);
  act(g, { action: 'clearVote', player: P(g, 3).id });
  for (const n of [1, 3]) {
    const v = seen(g, n);
    assert.deepEqual(v.active!.votes, {});
    assert.equal(v.active!.myVoteSubmitted, false);
    assert.equal(v.active!.myVote, null);
  }
  assert.ok(seen(g, 3).controls.some((c) => c.action === 'vote'));
  assert.match(g.decisions!.at(-1)!.text, /^Clear P3’s answer on P2\./);
  assert.throws(
    () => act(g, { action: 'clearVote', player: P(g, 3).id }),
    /has not answered/,
  );
  answer(g, 3, false);
  assert.equal(g.active!.votes[P(g, 3).id], false);
});

void test('the vote closes by itself on a player’s last answer, never on one the Storyteller entered', () => {
  // Entered for everyone: the Storyteller closes it.
  const entered = voting();
  for (const n of [1, 3, 4, 5, 6]) enter(entered, n, n < 5);
  assert.equal(entered.phase, 'voting');
  assert.equal(tick(entered, 200), false);
  // A player changing an answer now does not close it either.
  answer(entered, 3, false, 300);
  assert.equal(entered.phase, 'voting');
  execute(entered, host, { action: 'advance' }, 400);
  assert.equal(entered.phase, 'nomination');
  assert.equal(entered.ballots[0].count, 2);

  // Players answer on their own phones: it closes as the last one arrives,
  // also when the Storyteller entered one of the others.
  for (const helped of [false, true]) {
    const own = voting();
    if (helped) enter(own, 1, true);
    else answer(own, 1, true);
    for (const n of [3, 4, 5]) answer(own, n, true);
    assert.equal(own.phase, 'voting');
    answer(own, 6, false);
    assert.equal(own.phase, 'nomination');
    assert.equal(own.ballots[0].count, 4);
  }

  // The clock still closes it.
  const late = voting();
  for (const n of [1, 3, 4, 5, 6]) enter(late, n, true);
  tick(late, late.deadline!);
  assert.equal(late.phase, 'nomination');
});

void test('of a fill and an answer that arrive together the later one stays, and no vote counts twice', () => {
  const order = (first: 'fill' | 'answer') => {
    const g = voting();
    const steps = {
      fill: () => act(g, { action: 'fillVotes', yes: false }),
      answer: () => answer(g, 4, true),
    };
    steps[first]();
    steps[first === 'fill' ? 'answer' : 'fill']();
    assert.equal(g.active!.votes[P(g, 4).id], true);
    assert.equal(Object.keys(g.active!.votes).length, 5);
    execute(g, host, { action: 'advance' }, 200);
    assert.equal(g.ballots[0].count, 1);
  };
  order('fill');
  order('answer');
});

void test('each tool is the Storyteller’s, names its nomination and applies to the table as it stands', () => {
  const g = voting();
  const ballot = g.active!.id;
  for (const c of [
    { action: 'withdrawNomination', ballot },
    { action: 'clearVote', ballot, player: P(g, 3).id },
    { action: 'fillVotes', ballot, yes: false },
  ]) {
    assert.throws(() => execute(g, as(g, 3), c, 100), /Only the Storyteller/);
    assert.equal(canApplyLatest(host, c), true);
    assert.equal(canApplyLatest(host, { ...c, ballot: '' }), false);
    assert.equal(canApplyLatest(as(g, 3), c), false);
    assert.throws(() => execute(g, host, { ...c, ballot: 'old' }, 100), /over/);
    assert.ok(!seen(g, 3).controls.some((x) => x.action === c.action));
  }
  // The form's values arrive as text.
  assert.equal(
    normalizeCommand({ action: 'fillVotes', yes: 'null' }).yes,
    null,
  );
  assert.equal(
    normalizeCommand({ action: 'fillVotes', yes: 'false' }).yes,
    false,
  );
});
