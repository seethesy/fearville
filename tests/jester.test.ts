// The Jester wins alone, by dying at an execution: the game ends at once, at
// a table a person runs and at one the server runs. Nothing else that kills
// them ends anything, and nobody at the table can tell that a Jester is there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execute } from '../lib/game/engine.ts';
import { hms, pendingDeath } from '../lib/game/hms.ts';
import { hofFinish } from '../lib/game/hof/death.ts';
import { enqueueDeath } from '../lib/game/rules/night.ts';
import { resolveDeath } from '../lib/game/rules/death.ts';
import { ROLE_PRESETS } from '../lib/game/hof/presets.ts';
import {
  HOF_RETIRED_ROLES,
  newGame,
  newPlayer,
  type Command,
  type Game,
} from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';
import {
  executionPayload,
  executionPicks,
  executionWinner,
} from '../app/table/page/execution.ts';
import { lanternsFixture, seatId } from '../lib/game/storyteller/fixture.ts';
import {
  AUTOMATIC_SETUPS,
  PLUS_SETUPS,
} from '../lib/game/storyteller/setups.ts';
import { inspect } from '../lib/ai-games/checks.ts';
import { play, type PlayScript } from './director-play.ts';
import { FakeTable } from './director-table.ts';

const host = { id: 'host', host: true };
const NOW = 1_800_000_000_000;
const id = (seat: number) => 'p' + seat;
const P = (g: Game, seat: number) => g.players.find((p) => p.seat === seat)!;

/** The review of a day at a table a person runs, the Jester in seat 1. */
function review(others: string[], patch?: (g: Game) => void) {
  const g = newGame('ALONE1', 'Host');
  g.script = 'horrorsPlus';
  g.players = ['jester', ...others].map((role, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    id: id(i + 1),
    role,
    shown: role,
  }));
  g.phase = 'dayReview';
  g.day = g.night = 1;
  g.gameStartedAt = NOW - 1000;
  Object.assign(hms(g), { travelerWins: [], executed: [] });
  patch?.(g);
  return g;
}
const TOWN = ['doctor', 'watchman', 'judge', 'basilisk', 'monster'];
const run = (g: Game, c: Command, at = NOW) => execute(g, host, c, at);
const look = (g: Game, actor = host) => view(g, actor, 1, NOW);
const jesterWon = (g: Game) => {
  assert.equal(g.phase, 'ended');
  assert.equal(g.winner, 'Jester · P1');
  for (const viewer of [host, ...g.players.map((p) => ({ ...p, host: false }))])
    assert.deepEqual(look(g, viewer).recaps.at(-1)!.winners, [id(1)]);
};

void test('executing the Jester ends the game at once with one winner, in one step or in two', () => {
  const g = review(TOWN);
  const said = run(g, { action: 'execute', target: id(1), resolve: true });
  assert.match(said, /The Jester P1 wins alone/);
  jesterWon(g);
  assert.equal(g.hms!.deathQueue?.length ?? 0, 0);

  const steps = review(TOWN);
  run(steps, { action: 'execute', target: id(1) });
  assert.notEqual(steps.phase, 'ended', 'the death is not settled yet');
  run(steps, { action: 'resolveDeath', death: pendingDeath(steps)!.id });
  jesterWon(steps);
});

void test('fear does not stop the Jester', () => {
  const g = review(TOWN, (g) => (P(g, 1).feared = true));
  run(g, { action: 'execute', target: id(1), resolve: true });
  jesterWon(g);
});

void test('everybody else loses: a team the same execution would let win, and Travelers who had met their goals', () => {
  const g = review(['executioner', 'guardian', 'doctor', 'monster'], (g) => {
    // The Executioner's target died earlier; the Guardian's ward lives. With
    // the Jester gone two players would be left, and Evil would win.
    P(g, 2).charge = id(4);
    P(g, 3).charge = id(5);
    g.hms!.travelerWins = [id(2)];
    for (const seat of [3, 4]) P(g, seat).alive = false;
  });
  run(g, { action: 'execute', target: id(1), resolve: true });
  jesterWon(g);
  // The Executioner whose target is the Jester loses too.
  const target = review(['executioner', ...TOWN], (g) => {
    P(g, 2).charge = id(1);
  });
  run(target, { action: 'execute', target: id(1), resolve: true });
  jesterWon(target);
});

