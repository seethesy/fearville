// Whole Lanterns games at a table the server runs: every night task,
// death, dawn and day's end comes from the table's own queue, the players
// send only what players send, and the same events replayed at a table a
// person runs come to the same game.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  automaticWinner,
  candidate,
  execute,
  nightChoiceTask,
} from '../lib/game/engine.ts';
import { pendingDeath } from '../lib/game/hms.ts';
import {
  carpenterGap,
  monsterFearOptions,
  seenVisitors,
} from '../lib/game/hof.ts';
import { clueOptions } from '../lib/game/storyteller/clues.ts';
import {
  ABANDON_AFTER_MS,
  propose,
  type DirectorState,
  type Proposal,
} from '../lib/game/storyteller/director.ts';
import { lanternsFixture, seatId } from '../lib/game/storyteller/fixture.ts';
import {
  neutralPick,
  NEUTRAL_POLICY,
  POLICY_VERSION,
  rankClues,
} from '../lib/game/storyteller/score.ts';
import { role, type Game } from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';
import { FakeTable, SEED, type TableEvent } from './director-table.ts';
import {
  EVIL,
  GOOD,
  outcome,
  play,
  replayByHand,
  seat,
  type PlayScript,
} from './director-play.ts';

const host = { id: 'host', host: true };
// Seat 1 organizes the table the server runs.
const organizer = { id: seatId(1), host: false };
const LENGTH = 60_000;
const WINDOW = 60_001;
const TEACHER = 'teacher:' + seatId(3);
const LIBRARIAN = 'hoflibrarian:' + seatId(1);
const DEALT = lanternsFixture().messages.length;

type StepEvent = Extract<TableEvent, { kind: 'step' }>;
const steps = (table: FakeTable) =>
  table.events.filter((e): e is StepEvent => e.kind === 'step');
const taskStep = (table: FakeTable, task: string, night = 1) =>
  steps(table).find(
    (e) =>
      e.step.kind === 'night-task' &&
      e.step.task === task &&
      e.before.night === night,
  )!;
const fieldsOf = (e: StepEvent) => ('fields' in e.step ? e.step.fields : {});
// Receipt keys without the round and with each death's own id blanked.
const keys = (table: FakeTable) =>
  table.record.receipts.map((r) =>
    r.key
      .split('/')
      .slice(1)
      .join('/')
      .replace(/death\/.+$/, 'death'),
  );
const told = (g: Game, n: number) =>
  g.messages
    .slice(DEALT)
    .filter((m) => m.to === seatId(n) && m.kind !== 'chat')
    .map((m) => m.text);
const player = (g: Game, n: number) =>
  g.players.find((p) => p.id === seatId(n))!;

// Two matches whose secrets make the first clue of the game differ. In
// each, the neutral pick for the Teacher is the clue the scorer ranks
// second, so a queue that only ever took neutral picks would be caught.
const OVERLAP = 'lanterns-114';
const DISJOINT = 'lanterns-154';

async function played(script: PlayScript, seed = SEED, options = {}) {
  const table = FakeTable.automatic(seed);
  await play(table, script, options);
  return table;
}
// The Teacher's ranking as the queue saw it, worked out again from the
// game before the step and the one fact delivered by then.
function teacherRanking(table: FakeTable, seed: string) {
  const step = taskStep(table, TEACHER);
  return rankClues({
    options: clueOptions(step.before, TEACHER),
    facts: table.record.facts.filter((f) => f.ability === 'hoflibrarian'),
    seed,
    recipientAlive: true,
  });
}

