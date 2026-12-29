// A round the server cannot finish: the organizer's cancellation once no
// retry is left, the race with a seat that asks for more time, what a
// cancelled round leaves behind (nothing) and the bound after which a
// stopped table gives the round up by itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nightChoiceTask } from '../lib/game/engine.ts';
import {
  CANCEL_STALE,
  CANCEL_UNCONFIRMED,
  recapOf,
  ROUND_CANCELLED,
} from '../lib/game/lobby.ts';
import {
  ABANDON_AFTER_MS,
  directorTurn,
} from '../lib/game/storyteller/director.ts';
import { seatId } from '../lib/game/storyteller/fixture.ts';
import {
  role,
  type Actor,
  type Command,
  type Game,
} from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';
import { deriveResult } from '../lib/social/derive.ts';
import { FakeTable } from './director-table.ts';
import { GOOD, play } from './director-play.ts';

const host: Actor = { id: 'host', host: true };
const seat = (n: number): Actor => ({ id: seatId(n), host: false });
const organizer = seat(1);
const SEATS = [1, 2, 3, 4, 5, 6, 7, 8];
const LENGTH = 60_000;
const WINDOW = 60_001;
const DAY = 24 * 60 * 60_000;
const DETECTIVE = 'detective:' + seatId(5);

const pause = (table: FakeTable) => table.game.director?.pause;
const seen = (table: FakeTable, n: number, now: number) =>
  view(table.game, seat(n), table.meta.version, now);
const offered = (table: FakeTable, n: number, now: number) =>
  seen(table, n, now).controls.find((c) => c.action === 'cancelRound');
/** The cancellation as the organizer's own button sends it. */
const cancel = (table: FakeTable, _now?: number): Command => ({
  action: 'cancelRound',
  pause: pause(table)?.id ?? '',
  confirm: true,
});
const reopen = (table: FakeTable, n: number, now: number) =>
  table.act(seat(n), { action: 'reopenChoice' }, now);
function reply(table: FakeTable, n: number, now: number) {
  const task = nightChoiceTask(table.game, seatId(n));
  return table.act(
    seat(n),
    {
      action: 'nightChoice',
      task: task?.key ?? DETECTIVE,
      round: task?.round ?? '',
      target: seatId(2),
      target2: seatId(4),
    },
    now,
  );
}
/**
 * The example's first night with the Detective's choice missing and its
 * private window run out: the stop has no retry left.
 */
async function stalled() {
  const table = FakeTable.automatic();
  await table.alarm(WINDOW);
  assert.equal(pause(table)?.reason, 'choice');
  assert.equal(pause(table)?.lapsed, undefined);
  const early = pause(table)!.id;
  await table.alarm(WINDOW + LENGTH);
  assert.equal(pause(table)?.lapsed, true);
  return { table, now: WINDOW + LENGTH, early };
}
const snapshot = (table: FakeTable) =>
  JSON.stringify([table.game, table.meta.director, table.commits.length]);

void test('the organizer is offered the cancellation only once no retry is left, and only for that stop', async () => {
  const table = FakeTable.automatic();
  await table.alarm(WINDOW);
  // The Detective's private window is still open: nothing to cancel yet.
  assert.equal(seen(table, 1, WINDOW + 1).automatic?.exit, false);
  assert.equal(offered(table, 1, WINDOW + 1), undefined);
  await assert.rejects(
    table.act(organizer, cancel(table, WINDOW + 1), WINDOW + 1),
    (e: Error) => e.message === CANCEL_STALE,
  );
  await table.alarm(WINDOW + LENGTH);
  const now = WINDOW + LENGTH + 1;
  const stop = pause(table)!;
  // Now the organizer's view, and nobody else's, carries the control. It
  // names the stop and asks for a tick; it names no seat, role or choice.
  const control = offered(table, 1, now)!;
  assert.equal(seen(table, 1, now).automatic?.exit, true);
  assert.equal(control.danger, true);
  assert.deepEqual(
    control.fields.map((f) => [f.key, f.type, f.value]),
    [
      ['pause', 'hidden', stop.id],
      ['confirm', 'checkbox', false],
    ],
  );
  for (const n of SEATS.slice(1)) {
    assert.equal(seen(table, n, now).automatic?.exit, false);
    assert.equal(offered(table, n, now), undefined);
    assert.ok(!JSON.stringify(seen(table, n, now)).includes(stop.id));
  }
  const before = snapshot(table);
  // Another seat, a Storyteller's credential, another stop's id, no id
  // and no tick are all refused, and nothing changes.
  const refusals: [Actor, Command, RegExp][] = [
    [seat(5), cancel(table, now), /Only the table’s organizer/],
    [host, cancel(table, now), /runs itself/],
    [
      organizer,
      { ...cancel(table, now), pause: 'another' },
      /cannot be cancelled/,
    ],
    [
      organizer,
      { action: 'cancelRound', confirm: true },
      /cannot be cancelled/,
    ],
    [organizer, { ...cancel(table, now), confirm: false }, /Tick the box/],
    [organizer, { action: 'cancelRound', pause: stop.id }, /Tick the box/],
    [organizer, { ...cancel(table, now), override: true }, /runs itself/],
  ];
  for (const [actor, command, message] of refusals)
    await assert.rejects(table.act(actor, command, now), message);
  assert.equal(snapshot(table), before);
  assert.equal(CANCEL_UNCONFIRMED.startsWith('Tick the box'), true);
});

