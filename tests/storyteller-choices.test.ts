// Automatic play never chooses for a seat. These tests follow a missing
// night choice from the moment its timer ends: the stop, the private new
// window, replies on time and late, more time on request and the way out
// the organizer is told about.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  execute,
  nextDeadline,
  nightChoiceTask,
  tick,
} from '../lib/game/engine.ts';
import { nightChoicesReady } from '../lib/game/hms.ts';
import {
  ABANDON_AFTER_MS,
  directorTurn,
  missingChoices,
  obligation,
} from '../lib/game/storyteller/director.ts';
import {
  lanternsFixture,
  organizedLanterns,
  seatId,
} from '../lib/game/storyteller/fixture.ts';
import { newGame, newPlayer } from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';
import { FakeTable } from './director-table.ts';
import { fillRequiredPicks } from './setup-picks.ts';

const host = { id: 'host', host: true };
const seat = (n: number) => ({ id: seatId(n), host: false });
const LENGTH = 60_000;
const WINDOW = 60_001;
const DETECTIVE = 'detective:' + seatId(5);
const MONSTER = 'monster:' + seatId(8);
const WATCHMAN = 'watchman:' + seatId(2);
const SUCCUBUS = 'succubus:' + seatId(7);
const OWED: Record<number, string> = { 2: WATCHMAN, 5: DETECTIVE, 8: MONSTER };
const DEALT = lanternsFixture().messages.length;

const pause = (table: FakeTable) => table.game.director?.pause;
const sent = (table: FakeTable, key: string) => table.game.nightChoices?.[key];
const windowOf = (table: FakeTable, key: string) =>
  pause(table)?.windows?.[key];
const seen = (table: FakeTable, n: number, now: number) =>
  view(table.game, seat(n), table.meta.version, now);
// Seat 1, the Librarian, organizes the table and owes no choice.
const organizer = (table: FakeTable, now: number) =>
  view(table.game, seat(1), table.meta.version, now);

// A seat's reply to the choice it is shown now, or to an earlier `round`.
function reply(
  table: FakeTable,
  n: number,
  fields: Record<string, unknown>,
  now: number,
  round?: string,
) {
  // Once the task is resolved the seat is shown nothing to answer.
  const task = nightChoiceTask(table.game, seatId(n));
  return table.act(
    seat(n),
    {
      action: 'nightChoice',
      task: task?.key ?? OWED[n],
      round: round ?? task?.round ?? '',
      ...fields,
    },
    now,
  );
}
const pair = (a: number, b: number) => ({
  target: seatId(a),
  target2: seatId(b),
});
const reopen = (table: FakeTable, n: number, now: number) =>
  table.act(n ? seat(n) : host, { action: 'reopenChoice' }, now);

// The second night of a game nobody was nominated in. The Succubus has
// answered at once and three seats still owe a choice: the Monster, the
// Detective and the Watchman.
async function secondNight() {
  const table = FakeTable.automatic();
  await reply(table, 5, pair(2, 4), 10);
  // Only alarms from here: the night's steps, dawn, the day's timers and
  // the day's end.
  let now = 10;
  for (let i = 0; i < 12 && table.game.night < 2; i++) {
    const due = [table.wake(now), nextDeadline(table.game, now)].filter(
      (t): t is number => t !== null,
    );
    now = Math.max(now, Math.min(...due));
    await table.alarm(now);
  }
  assert.equal(table.game.night, 2);
  assert.equal(table.game.phase, 'night');
  const opened = table.game.nightChoiceDeadline! - LENGTH;
  await reply(table, 7, { target: seatId(4) }, opened + 1);
  return { table, opened };
}