void test('the pinned scorer runs in the table’s queue: a different first clue reverses the Teacher’s', async () => {
  const [overlap, disjoint] = [
    await played(GOOD, OVERLAP),
    await played(GOOD, DISJOINT),
  ];
  const clue = (table: FakeTable, task: string) => {
    const f = fieldsOf(taskStep(table, task));
    return task === LIBRARIAN
      ? `${[f.target, f.target2]
          .map(String)
          .sort((a, b) => a.localeCompare(b))
          .join('+')}/${f.reveal}`
      : String(f.reveal);
  };
  // The same deal and the same Detective question; only the first clue
  // differs, by each match's secret.
  assert.equal(clue(overlap, LIBRARIAN), 's2+s6/watchman');
  assert.equal(clue(disjoint, LIBRARIAN), 's5+s6/detective');
  assert.equal(clue(overlap, TEACHER), 'watchman');
  assert.equal(clue(disjoint, TEACHER), 'jester');
  for (const [table, seed, first, second] of [
    [overlap, OVERLAP, '0.685', '0.495'],
    [disjoint, DISJOINT, '0.495', '0.475'],
  ] as const) {
    const r = teacherRanking(table, seed);
    const picked = `${TEACHER}/s2+s4/${clue(table, TEACHER)}`;
    // The best score won, and both options were truthful.
    assert.equal(r.selected, picked);
    assert.deepEqual(
      r.ranked.map((x) => x.score.toFixed(3)),
      [first, second],
    );
    assert.deepEqual(r.ranked.map((x) => x.id).sort(), [
      `${TEACHER}/s2+s4/jester`,
      `${TEACHER}/s2+s4/watchman`,
    ]);
    // Not the neutral pick: a queue stuck on neutral would have told the
    // Teacher the other clue.
    assert.notEqual(
      r.neutral,
      picked,
      'the Teacher’s clue was the neutral pick',
    );
    assert.equal(
      neutralPick(
        r.ranked.map((x) => x.id),
        seed,
        TEACHER,
      ),
      r.neutral,
      'the neutral pick is the seeded one',
    );
    assert.ok(table.record.receipts.every((x) => x.policy === POLICY_VERSION));
    assert.match(
      told(table.game, 3)[0],
      new RegExp(`is the ${clue(table, TEACHER)}\\.$`, 'i'),
    );
    // A person giving the same clues, with the same players, gets the
    // same game.
    assert.deepEqual(outcome(replayByHand(table.events)), outcome(table.game));
  }
  assert.notEqual(told(overlap.game, 3)[0], told(disjoint.game, 3)[0]);
});

void test('a scripted game the Good team wins: a tied vote executes nobody and the Jester survives', async () => {
  const table = await played(GOOD);
  const g = table.game;
  assert.equal(g.phase, 'ended');
  assert.equal(g.winner, 'Good · Travelers: none won');
  assert.equal(player(g, 4).alive, true);
  assert.equal(player(g, 8).alive, false);
  assert.deepEqual(keys(table), [
    'n1/minioninfo',
    'n1/demoninfo',
    'n1/succubus:s7',
    'n1/' + LIBRARIAN,
    'n1/' + TEACHER,
    'n1/carpenter:s6',
    'n1/detective:s5',
    'n1/dawn',
    'd1/day-end/1',
    'n2/monster:s8',
    'n2/succubus:s7',
    'n2/detective:s5',
    'n2/watchman:s2',
    'n2/deaths',
    'n2/death',
    'n2/dawn',
    'd2/day-end/1',
    'd2/death',
    'd2/day-end/2',
  ]);
  // Day 1: two nominees reached the votes needed with the same count, so
  // nobody led and the day ended once, with no execution.
  const review = steps(table).find(
    (e) => e.step.kind === 'day-end' && e.before.day === 1,
  )!;
  assert.deepEqual(
    review.before.ballots.map((b) => [b.target, b.count, b.threshold]),
    [
      [seatId(2), 4, 4],
      [seatId(6), 4, 4],
    ],
  );
  assert.deepEqual(candidate(review.before), {
    target: '',
    count: 4,
    tied: true,
  });
  // The second ballot closed on its timer with two seats silent.
  assert.equal(review.before.ballots[1].votes[seatId(7)], null);
  const night2 = taskStep(table, 'monster:s8', 2).before;
  assert.equal(night2.execution, '');
  assert.equal(night2.players.filter((p) => p.alive).length, 8);
  assert.deepEqual(outcome(replayByHand(table.events)), outcome(g));
});