void test('a seat that asks for more time first makes the cancellation stale', async () => {
  const { table, now } = await stalled();
  const stale = cancel(table, now);
  await reopen(table, 5, now + 1);
  assert.equal(pause(table)!.lapsed, undefined);
  assert.notEqual(pause(table)!.id, stale.pause);
  assert.equal(offered(table, 1, now + 2), undefined);
  await assert.rejects(
    table.act(organizer, stale, now + 2),
    (e: Error) => e.message === CANCEL_STALE,
  );
  // Even the new stop's id is refused while its window is open.
  await assert.rejects(
    table.act(organizer, cancel(table, now + 2), now + 2),
    (e: Error) => e.message === CANCEL_STALE,
  );
  assert.equal(table.game.phase, 'night');
  // One valid reply before the deadline ends its own stop: the game goes
  // on and there is nothing left to cancel, under any id.
  const during = cancel(table, now + 3);
  await reply(table, 5, now + 3);
  assert.equal(pause(table), undefined);
  for (const command of [stale, during, cancel(table, now + 4)])
    await assert.rejects(
      table.act(organizer, command, now + 4),
      (e: Error) => e.message === CANCEL_STALE,
    );
  assert.equal(table.game.phase, 'night');
  assert.ok(table.game.nightChoices?.[DETECTIVE]);
});

void test('a cancellation that arrives first ends the round; more time and late answers then fail', async () => {
  const { table, now } = await stalled();
  const summary = await table.act(organizer, cancel(table, now), now + 1);
  assert.equal(summary, ROUND_CANCELLED);
  assert.equal(table.game.phase, 'lobby');
  const after = snapshot(table);
  await assert.rejects(reopen(table, 5, now + 2));
  await assert.rejects(reply(table, 5, now + 2));
  await assert.rejects(
    table.act(
      seat(5),
      {
        action: 'nightChoice',
        task: DETECTIVE,
        round: 'anything',
        target: seatId(2),
        target2: seatId(4),
      },
      now + 2,
    ),
  );
  // The same cancellation again finds no stop.
  await assert.rejects(
    table.act(organizer, { ...cancel(table, now), pause: 'gone' }, now + 3),
    (e: Error) => e.message === CANCEL_STALE,
  );
  assert.equal(snapshot(table), after);
});

void test('a cancellation and a request for more time sent together are settled in the table’s queue', async () => {
  for (const first of ['cancel', 'reopen'] as const) {
    const { table, now } = await stalled();
    const stop = cancel(table, now);
    const requests =
      first === 'cancel'
        ? [table.act(organizer, stop, now + 1), reopen(table, 5, now + 1)]
        : [reopen(table, 5, now + 1), table.act(organizer, stop, now + 1)];
    const settled = await Promise.allSettled(requests);
    // Exactly the one the queue reached first took effect.
    assert.deepEqual(
      settled.map((r) => r.status),
      ['fulfilled', 'rejected'],
      first,
    );
    if (first === 'cancel') {
      assert.equal(table.game.phase, 'lobby');
      assert.equal(table.game.director, undefined);
    } else {
      assert.equal(table.game.phase, 'night');
      assert.equal(pause(table)!.lapsed, undefined);
      assert.ok(pause(table)!.windows?.[DETECTIVE]);
    }
  }
});

