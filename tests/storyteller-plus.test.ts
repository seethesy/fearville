import test from 'node:test';
import assert from 'node:assert/strict';
import { setPhase, beginNight } from '../lib/game/engine.ts';
import { newPlayer } from '../lib/game/types.ts';
import { seatId } from '../lib/game/storyteller/fixture.ts';
import { FakeTable } from './director-table.ts';
import { seat, seen } from './pilot-table.ts';

function fixture(roles: string[]) {
  const table = FakeTable.automatic();
  const g = table.game;
  g.script = 'horrorsPlus';
  g.automatic!.plus = true;
  g.players = roles.map((role, i) => ({
    ...newPlayer('Seat ' + (i + 1), i + 1),
    id: seatId(i + 1),
    role,
    shown: role,
  }));
  g.day = 1;
  g.ballots = [
    {
      id: 'a',
      target: 's8',
      by: 's3',
      threshold: 4,
      count: 4,
      votes: { s1: true, s2: true, s3: true, s4: true },
    },
  ];
  return table;
}
const court = [
  'vigilante',
  'magistrate',
  'judge',
  'hoflibrarian',
  'mayor',
  'juror',
  'succubus',
  'monster',
];
const pardon = { action: 'magistrateDeclare', confirm: true };
void test('every automatic Plus leader has the same public review, and silence spends nothing', async () => {
  for (const role of ['magistrate', 'doctor']) {
    const table = fixture([...court.slice(0, 1), role, ...court.slice(2)]);
    setPhase(table.game, 'dayReview', 1000);
    assert.equal(seen(table, 4, 1000).deadline, 31000);
    await table.alarm(30999);
    assert.equal(table.game.phase, 'dayReview');
    assert.equal(table.wake(30999), 31000);
    await assert.rejects(table.act(seat(2), pardon, 31000));
    await Promise.all([table.alarm(31000), table.alarm(31000)]);
    assert.equal(table.game.winner, 'Good · Travelers: none won');
    assert.ok(!table.game.players[1].used);
    assert.ok(!table.game.players[0].used);
  }
});