void test('a scripted game the Evil team wins at dawn, with the Jester killed at night', async () => {
  const table = await played(EVIL);
  const g = table.game;
  assert.equal(g.phase, 'ended');
  assert.equal(g.winner, 'Evil · Travelers: none won');
  assert.equal(player(g, 4).alive, false);
  assert.deepEqual(
    g.players.filter((p) => p.alive).map((p) => p.id),
    [seatId(2), seatId(8)],
  );
  // The game ended at the fourth dawn, in the step that settled and
  // announced that night's death: the day it opened took no action.
  assert.equal(keys(table).at(-1), 'n4/dawn');
  assert.equal(g.night, 4);
  assert.deepEqual(g.dawnAnnouncement?.names, ['Seat 1']);
  assert.equal(g.deadline, null);
  assert.equal(g.nominees.length + g.ballots.length, 0);
  const dawn = steps(table).at(-1)!;
  assert.equal(dawn.before.phase, 'night');
  assert.equal(pendingDeath(dawn.before), null);
  assert.equal(automaticWinner(dawn.before), 'Evil');
  // Nobody can act in a day that never began, and nobody names a winner.
  await assert.rejects(
    table.act(seat(2), { action: 'nominate', target: seatId(8) }, 2_000_000),
    /Nominations are not open/,
  );
  await assert.rejects(
    table.act(host, { action: 'end', winner: 'good' }, 2_000_000),
    /runs itself/,
  );
  assert.equal(table.game.winner, 'Evil · Travelers: none won');
  assert.deepEqual(outcome(replayByHand(table.events)), outcome(g));
});

void test('a nomination and a finished vote reset the day’s timers as at any table', async () => {
  const table = FakeTable.automatic();
  const until = (stop: (g: Game) => boolean, from?: number) =>
    play(table, GOOD, { until: (t) => stop(t.game), from });
  const byHand = () => replayByHand(table.events);
  const clocks = (g: Game) => ({
    phase: g.phase,
    deadline: g.deadline,
    remaining: g.remaining,
    nominationRemaining: g.nominationRemaining,
  });
  let now = await until((g) => g.phase === 'defense');
  // Nominated one second into nominations: the rest is saved and Defense
  // runs its own time.
  assert.equal(table.game.deadline, now + LENGTH);
  assert.equal(table.game.nominationRemaining, 59);
  assert.deepEqual(clocks(byHand()), clocks(table.game));
  now = await until((g) => g.phase === 'voting', now);
  assert.equal(table.game.deadline, now + LENGTH);
  // Every eligible seat votes: the ballot closes at once and nominations
  // open again at their full time.
  now = await until((g) => g.ballots.length === 1, now);
  assert.equal(table.game.phase, 'nomination');
  assert.equal(table.game.deadline, now + LENGTH);
  assert.equal(table.game.nominationRemaining, 60);
  assert.deepEqual(clocks(byHand()), clocks(table.game));
  // The second ballot has silent seats, so it runs to its timer.
  now = await until((g) => g.phase === 'voting', now);
  const closes = table.game.deadline!;
  now = await until((g) => g.ballots.length === 2, now);
  assert.equal(now, closes);
  assert.equal(table.game.deadline, closes + LENGTH);
  assert.deepEqual(clocks(byHand()), clocks(table.game));
});