/** A finished first game, back in the lobby, then a second one dealt. */
async function secondRound() {
  const table = FakeTable.automatic();
  let now = await play(table, GOOD);
  assert.equal(table.game.phase, 'ended');
  const finished = structuredClone(table.game);
  await table.act(organizer, { action: 'returnLobby' }, now + 1);
  await table.act(
    seat(2),
    { action: 'mvpVote', recap: table.game.recaps![0].id, player: seatId(3) },
    now + 2,
  );
  const lobby = structuredClone(table.game);
  table.secret = () => 'second-round-secret';
  now += 10;
  await table.act(organizer, { action: 'startAutomatic' }, now);
  const dealtAt = now;
  // Nobody answers: the first night stops and its windows run out.
  for (let i = 0; i < 20 && !pause(table)?.lapsed; i++) {
    const due = table.wake(now);
    assert.ok(due !== null);
    now = Math.max(now + 1, due);
    await table.alarm(now);
  }
  assert.equal(pause(table)?.lapsed, true);
  return { table, now, finished, lobby, dealtAt };
}
/** Every id a round made, which a later lobby and game must never show. */
function traces(g: Game) {
  return [
    g.director!.round,
    g.director!.pause!.id,
    ...g.messages.map((m) => m.id),
    ...g.log.map((l) => l.id),
    ...g.players.map((p) => nightChoiceTask(g, p.id)?.round ?? ''),
    ...Object.values(g.director!.pause!.windows ?? {}).map((w) => w.id),
  ].filter(Boolean);
}

void test('a cancelled round leaves no winner, reveal, recap, vote or result, and earlier games stay as they were', async () => {
  const { table, now, finished, lobby, dealtAt } = await secondRound();
  const running = structuredClone(table.game);
  const state = structuredClone(table.director!);
  await table.act(organizer, cancel(table, now), now + 1);
  const g = table.game;
  // Back in a lobby the server still runs, with the same seats.
  assert.deepEqual(
    [g.phase, g.winner, g.night, g.day, g.director, table.meta.director],
    ['lobby', '', 0, 0, undefined, undefined],
  );
  assert.deepEqual(g.automatic, lobby.automatic);
  assert.deepEqual(
    g.players.map((p) => [p.id, p.name, p.seat]),
    lobby.players.map((p) => [p.id, p.name, p.seat]),
  );
  assert.ok(g.players.every((p) => !p.role && !p.curse && p.alive && !p.notes));
  assert.deepEqual([g.bluffs, g.redHerring], [[], '']);
  // No new recap and no vote to cast for the round; the earlier game's
  // recap, its votes and the session count are untouched.
  assert.deepEqual(g.recaps, lobby.recaps);
  assert.equal(g.sessionNumber, lobby.sessionNumber);
  assert.deepEqual(g.mvpVotes ?? {}, {});
  assert.deepEqual(g.recaps![0].votes, { [seatId(2)]: [seatId(3)] });
  // One message, which names nobody and nothing of the round.
  assert.deepEqual(
    g.messages.map((m) => [m.to, m.text]),
    [['all', ROUND_CANCELLED]],
  );
  // Nothing a result could be worked out from, now or on a late retry
  // of the result sync, while the finished game still gives its own.
  assert.equal(deriveResult(g, dealtAt, now + 1), null);
  assert.equal(deriveResult(running, dealtAt, now + 1), null);
  assert.equal(recapOf(g, now + 1).winner, '');
  const earlier = deriveResult(finished, 1, finished.gameEndedAt!);
  assert.equal(earlier?.winner, 'good');
  assert.deepEqual(deriveResult(finished, 1, finished.gameEndedAt!), earlier);
  // No view holds a role, a task, a choice or any id the round made.
  const marks = [...traces(running), state.seed];
  for (const actor of [...SEATS.map(seat), host]) {
    const v = view(g, actor, table.meta.version, now + 2);
    assert.equal(v.character, null);
    assert.equal(v.nightChoice, null);
    assert.equal(v.automatic, null);
    assert.deepEqual([v.tasks, v.winner, v.recaps.length], [[], '', 1]);
    const text = JSON.stringify(v);
    for (const mark of marks) assert.ok(!text.includes(mark), mark);
  }
  // What the table keeps holds none of it either.
  const stored = JSON.stringify(table.parts.load());
  for (const mark of marks) assert.ok(!stored.includes(mark), mark);
});