void test('a pardon submitted just before the alarm is ruled once, even when impaired', async () => {
  for (const impaired of [false, true]) {
    const table = fixture(court);
    table.game.players[1].feared = impaired;
    setPhase(table.game, 'dayReview', 1000);
    // The Vigilante's own pardon is a lie: it is ruled at once, to nothing.
    await table.act(seat(1), pardon, 30000);
    assert.equal(table.game.messages.at(-1)!.text, 'Nothing happens.');
    assert.ok(!table.game.players[0].used);
    await Promise.all([table.act(seat(2), pardon, 30999), table.alarm(31000)]);
    assert.equal(
      table.record.receipts.filter((r) => r.effect === 'declaration').length,
      2,
    );
    assert.ok(table.game.players[1].used);
    assert.equal(table.game.players[7].alive, !impaired);
    assert.equal(table.game.phase, impaired ? 'ended' : 'night');
  }
});
void test('the Vigilante can remove the leader during review without a second execution', async () => {
  const table = fixture(court);
  setPhase(table.game, 'dayReview', 1000);
  const declaration = {
    action: 'vigilanteDeclare',
    target: 's8',
    confirm: true,
  };
  await table.act(seat(1), declaration, 2000);
  await assert.rejects(table.act(seat(1), declaration, 2001));
  assert.ok(table.game.players[0].used);
  assert.equal(table.game.players[7].alive, false);
  await table.alarm(31000);
  assert.equal(table.game.phase, 'ended');
  assert.ok(!table.game.execution);
  assert.ok(!table.game.director?.pause);
});
function night(roles: string[], dead: number[] = [], first = false) {
  const table = fixture(roles);
  const g = table.game;
  g.ballots = [];
  g.day = first ? 0 : 1;
  g.night = g.day;
  for (const n of dead)
    g.players[n - 1].publicAlive = g.players[n - 1].alive = false;
  beginNight(g, 1000);
  return table;
}
async function choose(
  table: FakeTable,
  n: number,
  at: number,
  target: number,
  target2?: number,
  pick?: string,
) {
  const c = seen(table, n, at).nightChoice!;
  assert.ok(c, 'choice for ' + n);
  await table.act(
    seat(n),
    {
      action: 'nightChoice',
      task: c.task,
      round: c.round,
      target: seatId(target),
      ...(target2 && { target2: seatId(target2) }),
      ...(pick && { pick }),
    },
    at,
  );
}
void test('the Medium opens a fresh private choice for the dead Doctor before the Revenant resolves', async () => {
  const table = night(
    [
      'hofmedium',
      'doctor',
      'bodydouble',
      'pastor',
      'vigilante',
      'guardian',
      'banshee',
      'ghoul',
    ],
    [2],
  );
  table.game.players[5].charge = 's7';
  const end = table.game.nightChoiceDeadline!;
  await choose(table, 1, 2000, 2);
  await choose(table, 3, 3000, 5);
  await choose(table, 8, 4000, 5, 7);
  await table.alarm(end);
  assert.equal(seen(table, 2, end).nightChoice?.deadline, end + 60000);
  assert.equal(seen(table, 1, end).nightChoice, null);
  assert.equal(table.game.players[1].alive, false);
  const reopened = seen(table, 2, end).nightChoice!;
  assert.notEqual(reopened.round, table.game.nightChoiceRound);
  await assert.rejects(
    table.act(
      seat(2),
      {
        action: 'nightChoice',
        task: reopened.task,
        round: table.game.nightChoiceRound,
        target: 's4',
      },
      end + 1,
    ),
    /no longer available/,
  );
  await choose(table, 2, end + 2, 4);
  await table.alarm(end + 60000);
  assert.equal(table.game.phase, 'discovery');
  assert.ok(table.game.players[2].alive, 'Pastor protects the Body Double');
  assert.ok(table.game.players[6].alive, 'Guardian substitutes for the ward');
  assert.ok(!table.game.players[5].alive);
  assert.deepEqual(
    table.game.hms?.visits.filter((v) => v.from === 's8').map((v) => v.to),
    ['s3', 's7'],
  );
  assert.equal(table.game.nightChoices?.['ghoul:s8']?.target, 's5');
  const told = table.game.messages
    .filter((m) => m.to === 's8')
    .map((m) => m.text)
    .join(' ');
  assert.match(told, /Seat 5 and Seat 7/);
  assert.doesNotMatch(told, /Body Double|Seat 3/);
});
void test('the Voodoo Doctor supplies the curse, the Exorcist lifts it before information, and the Mayor sees two held roles and a mask', async () => {
  const table = night(
    [
      'exorcist',
      'mayor',
      'teacher',
      'doctor',
      'vigilante',
      'jester',
      'hexer',
      'monster',
    ],
    [],
    true,
  );
  table.game.bluffs = ['carpenter', 'judge', 'hunter'];
  await choose(table, 1, 2000, 3);
  await choose(table, 7, 3000, 3, undefined, 'fractured');
  await table.alarm(table.game.nightChoiceDeadline!);
  const steps = table.events.flatMap((e) =>
    e.kind === 'step' && e.step.kind === 'night-task' ? [e.step] : [],
  );
  const fields = (key: string) => steps.find((s) => s.task === key)?.fields;
  assert.equal(fields('hexer:s7')?.curse, 'fractured');
  assert.ok(fields('hexer:s7')?.fracturedRole);
  assert.ok(!table.game.players[2].curse);
  assert.ok(table.game.players[6].used && table.game.players[0].used);
  assert.ok(
    steps.findIndex((s) => s.task === 'hexer:s7') <
      steps.findIndex((s) => s.task === 'exorcist:s1'),
  );
  assert.ok(
    steps.findIndex((s) => s.task === 'exorcist:s1') <
      steps.findIndex((s) => s.task === 'teacher:s3'),
  );
  const mayor = fields('mayor:s2')!;
  assert.ok(table.game.bluffs.includes(String(mayor.mask)));
  assert.notEqual(mayor.good1, mayor.good2);
  for (const id of [mayor.good1, mayor.good2])
    assert.ok(
      table.game.players.some((p) => p.role === id && p.role !== 'mayor'),
    );
});

