// The AI Storyteller gives an Executioner whose target is gone another one by
// itself: a draw fixed by the match's secret, before the next morning, told to
// nobody else.
import test from 'node:test';
import assert from 'node:assert/strict';
import { beginNight, setPhase } from '../lib/game/engine.ts';
import { chargeVerdict } from '../lib/game/rules/picks.ts';
import { newPlayer } from '../lib/game/types.ts';
import { seatId } from '../lib/game/storyteller/fixture.ts';
import { FakeTable } from './director-table.ts';
import { seat, seen } from './pilot-table.ts';

const ROLES = [
  'executioner',
  'hoflibrarian',
  'magistrate',
  'vigilante',
  'carpenter',
  'jester',
  'banshee',
  'wraith',
];
/**
 * Seat 1 is the Executioner and seat 2, the Librarian, their target. Only the
 * Wraith acts at night.
 */
function table(secret = 'secret') {
  const made = FakeTable.automatic(secret);
  const g = made.game;
  g.script = 'horrorsPlus';
  g.automatic!.plus = true;
  g.players = ROLES.map((role, i) => ({
    ...newPlayer('Seat ' + (i + 1), i + 1),
    id: seatId(i + 1),
    role,
    shown: role,
  }));
  g.players[0].charge = seatId(2);
  g.day = g.night = 1;
  g.ballots = [];
  g.messages = [];
  return made;
}
const picks = (t: FakeTable) =>
  t.events.flatMap((e) =>
    e.kind === 'step' && e.step.kind === 'target' ? [e] : [],
  );
const told = (t: FakeTable) =>
  t.game.messages.filter((m) => m.text.startsWith('Your target is'));

async function killedAtNight(secret?: string) {
  const t = table(secret);
  beginNight(t.game, 1000);
  const c = seen(t, 8, 1000).nightChoice!;
  await t.act(
    seat(8),
    { action: 'nightChoice', task: c.task, round: c.round, target: seatId(2) },
    2000,
  );
  await t.alarm(t.game.nightChoiceDeadline!);
  return t;
}

void test('a target killed at night is replaced by the draw before the morning', async () => {
  const t = await killedAtNight();
  const g = t.game;
  assert.equal(g.players[1].alive, false);
  assert.notEqual(g.phase, 'night');
  assert.ok(!g.director?.pause);
  const [pick] = picks(t);
  assert.equal(picks(t).length, 1);
  assert.equal(pick.before.phase, 'night', 'before the morning opens');
  const target = g.players.find((p) => p.id === g.players[0].charge)!;
  assert.ok(target.alive && !chargeVerdict(g.players[0], target));
  assert.deepEqual(
    told(t).map((m) => [m.to, m.text]),
    [
      [
        seatId(1),
        `Your target is ${target.name}. You win if your target is executed.`,
      ],
    ],
  );
});

void test('the same secret draws the same player, and secrets differ', async () => {
  const drawn = new Set<string>();
  for (const secret of ['a', 'b', 'c', 'd', 'e', 'f']) {
    const [one, two] = [
      await killedAtNight(secret),
      await killedAtNight(secret),
    ];
    assert.equal(one.game.players[0].charge, two.game.players[0].charge);
    drawn.add(one.game.players[0].charge!);
  }
  assert.ok(drawn.size > 1);
});

void test('a target killed by day is replaced in the same turn', async () => {
  const t = table();
  setPhase(t.game, 'discussion', 1000);
  await t.act(
    seat(4),
    { action: 'vigilanteDeclare', target: seatId(2), confirm: true },
    2000,
  );
  assert.equal(t.game.players[1].alive, false);
  assert.equal(picks(t).length, 1);
  assert.notEqual(t.game.players[0].charge, seatId(2));
  assert.equal(t.game.phase, 'discussion');
  assert.ok(!t.game.director?.pause);
});