void test('the next deal after a cancellation is a new round with nothing carried over', async () => {
  const { table, now } = await secondRound();
  const old = structuredClone(table.game);
  const oldState = structuredClone(table.director!);
  await table.act(organizer, cancel(table, now), now + 1);
  table.secret = () => 'third-round-secret';
  await table.act(organizer, { action: 'startAutomatic' }, now + 5);
  const g = table.game;
  assert.deepEqual(
    [g.phase, g.night, g.director?.pause],
    ['night', 1, undefined],
  );
  assert.notEqual(g.director!.round, old.director!.round);
  assert.notEqual(g.gameStartedAt, old.gameStartedAt);
  assert.equal(table.director!.seed, 'third-round-secret');
  assert.deepEqual([table.director!.receipts, table.director!.facts], [[], []]);
  assert.notEqual(oldState.seed, table.director!.seed);
  // Fresh choices, tasks, history, notes, messages and pending effects.
  assert.deepEqual(g.nightChoices ?? {}, {});
  // Only this night's introductions have been told.
  assert.deepEqual(
    [g.history, g.done, g.decisions?.map((d) => [d.night, d.at])],
    [
      [],
      ['minioninfo', 'demoninfo'],
      Array.from({ length: 2 }, () => [1, g.messages.at(-1)!.at]),
    ],
  );
  assert.deepEqual(g.notebooks ?? {}, {});
  // The lobby's one message, then each seat's own new character, and Evil's
  // introductions.
  const evil = ['minion', 'demon'].flatMap((team) =>
    g.players.filter((p) => role(p.role)?.team === team).map((p) => p.id),
  );
  assert.deepEqual(
    g.messages.map((m) => [m.to, m.at]),
    [
      ['all', now + 1],
      ...[...SEATS.map(seatId), ...evil].map((id) => [id, now + 5]),
    ],
  );
  const marks = traces(old);
  const text = JSON.stringify([
    g,
    table.director,
    SEATS.map((n) => view(g, seat(n), table.meta.version, now + 6)),
  ]);
  for (const mark of marks) assert.ok(!text.includes(mark), mark);
  // An answer to the old round's choice is refused in the new one.
  const owner = old.players.find((p) => nightChoiceTask(old, p.id))!;
  const task = nightChoiceTask(old, owner.id)!;
  await assert.rejects(
    table.act(
      { id: owner.id, host: false },
      {
        action: 'nightChoice',
        task: task.key,
        round: task.round,
        target: seatId(2),
        target2: seatId(4),
      },
      now + 7,
    ),
  );
});

void test('a stop no retry can end is the organizer’s to cancel; nobody else gains anything', async () => {
  // Sealed: the server's own state is gone, so nothing can be tried.
  const sealed = FakeTable.automatic();
  delete sealed.meta.director;
  await sealed.alarm(WINDOW);
  assert.deepEqual(
    [pause(sealed)?.reason, pause(sealed)?.lapsed],
    ['sealed', true],
  );
  for (const n of SEATS) {
    const v = seen(sealed, n, WINDOW + 1);
    assert.deepEqual(v.automatic, {
      waiting: true,
      reopen: false,
      exit: n === 1,
      retry: false,
    });
    assert.equal(v.host, false);
    assert.equal(v.roleSet, null);
    assert.deepEqual(
      v.controls.map((c) => c.action).filter((a) => a !== 'chat'),
      n === 1 ? ['cancelRound'] : [],
      `seat ${n}`,
    );
  }
  await assert.rejects(
    sealed.act(seat(4), cancel(sealed, WINDOW + 1), WINDOW + 1),
    /organizer/,
  );
  await sealed.act(organizer, cancel(sealed, WINDOW + 1), WINDOW + 2);
  assert.equal(sealed.game.phase, 'lobby');

  // Integrity: the organizer may ask once; a stop that follows has no
  // retry left, though asking again stays possible.
  const table = FakeTable.automatic();
  const now = await play(table, GOOD, { until: (t) => t.game.done.length > 0 });
  await table.edit((g) => g.done.pop(), now + 1);
  await table.alarm(now + 2);
  assert.deepEqual(
    [pause(table)?.reason, pause(table)?.lapsed],
    ['integrity', undefined],
  );
  assert.equal(offered(table, 1, now + 3), undefined);
  await assert.rejects(
    table.act(organizer, cancel(table, now + 3), now + 3),
    (e: Error) => e.message === CANCEL_STALE,
  );
  await table.act(organizer, { action: 'directorRetry' }, now + 4);
  assert.deepEqual(
    [pause(table)?.reason, pause(table)?.lapsed],
    ['integrity', true],
  );
  assert.deepEqual(
    seen(table, 1, now + 5)
      .controls.map((c) => c.action)
      .filter((a) => a !== 'chat'),
    ['directorRetry', 'cancelRound'],
  );
  for (const n of SEATS.slice(1))
    assert.deepEqual(
      seen(table, n, now + 5)
        .controls.map((c) => c.action)
        .filter((a) => a !== 'chat'),
      [],
    );
  // A retry that works clears the mark: a later stop gets its own retry.
  await table.edit((g) => g.done.push(DETECTIVE), now + 6);
  await table.act(organizer, { action: 'directorRetry' }, now + 7);
  assert.equal(pause(table), undefined);
  await table.alarm(WINDOW + LENGTH);
  assert.equal(table.game.director?.retried, undefined);
});