void test('an unanswered choice stops the night before any step; only its owner is asked again', async () => {
  const table = FakeTable.automatic();
  assert.equal(table.wake(10), WINDOW);
  await table.alarm(WINDOW);
  // Nothing was resolved and nothing was chosen for the Detective.
  assert.equal(table.director!.receipts.length, 0);
  assert.equal(table.game.done.length, 0);
  assert.equal(table.game.messages.length, DEALT);
  assert.equal(sent(table, DETECTIVE), undefined);
  const stop = pause(table)!;
  assert.equal(stop.reason, 'choice');
  assert.equal(stop.code, 'choice-missing');
  assert.deepEqual(Object.keys(stop.windows!), [DETECTIVE]);
  const window = stop.windows![DETECTIVE];
  assert.equal(window.deadline, WINDOW + LENGTH);
  assert.notEqual(window.id, stop.id);
  assert.notEqual(window.id, table.game.nightChoiceRound);

  const now = WINDOW + 5;
  // The owner is shown the same choice again, as a new round with its own
  // clock.
  const mine = seen(table, 5, now);
  assert.equal(mine.nightChoice?.task, DETECTIVE);
  assert.equal(mine.nightChoice?.round, window.id);
  assert.equal(mine.nightChoice?.deadline, window.deadline);
  assert.equal(mine.nightChoice?.choice, null);
  assert.equal(mine.nightChoiceDeadline, window.deadline);
  assert.deepEqual(mine.automatic, {
    waiting: true,
    reopen: false,
    exit: false,
    retry: false,
  });
  // Everyone else gets one fixed line: a wait, with nothing on who, which
  // role, how many or why. Their clock still shows the ordinary window.
  for (const n of [1, 2, 3, 4, 6, 7, 8]) {
    const theirs = seen(table, n, now);
    assert.equal(theirs.nightChoice, null);
    assert.equal(theirs.nightChoiceDeadline, WINDOW);
    assert.deepEqual(theirs.automatic, {
      waiting: true,
      reopen: false,
      exit: false,
      retry: false,
    });
    const text = JSON.stringify(theirs);
    for (const hidden of [
      stop.id,
      window.id,
      stop.code,
      String(window.deadline),
      '"windows"',
      '"lapsed"',
    ])
      assert.ok(!text.includes(hidden), `seat ${n} sees ${hidden}`);
  }
  // A stop for any other reason reads the same to them.
  const other = structuredClone(table.game);
  other.director!.pause = {
    id: 'x',
    reason: 'integrity',
    code: 'no-progress',
    at: now,
  };
  assert.deepEqual(
    view(other, seat(3), table.meta.version, now).automatic,
    seen(table, 3, now).automatic,
  );
  // The organizer is told nothing yet, and never which window is whose.
  const theirs = organizer(table, now);
  assert.deepEqual(theirs.automatic, {
    waiting: true,
    reopen: false,
    exit: false,
    retry: false,
  });
  assert.equal(theirs.nightChoiceDeadline, WINDOW);
  for (const hidden of [stop.id, window.id, String(window.deadline)])
    assert.ok(!JSON.stringify(theirs).includes(hidden));
});

void test('only the missing seat can answer its new window, and only with that window’s round', async () => {
  const table = FakeTable.automatic();
  const first = nightChoiceTask(table.game, seatId(5))!.round;
  await table.alarm(WINDOW);
  const window = windowOf(table, DETECTIVE)!;
  const now = WINDOW + 1_000;
  // A reply held back from the ordinary window names the old round.
  await assert.rejects(
    reply(table, 5, pair(2, 4), now, first),
    /no longer available/,
  );
  // Another seat cannot answer for the Detective, whatever it quotes.
  for (const n of [3, 8])
    await assert.rejects(
      table.act(
        seat(n),
        {
          action: 'nightChoice',
          task: DETECTIVE,
          round: window.id,
          ...pair(1, 2),
        },
        now,
      ),
      /no longer available/,
    );
  await assert.rejects(
    table.act(
      host,
      {
        action: 'nightChoice',
        task: DETECTIVE,
        round: window.id,
        ...pair(1, 2),
      },
      now,
    ),
    /runs itself/,
  );
  assert.equal(sent(table, DETECTIVE), undefined);
  assert.equal(table.director!.receipts.length, 0);
  // The owner's reply is kept field for field and the night goes on once.
  await reply(table, 5, pair(4, 2), now);
  const kept = sent(table, DETECTIVE)!;
  assert.deepEqual(
    [kept.target, kept.target2, kept.pass],
    [seatId(4), seatId(2), undefined],
  );
  assert.equal(pause(table), undefined);
  assert.deepEqual(
    table.director!.receipts.map((r) => r.key.split('/').at(-1)),
    [
      'minioninfo',
      'demoninfo',
      SUCCUBUS,
      'hoflibrarian:' + seatId(1),
      'teacher:' + seatId(3),
      'carpenter:' + seatId(6),
      DETECTIVE,
    ],
  );
  const told = table.game.messages.length;
  // The same reply again, a stale one and more alarms change nothing.
  await assert.rejects(reply(table, 5, pair(4, 2), now + 1, window.id));
  await table.alarm(now + 2);
  await table.alarm(window.deadline + 1);
  assert.equal(table.director!.receipts.length, 7);
  assert.equal(table.game.messages.length, told);
  assert.equal(seen(table, 5, now + 3).automatic?.waiting, false);
});