void test('a Monster’s kill frightens only one of the victim’s living neighbors; a kill that fails frightens nobody', async () => {
  const fearSteps = (table: FakeTable) =>
    steps(table).filter(
      (e) =>
        e.step.kind === 'death' && pendingDeath(e.before)?.by === 'monster',
    );
  let checked = 0;
  for (const table of [await played(EVIL), await played(GOOD)])
    for (const e of fearSteps(table)) {
      const death = pendingDeath(e.before)!;
      const victim = e.before.players.find((p) => p.id === death.player)!;
      const near = monsterFearOptions(e.before, victim, death).map((p) => p.id);
      assert.ok(near.length);
      assert.ok(near.includes(String(fieldsOf(e).monsterFear)));
      assert.ok(
        near.every((id) => e.before.players.find((p) => p.id === id)!.alive),
      );
      checked++;
    }
  assert.equal(checked, 4);

  // Where nothing is scored, the Monster kills seat 1 and its own seat is the
  // one frightened, so on the third night its ability does not work.
  const script: PlayScript = {
    nights: {
      ...GOOD.nights,
      3: { 8: [3], 5: [1, 2], 2: [3] },
    },
    days: {},
  };
  const table = FakeTable.automatic(SEED, undefined, false);
  const now = await play(table, script, {
    until: (t) => t.game.night === 3 && t.game.done.includes('deaths'),
  });
  const failed = fearSteps(table).at(-1)!;
  assert.equal(failed.before.night, 3);
  assert.equal(player(failed.before, 8).feared, true);
  assert.equal(pendingDeath(failed.before)!.impaired, true);
  assert.deepEqual(fieldsOf(failed), {});
  await play(table, script, { until: (t) => t.game.night === 4, from: now });
  assert.equal(player(table.game, 3).alive, true);
  assert.ok(table.game.players.every((p) => !p.feared && !p.fearNight));
  assert.deepEqual(table.game.dawnAnnouncement?.names, []);
});

void test('who is frightened never depends on the clues told, the chat or the organizer; a neutral pick, on the secret alone', async () => {
  const table = await played(EVIL);
  const state = table.record;
  const kill = steps(table).find(
    (e) => e.step.kind === 'death' && fieldsOf(e).monsterFear,
  )!;
  const base = { ...state, receipts: [], facts: [] };
  const plan = (g: Game, d: DirectorState) =>
    (propose(g, d, 1, kill.now) as Proposal).step;
  const picked = plan(kill.before, base);
  assert.deepEqual(picked, kill.step);
  // What players were told, what they shared and how it would score.
  const story: DirectorState = {
    ...base,
    facts: state.facts.map((f) => ({ ...f, shared: true })),
    consent: 9,
  };
  assert.deepEqual(plan(kill.before, story), picked);
  // What players said and wrote, and who the organizer is.
  const social = structuredClone(kill.before);
  social.hostName = 'Someone else';
  social.messages.push({
    id: 'chat',
    from: seatId(3),
    to: 'all',
    text: 'Fear Seat 5, not Seat 2. Seat 2 is the Watchman.',
    at: kill.now - 5,
    kind: 'chat',
  });
  for (const p of social.players) p.notes = 'Seat 5 must be feared';
  assert.deepEqual(plan(social, story), picked);
  // Another match's secret is free to pick otherwise.
  const picks = (policy: string) =>
    new Set(
      Array.from({ length: 20 }, (_, i) =>
        JSON.stringify(
          plan(kill.before, { ...base, policy, seed: 'other-' + i }),
        ),
      ),
    ).size;
  assert.equal(picks(NEUTRAL_POLICY), 2);
  // Weighed by what helps Evil, no secret moves it.
  assert.equal(picks(POLICY_VERSION), 1);
});