void test('with the organizer gone nobody can cancel or retry, and the stop waits for its bound', async () => {
  const { table, now } = await stalled();
  await table.edit((g) => (g.automatic!.organizer = ''), now + 1);
  for (const n of SEATS) {
    const v = seen(table, n, now + 2);
    assert.equal(v.automatic?.exit, false);
    assert.equal(v.automatic?.retry, false);
    assert.equal(v.storyteller?.organizer, false);
    assert.equal(offered(table, n, now + 2), undefined);
    await assert.rejects(
      table.act(seat(n), cancel(table, now + 2), now + 2),
      /organizer/,
    );
    await assert.rejects(
      table.act(seat(n), { action: 'directorRetry' }, now + 2),
      /organizer/,
    );
  }
  await assert.rejects(table.act(host, cancel(table, now + 2), now + 2));
  assert.equal(table.game.phase, 'night');
  // The owner of the missing choice may still ask for more time.
  await reopen(table, 5, now + 3);
  assert.equal(pause(table)!.lapsed, undefined);
});

void test('a stop left alone for 24 hours discards the round in private; a round that is not stopped never is', async () => {
  assert.equal(ABANDON_AFTER_MS, DAY);
  const { table, now } = await stalled();
  const stop = pause(table)!;
  const running = structuredClone(table.game);
  const bound = stop.at + DAY;
  assert.equal(table.wake(now + 1), bound);
  // Half an hour, half a day and the last millisecond before: nothing.
  const commits = table.commits.length;
  for (const at of [now + 30 * 60_000, now + DAY / 2, bound - 1])
    assert.equal(await table.alarm(at), false);
  assert.equal(table.commits.length, commits);
  assert.equal(table.game.phase, 'night');
  // More time asked for late in the day does not move the bound.
  await reopen(table, 5, bound - LENGTH / 2);
  assert.equal(table.wake(bound - LENGTH / 2 + 1), bound);

  await table.alarm(bound);
  const g = table.game;
  assert.deepEqual(
    [g.phase, g.winner, g.director, table.meta.director],
    ['lobby', '', undefined, undefined],
  );
  assert.deepEqual(g.recaps ?? [], []);
  assert.ok(g.players.every((p) => !p.role && !p.curse));
  assert.equal(g.messages.length, 1);
  assert.match(g.messages[0].text, /Nobody won/);
  assert.equal(deriveResult(g, 1, bound), null);
  const marks = traces(running);
  const text = JSON.stringify(
    SEATS.map((n) => view(g, seat(n), table.meta.version, bound + 1)),
  );
  for (const mark of marks) assert.ok(!text.includes(mark), mark);

  // A game that is not stopped is never given up, however late the clock:
  // the server just takes its next turn.
  const healthy = FakeTable.automatic();
  const late = directorTurn(
    healthy.game,
    healthy.director,
    healthy.meta.version,
    7 * DAY,
  );
  assert.ok(late === null || late.game.phase !== 'lobby');
  await healthy.alarm(7 * DAY);
  assert.notEqual(healthy.game.phase, 'lobby');
  assert.ok(healthy.game.director);
  // A stop that ended (the missing choice arrived) starts no bound: a
  // later stop counts its own 24 hours.
  const slow = FakeTable.automatic();
  await slow.alarm(WINDOW);
  const first = pause(slow)!;
  await reply(slow, 5, WINDOW + 1_000);
  assert.equal(pause(slow), undefined);
  await slow.alarm(first.at + DAY);
  assert.notEqual(slow.game.phase, 'lobby');
});