void test('choices already sent survive two seats missing theirs, a restart and each late reply', async () => {
  const { table, opened } = await secondNight();
  const before = table.director!.receipts.length;
  const ordinary = nightChoiceTask(table.game, seatId(5))!.round;
  // The Watchman answers in time. The Detective and the Monster do not.
  await reply(table, 2, { target: seatId(5) }, opened + 1_000);
  const watch = structuredClone(sent(table, WATCHMAN)!);
  const expiry = opened + LENGTH;
  assert.equal(table.wake(opened + 2_000), expiry);
  await table.alarm(expiry);
  const stop = pause(table)!;
  assert.deepEqual(Object.keys(stop.windows!).sort(), [DETECTIVE, MONSTER]);
  assert.notEqual(stop.windows![DETECTIVE].id, stop.windows![MONSTER].id);
  assert.deepEqual(
    missingChoices(table.game).map((t) => t.key),
    [MONSTER, DETECTIVE],
  );
  assert.deepEqual(sent(table, WATCHMAN)!, watch);
  assert.equal(table.director!.receipts.length, before);
  // The seat that answered has no new window and cannot change its mind.
  assert.equal(seen(table, 2, expiry + 1).nightChoice, null);
  await assert.rejects(
    reply(table, 2, { target: seatId(3) }, expiry + 1),
    /time for this choice has ended/,
  );

  // The table object is evicted and every phone reconnects.
  const woken = table.evicted();
  assert.deepEqual(woken.game.director, table.game.director);
  assert.deepEqual(woken.game.nightChoices, table.game.nightChoices);
  assert.equal(
    seen(woken, 5, expiry + 2).nightChoice?.round,
    stop.windows![DETECTIVE].id,
  );
  assert.equal(
    seen(woken, 8, expiry + 2).nightChoice?.round,
    stop.windows![MONSTER].id,
  );
  // A late reply to the ordinary window is refused; one seat cannot use
  // the other's window.
  await assert.rejects(reply(woken, 5, pair(1, 3), expiry + 3, ordinary));
  await assert.rejects(
    reply(woken, 5, pair(1, 3), expiry + 3, stop.windows![MONSTER].id),
  );

  // The Detective replies. The stop gets a new id and still stands: the
  // Monster is missing, so nothing has been resolved.
  await reply(woken, 5, pair(1, 3), expiry + 4);
  const second = pause(woken)!;
  assert.notEqual(second.id, stop.id);
  assert.deepEqual(Object.keys(second.windows!), [MONSTER]);
  assert.equal(second.windows![MONSTER].id, stop.windows![MONSTER].id);
  assert.equal(woken.director!.receipts.length, before);
  assert.deepEqual(sent(woken, WATCHMAN)!, watch);
  assert.equal(sent(woken, DETECTIVE)!.target, seatId(1));

  // The last reply ends the stop and the queue runs each task once.
  await reply(woken, 8, { target: seatId(1) }, expiry + 5);
  assert.equal(pause(woken), undefined);
  const keys = woken
    .director!.receipts.slice(before)
    .map((r) => r.key.split('/').slice(-2).join('/'));
  assert.deepEqual(keys.slice(0, 4), [
    'n2/' + MONSTER,
    'n2/' + SUCCUBUS,
    'n2/' + DETECTIVE,
    'n2/' + WATCHMAN,
  ]);
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual(sent(woken, WATCHMAN)!, watch);
  const receipts = woken.director!.receipts.length;
  await assert.rejects(reply(woken, 8, { target: seatId(3) }, expiry + 6));
  await woken.alarm(expiry + 7);
  await woken.alarm(expiry + LENGTH + 7);
  assert.equal(woken.director!.receipts.length, receipts);
});