void test('a pardoned Jester, and one whose Guardian dies for them, plays on and can still win', () => {
  const pardoned = review(['magistrate', ...TOWN], (g) => {
    g.hms!.pardon = { player: id(2), target: id(1), day: 1 };
  });
  assert.throws(
    () => run(pardoned, { action: 'execute', target: id(1), resolve: true }),
    /pardoned/,
  );
  assert.equal(pardoned.phase, 'dayReview');
  pardoned.hms!.pardon = undefined;
  run(pardoned, { action: 'execute', target: id(1), resolve: true });
  jesterWon(pardoned);

  const g = review(['guardian', ...TOWN], (g) => (P(g, 2).charge = id(1)));
  const ruling = look(g).ruling!.executions.find((e) => e.player === id(1))!;
  const open = executionPicks(ruling, {}, String);
  assert.equal(executionWinner(look(g), ruling, open, {}), '');
  const swap = { guardian: ruling.guardian };
  const picks = executionPicks(ruling, swap, String);
  assert.equal(executionWinner(look(g), ruling, picks, swap), '');
  run(g, { action: 'execute', ...executionPayload(ruling, picks, swap) });
  assert.equal(g.phase, 'dayReview');
  assert.equal(P(g, 1).alive, true);
  assert.equal(P(g, 2).alive, false);
  g.day = 2;
  g.execution = '';
  g.hms!.executed = [];
  run(g, { action: 'execute', target: id(1), resolve: true });
  jesterWon(g);
});

void test('a night death, a Vigilante’s kill and a Vengeful kill of the Jester end nothing', () => {
  for (const [cause, night] of [
    ['Monster', true],
    ['Vigilante', false],
    ['a declaration', false],
    ['execution, the Guardian took P2’s place', false],
  ] as const) {
    const g = review(TOWN);
    if (night) g.phase = 'night';
    const death = enqueueDeath(g, id(1), cause, { ready: true });
    resolveDeath(g, { action: 'resolveDeath', death: death.id }, NOW);
    assert.equal(P(g, 1).alive, false, cause);
    assert.notEqual(g.phase, 'ended', cause);
    assert.equal(g.winner, '', cause);
  }
});

void test('a Jester who is not executed loses with every ending', () => {
  const g = review(TOWN);
  run(g, { action: 'end', winner: 'good' });
  assert.equal(g.winner, 'Good · Travelers: none won');
  assert.deepEqual(look(g).recaps.at(-1)!.winners, [id(2), id(3), id(4)]);
  // Finishing again adds nothing to a Jester's win.
  const won = review(TOWN);
  run(won, { action: 'execute', target: id(1), resolve: true });
  hofFinish(won, NOW);
  jesterWon(won);
});

void test('only the Storyteller reads beforehand that the execution would end the game for the Jester', () => {
  const g = review(TOWN);
  const ruling = look(g).ruling!.executions.find((e) => e.player === id(1))!;
  assert.equal(executionWinner(look(g), ruling, [], {}), 'Jester');
  run(g, { action: 'execute', target: id(1) });
  const settle = look(g).controls.find((c) => c.action === 'resolveDeath')!;
  assert.match(settle.description!, /the Jester is the only winner/);
  for (const p of g.players) {
    const own = look(g, { id: p.id, host: false });
    if (p.seat !== 1) assert.doesNotMatch(JSON.stringify(own), /jester/i);
    assert.ok(!('ruling' in own));
  }
});

void test('taking the execution back takes the ending back', () => {
  const g = review(TOWN);
  run(g, { action: 'execute', target: id(1), resolve: true });
  run(g, { action: 'undo' });
  assert.equal(g.phase, 'dayReview');
  assert.equal(g.winner, '');
  assert.equal(P(g, 1).alive, true);
  assert.deepEqual(g.hms!.travelerWins, []);
  assert.equal(g.hms!.goalsMet, undefined);
});

void test('at an AI Storyteller table the Jester’s execution ends the game the same way', async () => {
  const table = FakeTable.automatic();
  const jester = lanternsFixture().players.find((p) => p.role === 'jester')!;
  assert.equal(jester.id, seatId(4));
  const script: PlayScript = {
    nights: { 1: { 5: [2, 4] } },
    days: { 1: [{ by: 1, target: 4, yes: [1, 2, 3, 5, 6, 8] }] },
  };
  await play(table, script);
  const g = table.game;
  assert.equal(g.phase, 'ended');
  assert.equal(g.day, 1);
  assert.equal(g.winner, `Jester · ${jester.name}`);
  assert.deepEqual(g.hms!.travelerWins, [jester.id]);
  // Nothing goes on after it.
  await play(table, script, { from: 10_000_000 });
  assert.equal(table.game.winner, g.winner);
});

void test('the rules an AI game is held to accept the Jester’s win, and refuse it to a side', () => {
  const before = review(TOWN);
  const after = structuredClone(before);
  run(after, { action: 'execute', target: id(1), resolve: true });
  const found = (g: Game) =>
    inspect(before, g).found.filter((f) => f.check === 'winner');
  assert.deepEqual(found(after), []);
  assert.match(found({ ...after, winner: 'Good' })[0].found, /not Jester/);
  const good = structuredClone(after);
  P(good, 1).executed = false;
  assert.equal(found(good).length, 1, 'the Jester was not executed');
});

void test('ready-made sets deal the Jester, and none deals a retired role', () => {
  for (const sets of [ROLE_PRESETS, AUTOMATIC_SETUPS, PLUS_SETUPS]) {
    const dealt = sets.flatMap((set) => set.roles);
    assert.ok(dealt.includes('jester'));
    for (const r of HOF_RETIRED_ROLES) assert.ok(!dealt.includes(r.id), r.id);
  }
});