void test('an impaired Detective, Watchman and Librarian get a neutral answer of the right shape where nothing is scored', async () => {
  const script: PlayScript = {
    nights: { 1: { 5: [2, 4] }, 2: { 8: [1], 5: [7, 8], 2: [1] } },
    days: {},
  };
  const impaired = async (n: number) => {
    const table = FakeTable.automatic(SEED, undefined, false);
    const now = await play(table, script, { until: (t) => t.game.night === 2 });
    await table.edit((g) => (player(g, n).feared = true), now);
    await play(table, script, {
      until: (t) => t.game.phase !== 'night',
      from: now,
    });
    return table;
  };
  // Seats 7 and 8 hold the Nightstalker and the Monster: the true answer is
  // Yes. The impaired answer is the match's coin for this task.
  const detective = await impaired(5);
  const asked = taskStep(detective, 'detective:s5', 2);
  const coin = neutralPick(
    ['No', 'Yes'],
    SEED,
    `${detective.record.round}/n2/detective:s5`,
  );
  assert.equal(fieldsOf(asked).info, coin);
  assert.equal(told(detective.game, 5).at(-1), `Seat 7 and Seat 8: ${coin}.`);
  const fact = detective.record.facts.find(
    (f) => f.ability === 'detective' && f.night === 2,
  )!;
  assert.deepEqual([fact.sound, fact.answer], [false, coin]);
  const coins = new Set(
    Array.from({ length: 20 }, (_, i) =>
      neutralPick(['No', 'Yes'], 'coin-' + i, 'n2/detective:s5'),
    ),
  );
  assert.equal(coins.size, 2);

  // The impaired lookout is told what happened or one other living seat.
  const watchman = await impaired(2);
  const watched = taskStep(watchman, 'watchman:s2', 2);
  const info = fieldsOf(watched).info;
  assert.ok(info === undefined || /^Seat [3-8]$/.test(String(info)));
  assert.match(told(watchman.game, 2).at(-1)!, /^Visitors to Seat 1 tonight: /);

  // An impaired Librarian is told a clue of the usual shape, two other seats
  // and a Villager role, picked among every such clue by the secret alone,
  // whether or not it is true. The record keeps it as unsound.
  const table = FakeTable.automatic(SEED, undefined, false);
  await table.act(
    seat(5),
    {
      action: 'nightChoice',
      task: 'detective:s5',
      round: nightChoiceTask(table.game, seatId(5))!.round,
      target: seatId(2),
      target2: seatId(4),
    },
    10,
  );
  await table.edit((g) => (player(g, 1).feared = true), 20);
  await table.alarm(WINDOW);
  assert.equal(table.game.director?.pause, undefined);
  const clue = taskStep(table, 'hoflibrarian:s1', 1);
  const { target, target2, reveal } = fieldsOf(clue) as Record<string, string>;
  assert.ok(
    target !== seatId(1) && target2 !== seatId(1) && target !== target2,
  );
  assert.equal(role(reveal)?.team, 'townsfolk');
  assert.deepEqual(
    table.record.facts
      .filter((f) => f.ability === 'hoflibrarian')
      .map((f) => f.sound),
    [false],
  );
  assert.equal(told(table.game, 1).length, 1);
});