void test('a reply at the deadline fails; the owner alone may open the choice again', async () => {
  const table = FakeTable.automatic();
  await table.alarm(WINDOW);
  const first = structuredClone(pause(table)!);
  const window = first.windows![DETECTIVE];
  // One millisecond early counts.
  const early = table.evicted();
  await reply(early, 5, pair(2, 4), window.deadline - 1);
  assert.equal(pause(early), undefined);
  // At the deadline it does not, and more time cannot be asked for early.
  await assert.rejects(
    reopen(table, 5, window.deadline - 1),
    /no choice to open again/,
  );
  await assert.rejects(
    reply(table, 5, pair(2, 4), window.deadline),
    /time for this choice has ended/,
  );
  assert.equal(sent(table, DETECTIVE), undefined);

  // The window ran out: one wake notes it, then the server stays still.
  assert.equal(table.wake(window.deadline - 1), window.deadline);
  assert.equal(organizer(table, window.deadline).automatic?.exit, false);
  await table.alarm(window.deadline);
  assert.equal(pause(table)!.lapsed, true);
  assert.equal(pause(table)!.id, first.id);
  // Its only wake left is the bound on how long a stop may stand.
  assert.equal(table.wake(window.deadline + 1), first.at + ABANDON_AFTER_MS);
  const commits = table.commits.length;
  for (const later of [1, LENGTH, 10 * LENGTH])
    assert.equal(await table.alarm(window.deadline + later), false);
  assert.equal(table.commits.length, commits);
  // Nothing was picked and nothing was passed for the seat.
  assert.equal(sent(table, DETECTIVE), undefined);
  assert.equal(table.director!.receipts.length, 0);
  assert.equal(obligation(table.game, window.deadline + LENGTH).kind, 'wait');

  // The organizer gets one flag. The owner gets the way to ask again.
  const after = window.deadline + 5_000;
  assert.deepEqual(organizer(table, after).automatic, {
    waiting: true,
    reopen: false,
    exit: true,
    retry: false,
  });
  assert.deepEqual(seen(table, 5, after).automatic, {
    waiting: true,
    reopen: true,
    exit: false,
    retry: false,
  });
  assert.equal(seen(table, 5, after).nightChoice, null);
  for (const n of [2, 3, 4, 6, 7, 8])
    assert.deepEqual(seen(table, n, after).automatic, {
      waiting: true,
      reopen: false,
      exit: false,
      retry: false,
    });
  // Only the missing seat may ask.
  for (const n of [0, 2, 8])
    await assert.rejects(
      reopen(table, n, after),
      n ? /no choice to open again/ : /runs itself/,
    );
  assert.deepEqual(pause(table), { ...first, lapsed: true });

  await reopen(table, 5, after);
  const next = pause(table)!;
  // A new stop id, a new window id, a full new window and no way out.
  assert.notEqual(next.id, first.id);
  assert.equal(next.lapsed, undefined);
  assert.notEqual(next.windows![DETECTIVE].id, window.id);
  assert.equal(next.windows![DETECTIVE].deadline, after + LENGTH);
  assert.equal(organizer(table, after + 1).automatic?.exit, false);
  assert.equal(seen(table, 5, after + 1).automatic?.reopen, false);
  assert.equal(
    seen(table, 5, after + 1).nightChoice?.round,
    next.windows![DETECTIVE].id,
  );
  await assert.rejects(reopen(table, 5, after + 1));
  // The old window's round is dead; the new one works.
  await assert.rejects(reply(table, 5, pair(2, 4), after + 2, window.id));
  await reply(table, 5, pair(2, 4), after + 3);
  assert.equal(pause(table), undefined);
  assert.equal(table.director!.receipts.length, 7);
  assert.equal(organizer(table, after + 4).automatic?.exit, false);
});