void test('the Succubus replaces a ghost vote at tally and the recorded vote earns the Juror win', async () => {
  const table = fixture(court);
  const g = table.game;
  g.players[5].alive = g.players[5].publicAlive = false;
  g.players[5].ghost = true;
  g.players[5].role = 'juror';
  g.hms!.juror = { s6: ['s5'] };
  g.hms!.succubus = { player: 's7', target: 's6', day: g.day };
  g.ballots = [];
  g.active = { id: 'a', by: 's1', target: 's8', threshold: 4, votes: {} };
  setPhase(g, 'voting', 1000, 30);
  for (let i = 1; i <= 7; i++)
    await table.act(seat(i), { action: 'vote', yes: i !== 6 }, 2000 + i);
  assert.equal(table.game.ballots[0].votes.s6, true);
  assert.deepEqual(table.game.ballots[0].spentGhosts, ['s6']);
  assert.equal(table.game.players[5].ghost, false);
  assert.doesNotMatch(
    JSON.stringify(seen(table, 6, 3000)),
    /Succubus:|votes become/,
  );
  await table.alarm(table.game.deadline!);
  await table.alarm(table.game.deadline!);
  assert.deepEqual(table.game.hms?.juror?.s6, ['s5', 's8']);
  assert.deepEqual(table.game.hms?.travelerWins, ['s6']);
});

void test('a Voodoo Doctor pass or a curse that does nothing never assigns a second role', async () => {
  for (const pass of [true, false]) {
    const table = night(
      [
        'doctor',
        'vigilante',
        'magistrate',
        'hunter',
        'bodydouble',
        'juror',
        'hexer',
        'monster',
      ],
      [],
      true,
    );
    const choice = seen(table, 7, 2000).nightChoice!;
    if (pass)
      await table.act(
        seat(7),
        {
          action: 'nightChoice',
          task: choice.task,
          round: choice.round,
          pass: true,
        },
        2000,
      );
    else {
      // The Juror was a Villager to the Voodoo Doctor when they chose.
      table.game.players[5].role = 'hunter';
      await choose(table, 7, 2000, 6, undefined, 'fractured');
      table.game.players[5].role = 'juror';
    }
    await table.alarm(table.game.nightChoiceDeadline!);
    assert.equal(!!table.game.players[6].used, !pass);
    assert.ok(!table.game.players[5].curse);
    assert.ok(!table.game.director?.pause);
    for (const e of table.events)
      if (
        e.kind === 'step' &&
        e.step.kind === 'night-task' &&
        e.step.task === 'hexer:s7'
      )
        assert.equal(e.step.fields.fracturedRole, undefined);
  }
});

void test('late nomination alarms give a leader a full review and a tie none', async () => {
  for (const tied of [true, false]) {
    const table = fixture(court);
    const g = table.game;
    if (tied) g.ballots.push({ ...g.ballots[0], id: 'b', target: 's5' });
    setPhase(g, 'nomination', 1000, 10);
    await table.alarm(90000);
    if (tied) assert.equal(table.game.phase, 'night');
    else assert.equal(seen(table, 5, 90000).deadline, 120000);
  }
});

void test('a Sinful Detective hears only the requested names while the private fact follows the redirect', async () => {
  const table = night([
    'detective',
    'bodydouble',
    'vigilante',
    'pastor',
    'magistrate',
    'juror',
    'banshee',
    'monster',
  ]);
  table.game.redHerring = 's1';
  await choose(table, 1, 2000, 8, 5);
  await choose(table, 2, 3000, 8);
  await choose(table, 8, 4000, 4);
  await table.alarm(table.game.nightChoiceDeadline!);
  const fact = table.record.facts.find((f) => f.ability === 'detective');
  assert.deepEqual(fact?.asked, ['s5', 's8']);
  assert.deepEqual(fact?.seats, ['s2', 's5']);
  assert.equal(fact?.answer, 'No');
  const text = table.game.messages.filter((m) => m.to === 's1').at(-1)!.text;
  assert.match(text, /Seat 8.*Seat 5.*No/);
  assert.doesNotMatch(text, /Seat 2|Body Double/);
});