void test('fast choices, repeated alarms and resent commands skip no window and repeat nothing', async () => {
  const [clean, noisy] = [
    await played(EVIL),
    await played(EVIL, SEED, { alarms: 3, resend: true }),
  ];
  assert.deepEqual(outcome(noisy.game), outcome(clean.game));
  assert.deepEqual(keys(noisy), keys(clean));
  assert.equal(new Set(noisy.record.receipts.map((r) => r.key)).size, 36);
  assert.equal(noisy.record.receipts.length, 36);
  // One clue each, one answer per question, one announcement per dawn.
  assert.equal(told(noisy.game, 1).length, 1);
  assert.equal(told(noisy.game, 3).length, 1);
  assert.equal(told(noisy.game, 5).length, 3);
  for (const day of [1, 2, 3])
    assert.equal(
      noisy.game.log.filter((l) => l.text === `Discovery · Day ${day}`).length,
      1,
    );
  assert.equal(noisy.game.log.filter((l) => / died \(/.test(l.text)).length, 6);
  for (const table of [clean, noisy]) {
    for (const e of steps(table)) {
      // Every choice was in within two seconds, and still no night step
      // came before its window had run out.
      if (e.before.phase === 'night')
        assert.ok(e.now >= e.before.nightChoiceDeadline!, e.step.kind);
    }
    // The first dawn waited one more window for the introductions.
    const dawn = steps(table).find((e) => e.step.kind === 'dawn')!;
    assert.equal(dawn.now, WINDOW + LENGTH);
  }
});

void test('with every device closed the alarm alone carries the game, and stops where a player must choose', async () => {
  const table = FakeTable.automatic();
  // Nobody ever opens the app: the first night stops for the Detective.
  await play(table, { nights: {}, days: {} });
  assert.equal(table.game.night, 1);
  assert.equal(table.game.director?.pause?.reason, 'choice');
  assert.equal(table.record.receipts.length, 0);
  // With the first night's choice in, the alarms alone bring the dawn, a
  // day with no nomination and the second night, where four seats owe a
  // choice.
  const next = FakeTable.automatic();
  await play(next, { nights: { 1: { 5: [2, 4] }, 2: { 7: [] } }, days: {} });
  assert.equal(next.events.filter((e) => e.kind === 'act').length, 1);
  assert.deepEqual(keys(next).slice(-2), ['n1/dawn', 'd1/day-end/1']);
  assert.equal(next.game.night, 2);
  assert.deepEqual(Object.keys(next.game.director!.pause!.windows!).sort(), [
    'detective:s5',
    'monster:s8',
    'succubus:s7',
    'watchman:s2',
  ]);
  assert.equal(next.game.players.filter((p) => p.alive).length, 8);
});

void test('the Watchman, the Carpenter, a running Nightstalker and the introductions get what the engine computes', async () => {
  const table = FakeTable.automatic();
  let now = await play(table, EVIL, { until: (t) => t.game.done.length > 0 });
  // The glimpse of a Nightstalker in a running game lasts the ordinary window,
  // even with every choice in after one second.
  const glimpse = (g: Game, at: number) => {
    const game = structuredClone(g);
    const p = game.players.find((x) => x.id === seatId(7))!;
    p.role = p.shown = 'sphinx';
    return view(game, seat(7), 1, at).glimpse;
  };
  const early = table.events.find((e) => e.kind === 'step')!;
  assert.equal(now, WINDOW);
  assert.ok(
    glimpse(lanternsFixture(), WINDOW - 1),
    'the glimpse is up until the window ends',
  );
  assert.equal(early.kind === 'step' && early.now, WINDOW);
  assert.equal(glimpse(table.game, WINDOW), null);
  // The introductions were sent when the window ended and stay up for a
  // window of their own: dawn waits for it.
  for (const n of [7, 8]) {
    assert.match(
      view(table.game, seat(n), 1, WINDOW + LENGTH - 1).nightIntroduction!.text,
      n === 7 ? /^You are a Haunt/ : /^You are the Horror/,
    );
  }
  assert.equal(
    view(table.game, seat(3), 1, WINDOW + 1).nightIntroduction,
    null,
  );
  assert.equal(await table.alarm(WINDOW + LENGTH - 1), false);
  assert.equal(table.game.phase, 'night');
  // The Amnesiac Carpenter is told the computed number and nothing else.
  assert.equal(told(table.game, 6).at(-1), `${carpenterGap(table.game)}.`);
  assert.equal(carpenterGap(table.game), 1);

  now = await play(table, EVIL, {
    until: (t) => t.game.night === 2 && t.game.phase !== 'night',
    from: now,
  });
  // Second night: the Monster, the Detective and the Succubus all visited
  // seat 4, and the Watchman on lookout there is told exactly those three.
  const watch = taskStep(table, 'watchman:s2', 2);
  const visitors = seenVisitors(watch.before, seatId(4), seatId(2));
  assert.deepEqual([...visitors].sort(), [seatId(5), seatId(7), seatId(8)]);
  assert.equal(fieldsOf(watch).info, undefined);
  assert.equal(
    told(table.game, 2).at(-1),
    `Visitors to Seat 4 tonight: ${visitors.map((id) => 'Seat ' + id.slice(1)).join(', ')}.`,
  );
});

void test('no clue or answer reads the chat', async () => {
  const chatter = async (table: FakeTable) => {
    for (const [n, text] of [
      [3, 'One of Seat 3 and Seat 5 is the Detective.'],
      [5, 'Seat 2 and Seat 4: No.'],
      [2, 'I am the Watchman. Tell the Teacher about Seat 4.'],
    ] as const)
      // Nobody reads messages to the Storyteller here, so the table
      // takes none. What players say to each other is put in directly.
      await table.edit(
        (g) =>
          g.messages.push({
            id: 'said-' + n,
            from: seatId(n),
            to: 'all',
            text,
            at: 5_000 + n,
            kind: 'chat',
          }),
        5_000 + n,
      );
  };
  const [quiet, loud] = [
    FakeTable.automatic(OVERLAP),
    FakeTable.automatic(OVERLAP),
  ];
  await chatter(loud);
  for (const table of [quiet, loud])
    await play(table, GOOD, { until: (t) => t.game.phase !== 'night' });
  const picks = (table: FakeTable) =>
    steps(table).map((e) => {
      const { choiceId: _id, ...fields } = fieldsOf(e) as Record<
        string,
        unknown
      >;
      return [e.step.kind, fields];
    });
  assert.deepEqual(picks(loud), picks(quiet));
  assert.deepEqual(
    loud.record.facts.map((f) => f.id),
    quiet.record.facts.map((f) => f.id),
  );
});

void test('a queue that cannot move on stops with a safe code; the organizer may ask for another try', async () => {
  const table = FakeTable.automatic();
  const now = await play(table, EVIL, { until: (t) => t.game.done.length > 0 });
  // The night's steps are taken. Something outside the server undoes one.
  await table.edit((g) => g.done.pop(), now + 1);
  await table.alarm(now + 2);
  const stop = table.game.director!.pause!;
  assert.deepEqual([stop.reason, stop.code], ['integrity', 'no-progress']);
  const receipts = table.record.receipts.length;
  const sent = table.game.messages.length;
  // Players see a wait. The organizer alone is told a retry is possible.
  for (const n of [2, 5, 8])
    assert.deepEqual(view(table.game, seat(n), 1, now + 3).automatic, {
      waiting: true,
      reopen: false,
      exit: false,
      retry: false,
    });
  assert.equal(view(table.game, organizer, 1, now + 3).automatic?.retry, true);
  // Another seat cannot ask, and a Storyteller's credential opens nothing.
  await assert.rejects(
    table.act(seat(5), { action: 'directorRetry' }, now + 4),
    /Only the table’s organizer/,
  );
  await assert.rejects(
    table.act(host, { action: 'directorRetry' }, now + 4),
    /runs itself/,
  );
  // The request carries no state: anything sent with it is ignored, and
  // the server checks the committed game again. It is still stuck, so it
  // stops again under a new id, having repeated nothing.
  await table.act(
    organizer,
    {
      action: 'directorRetry',
      game: { done: [] },
      director: { receipts: [] },
      revision: 1,
    },
    now + 5,
  );
  const again = table.game.director!.pause!;
  assert.deepEqual([again.reason, again.code], ['integrity', 'no-progress']);
  assert.notEqual(again.id, stop.id);
  assert.equal(table.record.receipts.length, receipts);
  assert.equal(table.game.messages.length, sent);
  // Once the game is whole again, the same request lets it go on.
  await table.edit((g) => g.done.push('detective:s5'), now + 6);
  await table.act(organizer, { action: 'directorRetry' }, now + 7);
  assert.equal(table.game.director?.pause, undefined);
  await assert.rejects(
    table.act(organizer, { action: 'directorRetry' }, now + 8),
    /nothing to try again/,
  );
  await table.alarm(WINDOW + LENGTH);
  assert.equal(table.game.phase, 'discovery');
});

void test('after a reload the organizer’s retry continues from the committed game; a sealed game stays sealed', async () => {
  const table = FakeTable.automatic();
  const now = await play(table, GOOD, { until: (t) => t.game.day === 1 });
  // An administrator's revision replaces the game: the server stops.
  table.reload(structuredClone(table.game));
  await table.alarm(now + 1);
  assert.equal(table.game.director?.pause?.code, 'state-replaced');
  const before = keys(table);
  await table.act(organizer, { action: 'directorRetry' }, now + 2);
  assert.equal(table.game.director?.pause, undefined);
  await play(table, GOOD, { from: now + 2 });
  assert.equal(table.game.winner, 'Good · Travelers: none won');
  assert.deepEqual(keys(table).slice(0, before.length), before);
  assert.equal(new Set(keys(table)).size, keys(table).length);

  // Without the server's own state the game cannot be restored: sealed,
  // and no retry opens it.
  const sealed = FakeTable.automatic();
  delete sealed.meta.director;
  await sealed.alarm(WINDOW);
  assert.equal(sealed.game.director?.pause?.reason, 'sealed');
  assert.equal(view(sealed.game, organizer, 1, WINDOW).automatic?.retry, false);
  await assert.rejects(
    sealed.act(organizer, { action: 'directorRetry' }, WINDOW + 1),
    /nothing to try again/,
  );
  assert.equal(sealed.game.director?.pause?.reason, 'sealed');
  assert.equal(sealed.game.done.length, 0);
});

void test('a stop nobody ends is abandoned after its bound: back to the lobby with no result', async () => {
  for (const kind of ['sealed', 'choice'] as const) {
    const table = FakeTable.automatic();
    if (kind === 'sealed') delete table.meta.director;
    await table.alarm(WINDOW);
    const stop = table.game.director!.pause!;
    assert.equal(stop.reason, kind);
    const bound = stop.at + ABANDON_AFTER_MS;
    if (kind === 'choice') await table.alarm(WINDOW + LENGTH);
    assert.equal(table.wake(WINDOW + LENGTH + 1), bound);
    // Until then nothing happens, however often the alarm rings.
    const commits = table.commits.length;
    for (const at of [WINDOW + 2 * LENGTH, bound - 1])
      assert.equal(await table.alarm(at), false);
    assert.equal(table.commits.length, commits);
    assert.equal(table.game.phase, 'night');

    await table.alarm(bound);
    const g = table.game;
    assert.equal(g.phase, 'lobby');
    assert.equal(g.director, undefined);
    assert.equal(table.meta.director, undefined);
    // Nothing of the game is kept: no winner, no recap, no roles.
    assert.equal(g.winner, '');
    assert.deepEqual(g.recaps ?? [], []);
    assert.equal(g.sessionNumber, 1);
    assert.equal(g.players.length, 8);
    assert.ok(g.players.every((p) => !p.role && !p.curse && p.alive));
    assert.match(g.messages.at(-1)!.text, /Nobody won/);
    assert.equal(g.messages.length, 1);
    // The lobby is an ordinary one, and the server leaves it alone.
    assert.equal(view(g, seat(1), 1, bound).automatic, null);
    assert.equal(await table.alarm(bound + 1), false);
    assert.equal(table.wake(bound + 1), null);
  }
});

void test('a server step is the Storyteller’s command without the Storyteller: same refusals, no override', () => {
  // At a table a person runs, the commands the replay sends are refused
  // in exactly the places a server step is.
  const g = lanternsFixture();
  assert.throws(
    () => execute(g, host, { action: 'dawn' }, WINDOW),
    /Night tasks remain/,
  );
  assert.throws(
    () => execute(g, host, { action: 'finishDay' }, WINDOW),
    /Wait for the execution review/,
  );
});