void test('with two seats missing, the way out waits for every window to run out', async () => {
  const { table, opened } = await secondNight();
  await reply(table, 2, { target: seatId(5) }, opened + 1_000);
  const expiry = opened + LENGTH;
  await table.alarm(expiry);
  const end = expiry + LENGTH;
  await table.alarm(end);
  assert.equal(pause(table)!.lapsed, true);
  assert.equal(organizer(table, end).automatic?.exit, true);
  // The Monster asks for more time later than the Detective would have.
  await reopen(table, 8, end + 20_000);
  const stop = pause(table)!;
  assert.equal(stop.lapsed, undefined);
  assert.equal(organizer(table, end + 20_001).automatic?.exit, false);
  // The Detective's window has long run out; the Monster's has not, so
  // the server waits for it and no exit is offered meanwhile.
  assert.equal(table.wake(end + 20_001), end + 20_000 + LENGTH);
  assert.equal(await table.alarm(end + 30_000), false);
  assert.equal(organizer(table, end + 30_000).automatic?.exit, false);
  assert.equal(seen(table, 5, end + 30_000).automatic?.reopen, true);
  assert.equal(seen(table, 8, end + 30_000).automatic?.reopen, false);
  // The Detective answers in a window of its own. The stop is replaced
  // again, and with the Monster's window still open there is no exit.
  await reopen(table, 5, end + 40_000);
  await reply(table, 5, pair(1, 3), end + 41_000);
  assert.notEqual(pause(table)!.id, stop.id);
  assert.deepEqual(Object.keys(pause(table)!.windows!), [MONSTER]);
  await table.alarm(end + 20_000 + LENGTH);
  assert.equal(pause(table)!.lapsed, true);
  assert.equal(organizer(table, end + 20_000 + LENGTH).automatic?.exit, true);
  assert.equal(
    table.wake(end + 20_000 + LENGTH + 1),
    pause(table)!.at + ABANDON_AFTER_MS,
  );
  assert.equal(sent(table, MONSTER), undefined);
});

void test('an Amnesiac’s renewed choice names no role', async () => {
  const table = FakeTable.automatic(
    undefined,
    organizedLanterns(1, undefined, 'detective'),
  );
  await table.alarm(WINDOW);
  const window = windowOf(table, DETECTIVE)!;
  const mine = seen(table, 5, WINDOW + 1);
  assert.equal(mine.nightChoice?.task, 'choice');
  assert.equal(mine.nightChoice?.label, 'Choose two players.');
  assert.equal(mine.nightChoice?.round, window.id);
  assert.ok(!JSON.stringify(mine.nightChoice).includes('detective'));
  // Their reply posts the opaque key.
  await table.act(
    seat(5),
    { action: 'nightChoice', task: 'choice', round: window.id, ...pair(2, 4) },
    WINDOW + 2,
  );
  assert.equal(pause(table), undefined);
  assert.equal(sent(table, DETECTIVE)!.target, seatId(2));
});

// A Horrors Plus table with an Exorcist, whose choice may be passed, marked
// as run by the server by hand: the Lanterns deal has no optional choice.
function optionalChoice() {
  const roles = [
    'exorcist',
    'judge',
    'doctor',
    'watchman',
    'hexer',
    'monster',
    'teacher',
    'basilisk',
  ];
  const g = newGame('PASSES', 'Host');
  g.script = 'horrorsPlus';
  g.players = roles.map((r, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    id: seatId(i + 1),
    role: r,
    shown: r,
  }));
  g.bluffs = [];
  fillRequiredPicks(g);
  execute(g, host, { action: 'start', override: true }, 1);
  g.director = { policy: 'clue-utility-1', round: 'r' };
  return g;
}

void test('a pass the player sends stays a pass; the server never passes for them', () => {
  const g = optionalChoice();
  const key = 'exorcist:' + seatId(1);
  const ends = g.nightChoiceDeadline!;
  // Unanswered, an optional choice is still owed: the server asks again.
  const owed = obligation(g, ends);
  assert.equal(owed.kind, 'ask');
  assert.ok(owed.kind === 'ask' && owed.tasks.includes(key));
  const choice = () => g.nightChoices?.[key];
  assert.equal(choice(), undefined);
  // The player passes in the ordinary window, and it is kept as a pass.
  const task = nightChoiceTask(g, seatId(1))!;
  assert.equal(task.optional, true);
  assert.equal(
    execute(
      g,
      seat(1),
      { action: 'nightChoice', task: key, round: task.round, pass: true },
      ends - 1,
    ),
    'Pass sent.',
  );
  assert.equal(choice()?.pass, true);
  assert.equal(choice()?.target, '');
  assert.ok(!missingChoices(g).some((t) => t.key === key));
});

void test('a missing vote is an abstention, as at any table', async () => {
  const day = async (automatic: boolean) => {
    const table = FakeTable.automatic();
    if (!automatic) await table.edit((g) => delete g.director, 5);
    await table.edit((g) => {
      g.phase = 'nomination';
      g.day = 1;
      g.deadline = 500_000;
      g.remaining = 0;
    }, 100_000);
    await table.act(
      seat(1),
      { action: 'nominate', target: seatId(8) },
      100_001,
    );
    for (const n of [1, 2, 3])
      if (table.game.phase !== 'voting')
        await table.alarm((table.game.deadline ?? 0) + n);
    assert.equal(table.game.phase, 'voting');
    const at = (table.game.deadline ?? 0) - 1_000;
    await table.act(seat(1), { action: 'vote', yes: true }, at);
    await table.act(seat(3), { action: 'vote', yes: false }, at);
    // Six seats never vote. The timer ends and the ballot is counted.
    await table.alarm((table.game.deadline ?? 0) + 1);
    return table;
  };
  const [auto, manual] = [await day(true), await day(false)];
  const ballot = (t: FakeTable) => {
    const b = t.game.ballots.at(-1)!;
    return { target: b.target, votes: b.votes, count: b.count };
  };
  assert.deepEqual(ballot(auto), ballot(manual));
  assert.deepEqual(ballot(auto).votes, {
    [seatId(1)]: true,
    [seatId(3)]: false,
    ...Object.fromEntries([2, 4, 5, 6, 7].map((n) => [seatId(n), null])),
  });
  // No stop, no window and nothing filled in for the silent seats.
  assert.equal(pause(auto), undefined);
  assert.equal(auto.game.phase, manual.game.phase);
});

void test('a table run by a person keeps its timing and its Storyteller’s say', () => {
  const g = lanternsFixture();
  const task = nightChoiceTask(g, seatId(5))!;
  assert.equal(view(g, seat(5), 1, 10).automatic, null);
  assert.equal(view(g, host, 1, 10).automatic, null);
  // The last choice in closes the window at once.
  assert.equal(
    execute(
      g,
      seat(5),
      {
        action: 'nightChoice',
        task: task.key,
        round: task.round,
        ...pair(2, 4),
      },
      10,
    ),
    'Choice sent. Waiting for the Storyteller to confirm.',
  );
  assert.equal(g.nightChoiceDeadline, 10);
  // Without a choice the timer's end hands the task to the Storyteller.
  const silent = lanternsFixture();
  assert.equal(nightChoicesReady(silent, WINDOW - 1), false);
  assert.equal(nightChoicesReady(silent, WINDOW), true);
  assert.throws(
    () =>
      execute(
        silent,
        seat(5),
        { action: 'nightChoice', task: task.key, round: task.round },
        WINDOW,
      ),
    /The Storyteller will decide/,
  );
  assert.throws(
    () => execute(silent, seat(5), { action: 'reopenChoice' }, WINDOW),
    /no choice to open again/,
  );
  assert.equal(directorTurn(silent, undefined, 1, WINDOW), null);
  assert.equal(silent.director, undefined);
  assert.equal(tick(silent, WINDOW + LENGTH), false);
});
