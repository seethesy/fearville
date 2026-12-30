// The eight-seat pilot from start to finish at a table the server runs:
// eight devices and no Storyteller, what a finished game gives each seat
// and what it never gives anybody, results that cannot be written twice,
// a seat that drops out and comes back, and the switches that take the
// scoring out or close the pilot.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ROUND_CANCELLED } from '../lib/game/lobby.ts';
import { clueOptions } from '../lib/game/storyteller/clues.ts';
import { dealPins, planDeal } from '../lib/game/storyteller/deal.ts';
import { directorTurn, propose } from '../lib/game/storyteller/director.ts';
import { lanternsLobby, seatId } from '../lib/game/storyteller/fixture.ts';
import {
  NEUTRAL_POLICY,
  neutralPick,
  POLICY_VERSION,
} from '../lib/game/storyteller/score.ts';
import {
  AUTOMATIC_HOST_NAME,
  NO_STORYTELLER,
} from '../lib/game/storyteller/table.ts';
import { role, type Game } from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';
import {
  deriveResult,
  HOST_XP,
  NO_STORYTELLER_TO_RATE,
  ratingBlock,
  winnerOf,
} from '../lib/social/derive.ts';
import {
  linkSeatRecords,
  recordResult,
  settleEffects,
  syncResult,
} from '../lib/social/records.ts';
import type { FakeTable } from './director-table.ts';
import {
  accountOf,
  host,
  pilot,
  playOut,
  seat,
  seen,
  SEATS,
  start,
  type Pilot,
} from './pilot-table.ts';

const next = (n: number) => (n % SEATS.length) + 1;
const pauseOf = (p: Pilot) => p.table.game.director?.pause;
const lastRecap = (table: FakeTable, n: number, now: number) =>
  seen(table, n, now).recaps.at(-1)!;
const won = (g: Game, n: number) => {
  const me = g.players.find((p) => p.id === seatId(n))!;
  const team = role(me.role)?.team;
  return team === 'traveler'
    ? !!g.hms?.travelerWins?.includes(me.id)
    : (team === 'minion' || team === 'demon' ? 'evil' : 'good') ===
        winnerOf(g.winner);
};
/** Every seat votes for the next seat as its MVP. */
async function voteAll(p: Pilot, now: number, seats = SEATS) {
  const recap = lastRecap(p.table, 1, now).id;
  for (const n of seats)
    await p.table.act(
      seat(n),
      { action: 'mvpVote', recap, player: seatId(next(n)) },
      now,
    );
}
/** A started game played to its end; returns the clock. */
async function finished(p: Pilot, from: number, execute: 'monster' | 'others') {
  return playOut(p, await start(p, from), { execute });
}
const refusedHost = (p: Pilot, command: Record<string, unknown>, now: number) =>
  assert.rejects(
    p.table.act(host, { action: 'end', ...command }, now),
    (e: Error) => e.message === NO_STORYTELLER,
  );

void test('eight devices start and finish a game with no Storyteller; each seat gets a player’s outcome and one MVP vote', async () => {
  const p = pilot({ unrated: true });
  // Nobody at the table holds a Storyteller's view, before the game.
  for (const n of SEATS) {
    const mine = seen(p.table, n, 500);
    assert.equal(mine.host, false);
    assert.equal(mine.storyteller?.ai, true);
    assert.equal(mine.storyteller?.organizer, n === 1);
  }
  const nobody = view(p.table.game, host, p.table.meta.version, 500);
  assert.equal(nobody.host, false);
  assert.deepEqual(nobody.controls, []);
  let now = await start(p, 1_000);
  // The game is unrated from its first commit: no rating is at stake, no
  // account is its Storyteller and no rated-game lock is taken.
  assert.equal(p.table.game.ranked, false);
  assert.equal(p.table.game.progression?.ranked, false);
  assert.equal(p.table.game.progression?.hostAccount, null);
  assert.ok(p.table.game.progression?.seats.every((s) => !s.win && !s.loss));
  await refusedHost(p, { winner: 'evil' }, now + 1);
  now = await playOut(p, now, { execute: 'monster' });
  const g = p.table.game;
  assert.equal(g.phase, 'ended');
  assert.equal(winnerOf(g.winner), 'good');
  // The server keeps nothing of the round beside the finished game.
  assert.equal(g.director, undefined);
  assert.equal(p.table.meta.director, undefined);
  await refusedHost(p, { winner: 'evil' }, now + 1);
  for (const n of SEATS) {
    const mine = seen(p.table, n, now);
    const recap = mine.recaps.at(-1)!;
    assert.equal(recap.storyteller, 'ai');
    const base = won(g, n) ? 150 : 100;
    assert.deepEqual(recap.myReward, {
      baseXp: base,
      mvpXp: 0,
      xp: base,
      eloDelta: null,
      saved: n <= 6,
    });
    // The organizer's one extra control takes the group back to the
    // lobby. Nobody has a Storyteller's.
    assert.deepEqual(
      mine.controls.map((c) => c.action),
      n === 1 ? ['returnLobby'] : [],
    );
    assert.ok(!JSON.stringify(mine).includes('pilot-1'));
  }
  // One MVP vote each, for another player. The organizer has no more
  // than anybody, and a Storyteller's three votes do not exist.
  const recap = lastRecap(p.table, 1, now).id;
  await assert.rejects(
    p.table.act(
      seat(3),
      { action: 'mvpVote', recap, player: seatId(3) },
      now + 1,
    ),
    /cannot vote for yourself/,
  );
  await assert.rejects(
    p.table.act(host, { action: 'mvpVote', recap, player: seatId(3) }, now + 1),
    (e: Error) => e.message === NO_STORYTELLER,
  );
  await voteAll(p, now + 2);
  // Each moves it once and back: still one vote each.
  for (const n of SEATS)
    for (const target of [next(next(n)), next(n)])
      await p.table.act(
        seat(n),
        { action: 'mvpVote', recap, player: seatId(target) },
        now + 3,
      );
  for (const n of SEATS) {
    const mine = lastRecap(p.table, n, now + 3);
    assert.deepEqual(mine.myVotes, [seatId(next(n))]);
    assert.equal(mine.myReward?.mvpXp, 12.5);
  }
  const { games, seats } = p.recorded();
  assert.deepEqual(games, [
    {
      id: `${p.code}:1000`,
      code: p.code,
      host_account: null,
      host_name: AUTOMATIC_HOST_NAME,
      host_xp: 0,
      ranked: 0,
      winner: 'good',
      reason: g.winner,
      players: 8,
      days: g.day,
      nights: g.night,
      script: 'horrors',
      storyteller: 'ai',
    },
  ]);
  assert.deepEqual(
    seats.map((s) => [
      s.player,
      s.account,
      s.base_xp,
      s.mvp_xp,
      s.mvp_votes,
      s.elo_delta,
    ]),
    SEATS.map((n) => [
      seatId(n),
      n <= 6 ? accountOf(n) : null,
      won(g, n) ? 150 : 100,
      12.5,
      1,
      0,
    ]),
  );
  assert.equal(p.count('ranked_seats'), 0);
  assert.equal(p.count('storyteller_ratings'), 0);
  // Nothing of the match's secret reached the saved copy either.
  const saved = p.sqlite
    .prepare('SELECT state FROM sessions WHERE code=?')
    .get(p.code) as { state: string };
  assert.ok(!saved.state.includes('pilot-1'));
});

/**
 * The same finished game as a person would have run it, rated or not as it
 * was, at a table of its own: the same seats, accounts, outcome and votes, and
 * a signed-in Storyteller.
 */
function byHand(p: Pilot, g: Game) {
  const copy = structuredClone(g);
  delete copy.automatic;
  copy.code = 'HUMANS';
  copy.hostName = 'Host';
  copy.progression = { ...g.progression!, hostAccount: accountOf(9) };
  const insert = (id: string, account: string, player: string, isHost = 0) =>
    p.sqlite
      .prepare(
        'INSERT INTO account_seats (id,account,code,player,host) VALUES (?,?,?,?,?)',
      )
      .run(id, account, copy.code, player, isHost);
  p.sqlite
    .prepare(
      'INSERT INTO sessions (code,state,version,created) VALUES (?,?,1,0)',
    )
    .run(copy.code, JSON.stringify(copy));
  p.sqlite
    .prepare('INSERT INTO accounts (id,name,email,created) VALUES (?,?,?,0)')
    .run(accountOf(9), 'Host', 'host@example.invalid');
  insert('HUMANS:host', accountOf(9), 'host', 1);
  for (const s of g.progression!.seats)
    if (s.account) insert('HUMANS:' + s.player, s.account, s.player);
  return copy;
}
const without = (
  row: Record<string, string | number | null>,
  ...keys: string[]
) => Object.fromEntries(Object.entries(row).filter(([k]) => !keys.includes(k)));

for (const unrated of [false, true])
  void test(`a finished ${unrated ? 'unrated' : 'rated'} game gives every seat exactly what one a person ran gives it, and gives no Storyteller anything`, async () => {
    // Leaving rated games to the AI Storyteller takes nothing from its own.
    const p = pilot({ unrated, needsAi: true });
    const now = await finished(p, 1_000, 'monster');
    await voteAll(p, now + 1);
    const g = p.table.game;
    const human = byHand(p, g);
    await recordResult(p.db, human, 1_000, g.gameEndedAt ?? now);
    const { games, seats } = p.recorded();
    const [mine, theirs] = ['LANTRN:1000', 'HUMANS:1000'].map((id) => ({
      game: games.find((r) => r.id === id)!,
      seats: seats.filter((r) => r.game === id).map((r) => without(r, 'game')),
    }));
    // Seat for seat the two records are the same: XP, MVP share, account,
    // role, outcome and what the game did to the rating. That moves for the
    // seats with an account and only in a rated game.
    assert.equal(mine.seats.length, 8);
    assert.deepEqual(mine.seats, theirs.seats);
    assert.equal(mine.game.ranked, unrated ? 0 : 1);
    for (const [i, s] of mine.seats.entries())
      assert.equal(
        Math.sign(Number(s.elo_delta)),
        unrated || i >= 6 ? 0 : won(g, i + 1) ? 1 : -1,
      );
    // The games differ only in who ran them.
    const who = [
      'id',
      'code',
      'host_account',
      'host_name',
      'host_xp',
      'storyteller',
    ];
    assert.deepEqual(without(mine.game, ...who), without(theirs.game, ...who));
    assert.deepEqual(
      [theirs.game.host_account, theirs.game.host_xp, theirs.game.storyteller],
      [accountOf(9), HOST_XP, null],
    );
    assert.deepEqual(
      [mine.game.host_account, mine.game.host_xp, mine.game.storyteller],
      [null, 0, 'ai'],
    );
    // A person's three Storyteller votes count at their table. The same
    // votes written into the server's game count for nothing.
    const three = [1, 2, 3].map(seatId);
    human.mvpVotes = { ...human.mvpVotes, host: three };
    await recordResult(p.db, human, 1_000, g.gameEndedAt ?? now);
    assert.equal(
      p
        .recorded()
        .seats.find((r) => r.game === 'HUMANS:1000' && r.player === 's1')
        ?.mvp_votes,
      2,
    );
    await p.table.edit((game) => {
      game.mvpVotes = { ...game.mvpVotes, host: three };
    }, now + 2);
    await recordResult(p.db, p.table.game, 1_000, g.gameEndedAt ?? now);
    assert.deepEqual(
      p
        .recorded()
        .seats.filter((r) => r.game === 'LANTRN:1000')
        .map((r) => without(r, 'game')),
      mine.seats,
    );
    // Its recaps offer no Storyteller rating, whoever asks and whenever.
    assert.equal(
      ratingBlock({
        me: accountOf(2),
        storyteller: null,
        played: true,
        ended: now,
        now,
        automatic: true,
      }),
      NO_STORYTELLER_TO_RATE,
    );
  });

void test('a retry, a late MVP vote, a seat saved to an account, the lobby and another round never write a result twice or give it a Storyteller', async () => {
  const p = pilot();
  let now = await finished(p, 1_000, 'monster');
  // Seats 1 to 4 vote at once; the others have not yet.
  await voteAll(p, now + 1, [1, 2, 3, 4]);
  const first = () => {
    const all = p.recorded();
    return {
      games: all.games.filter((r) => r.id === 'LANTRN:1000'),
      seats: all.seats.filter((r) => r.game === 'LANTRN:1000'),
    };
  };
  const recordedOnce = JSON.stringify(first());
  // The same result sync again, and the result itself written again.
  const effects = {
    before: 'ended' as const,
    started: 1_000,
    action: 'director',
    now,
  };
  for (let i = 0; i < 3; i++) {
    await settleEffects(p.db, p.table.game, effects, 0, p.table.meta.version);
    await recordResult(p.db, p.table.game, 1_000, now, p.table.meta.version);
    await syncResult(p.db, p.table.game, 1_000, now + i, p.table.meta.version);
  }
  assert.equal(JSON.stringify(first()), recordedOnce);
  assert.equal(p.count('games'), 1);
  // Back in the lobby the result stands as it was.
  now += 10;
  await p.table.act(seat(1), { action: 'returnLobby' }, now);
  assert.equal(p.table.game.phase, 'lobby');
  assert.equal(JSON.stringify(first()), recordedOnce);
  // A vote that arrives late, from the lobby, moves the MVP shares of
  // that game's own rows and adds none.
  const recap = seen(p.table, 5, now).recaps.at(-1)!;
  assert.equal(recap.storyteller, 'ai');
  await p.table.act(
    seat(5),
    { action: 'mvpVote', recap: recap.id, player: seatId(6) },
    now + 1,
  );
  // It moves to another seat and is taken back, and the records follow.
  const shares = () => first().seats.map((s) => [s.mvp_votes, s.mvp_xp]);
  const late = (n: number, withdraw?: boolean) =>
    p.table.act(
      seat(5),
      { action: 'mvpVote', recap: recap.id, player: seatId(n), withdraw },
      now + 1,
    );
  await late(8);
  assert.deepEqual(
    shares(),
    SEATS.map((n) => ((n >= 2 && n <= 5) || n === 8 ? [1, 20] : [0, 0])),
  );
  await late(8, true);
  assert.deepEqual(
    shares(),
    SEATS.map((n) => (n >= 2 && n <= 5 ? [1, 25] : [0, 0])),
  );
  await late(6);
  assert.equal(first().seats.length, 8);
  assert.deepEqual(
    first().seats.map((s) => [s.mvp_votes, s.mvp_xp]),
    // Seats 2 to 6 hold one vote each of five.
    SEATS.map((n) => (n >= 2 && n <= 6 ? [1, 20] : [0, 0])),
  );
  const base = (rows: ReturnType<typeof first>) =>
    rows.seats.map((s) => [s.player, s.account, s.base_xp, s.elo_delta]);
  assert.deepEqual(base(first()), base(JSON.parse(recordedOnce)));
  // A guest saves their seat to an account afterwards: that seat's row,
  // and only that row, becomes theirs. Saving it again changes nothing.
  p.signIn(7);
  for (let i = 0; i < 2; i++) await linkSeatRecords(p.db, accountOf(7));
  assert.deepEqual(
    first().seats.map((s) => s.account),
    SEATS.map((n) => (n === 8 ? null : accountOf(n))),
  );
  // No account can become the game's Storyteller afterwards, not even one
  // that somehow held a Storyteller's seat row for the table. The same
  // row does credit the Storyteller of a game a person ran.
  const human = byHand(p, { ...p.table.game, ...finishedCopy(p) });
  p.sqlite.prepare("DELETE FROM account_seats WHERE id='HUMANS:host'").run();
  await recordResult(p.db, human, 2_000, 3_000);
  p.sqlite
    .prepare(
      "INSERT INTO account_seats (id,account,code,player,host) VALUES ('LANTRN:host',?,?,'host',1),('HUMANS:host',?,'HUMANS','host',1)",
    )
    .run(accountOf(9), p.code, accountOf(9));
  const hostOf = (id: string) =>
    (
      p.sqlite.prepare('SELECT host_account FROM games WHERE id=?').get(id) as {
        host_account: string | null;
      }
    ).host_account;
  p.sqlite
    .prepare("UPDATE games SET host_account=NULL WHERE id='HUMANS:2000'")
    .run();
  await linkSeatRecords(p.db, accountOf(9));
  assert.equal(hostOf('HUMANS:2000'), accountOf(9));
  assert.equal(hostOf('LANTRN:1000'), null);
  p.sqlite.prepare("DELETE FROM account_seats WHERE id='LANTRN:host'").run();
  const afterFirst = JSON.stringify(first());
  // Another round at the same table is another game: its own rows, with
  // the first game's untouched.
  now = await finished(p, now + 100, 'others');
  assert.equal(p.table.game.phase, 'ended');
  await voteAll(p, now + 1);
  assert.equal(JSON.stringify(first()), afterFirst);
  const all = p.recorded();
  const mine = all.games.filter((r) => r.code === p.code);
  assert.equal(mine.length, 2);
  assert.ok(mine.every((r) => r.host_account === null && r.host_xp === 0));
  assert.ok(mine.every((r) => r.ranked === 1 && r.storyteller === 'ai'));
  assert.equal(
    all.seats.filter((r) => String(r.game).startsWith(p.code)).length,
    16,
  );
  assert.equal(p.count('ranked_seats'), 0);
  assert.equal(p.count('storyteller_ratings'), 0);
});
/** The finished first game of `p`, as its last recap's game state was. */
function finishedCopy(p: Pilot): Partial<Game> {
  const recap = p.table.game.recaps!.at(-1)!;
  return {
    phase: 'ended',
    night: 1,
    day: 1,
    winner: recap.winner,
    gameStartedAt: 2_000,
    progression: recap.progression,
    mvpVotes: {},
    players: p.table.game.players.map((player) => ({
      ...player,
      role: recap.players.find((r) => r.id === player.id)!.roleId!,
    })),
  };
}

void test('a cancelled round never reaches the results: not when it is cancelled, not afterwards', async () => {
  const p = pilot();
  let now = await finished(p, 1_000, 'monster');
  await p.table.act(seat(1), { action: 'returnLobby' }, now + 1);
  const before = JSON.stringify(p.recorded());
  const settled = p.settles.length;
  // A second round in which no device answers: its windows run out.
  now = await playOut(p, await start(p, now + 100), {
    execute: 'monster',
    away: SEATS,
  });
  while (!p.table.game.director?.pause?.lapsed) {
    now = p.table.wake(now)!;
    await p.table.alarm(now);
  }
  const started = p.table.game.gameStartedAt!;
  const summary = await p.table.act(
    seat(1),
    {
      action: 'cancelRound',
      pause: p.table.game.director.pause.id,
      confirm: true,
    },
    now + 1,
  );
  assert.equal(summary, ROUND_CANCELLED);
  assert.equal(p.table.game.phase, 'lobby');
  // No commit of that round was one a result could come from.
  assert.equal(p.settles.length, settled);
  assert.equal(deriveResult(p.table.game, started, now), null);
  // Forcing the sync by hand writes nothing either.
  await syncResult(p.db, p.table.game, started, now + 2, undefined, true);
  await settleEffects(
    p.db,
    p.table.game,
    { before: 'night', started, action: 'cancelRound', now },
    0,
  );
  assert.equal(JSON.stringify(p.recorded()), before);
  assert.equal(p.count('games'), 1);
  assert.equal(p.table.game.recaps?.length, 1);
});

void test('a seat that drops out during its choice, an evicted table and a reloaded game: the round recovers and is recorded once', async () => {
  const p = pilot();
  let now = await start(p, 1_000);
  // The seat with a choice on the first night closes its device.
  const gone = SEATS.find((n) => seen(p.table, n, now + 1).nightChoice)!;
  now = await playOut(p, now, { execute: 'monster', away: [gone] });
  assert.equal(p.table.game.director?.pause?.reason, 'choice');
  // Everybody else is told the same thing, which names no seat.
  for (const n of SEATS.filter((x) => x !== gone && x !== 1))
    assert.deepEqual(seen(p.table, n, now).automatic, {
      waiting: true,
      reopen: false,
      exit: false,
      retry: false,
    });
  // Its private second window runs out too, and the table object is
  // evicted while everything waits.
  while (!p.table.game.director?.pause?.lapsed) {
    now = p.table.wake(now)!;
    await p.table.alarm(now);
  }
  const stopped = JSON.stringify([p.table.game, p.table.meta.director]);
  const table = p.evict();
  assert.equal(JSON.stringify([table.game, table.meta.director]), stopped);
  await refusedHost(p, { winner: 'good' }, now + 1);
  // The seat comes back, asks for its choice again and answers it.
  assert.equal(seen(table, gone, now + 1).automatic?.reopen, true);
  now += 1_000;
  await table.act(seat(gone), { action: 'reopenChoice' }, now);
  assert.equal(table.game.director?.pause?.lapsed, undefined);
  now = await playOut(p, now, {
    execute: 'monster',
    until: (t) => t.game.phase !== 'night',
  });
  assert.equal(pauseOf(p), undefined);
  assert.notEqual(p.table.game.phase, 'night');
  // The game is reloaded from outside: the server stops and only the
  // organizer may ask it to go on. No Storyteller's access appears.
  p.table.reload(structuredClone(p.table.game));
  now += 1_000;
  await p.table.alarm(now);
  assert.equal(pauseOf(p)?.code, 'state-replaced');
  for (const n of SEATS)
    assert.equal(seen(p.table, n, now).automatic?.retry, n === 1);
  await refusedHost(p, { winner: 'good' }, now + 1);
  await assert.rejects(
    p.table.act(seat(2), { action: 'directorRetry' }, now + 1),
  );
  await p.table.act(seat(1), { action: 'directorRetry' }, now + 2);
  assert.equal(pauseOf(p), undefined);
  now = await playOut(p, now + 2, { execute: 'monster' });
  assert.equal(p.table.game.phase, 'ended');
  const { games, seats } = p.recorded();
  assert.equal(games.length, 1);
  assert.equal(seats.length, 8);
  assert.deepEqual(
    [games[0].host_account, games[0].host_xp, games[0].ranked],
    [null, 0, 1],
  );
});

/** The picks of the scored roles' steps, with the neutral pick for each. */
function cluePicks(table: FakeTable, secret: string) {
  return table.events.flatMap((e) => {
    if (e.kind !== 'step' || e.step.kind !== 'night-task') return [];
    const step = e.step;
    if (!/^(hoflibrarian|teacher):/.test(step.task)) return [];
    const options = clueOptions(e.before, step.task);
    const neutral = options.candidates.find(
      (c) =>
        c.id ===
        neutralPick(
          options.candidates.map((x) => x.id),
          secret,
          step.task,
        ),
    )!;
    const taken = Object.fromEntries(
      Object.keys(neutral.fields).map((k) => [
        k,
        (step.fields as Record<string, unknown>)[k],
      ]),
    );
    return [
      { taken, neutral: neutral.fields, options: options.candidates.length },
    ];
  });
}

void test('with scored choices switched off a game is dealt and played on neutral picks, and a game under way changes to them for good', async () => {
  // Off before the start: the secret alone tells the legal deals apart.
  // This secret draws the eight-seat Lanterns setup, whose Teacher and
  // Librarian give clue picks to compare.
  const NEUTRAL = 'neutral-match-2';
  const off = pilot({ secret: () => NEUTRAL });
  off.table.scored = false;
  let now = await start(off, 1_000);
  const plan = planDeal(
    lanternsLobby(1, undefined, accountOf(1)),
    NEUTRAL,
    1_000,
    {
      connection: 0,
      coverage: 0,
    },
  )!;
  assert.deepEqual(
    off.table.game.players
      .slice()
      .sort((a, b) => a.seat - b.seat)
      .map((x) => x.role),
    plan.chosen.deal.roles,
  );
  const pins = dealPins(NEUTRAL, 8)!;
  assert.deepEqual(plan.chosen.deal.curses, pins.curses);
  assert.equal(plan.chosen.deal.sinfulSeat, pins.sinfulSeat);
  assert.equal(off.table.game.director?.policy, NEUTRAL_POLICY);
  now = await playOut(off, now, { execute: 'others' });
  assert.equal(off.table.game.phase, 'ended');
  const neutral = cluePicks(off.table, NEUTRAL);
  assert.ok(neutral.length >= 2);
  for (const pick of neutral) assert.deepEqual(pick.taken, pick.neutral);
  assert.ok(
    off.table.record.receipts.every((r) => r.policy === NEUTRAL_POLICY),
  );
  assert.equal(off.count('games'), 1);

  // Switched off during a game: one commit changes the game and the
  // server's state together, before any further step.
  const p = pilot({ secret: () => 'switched-match' });
  now = await start(p, 1_000);
  assert.equal(p.table.game.director?.policy, POLICY_VERSION);
  now = await playOut(p, now, {
    execute: 'others',
    until: (t) => t.game.phase !== 'night',
  });
  const scored = p.table.record.receipts.length;
  assert.ok(scored > 0);
  const epoch = p.table.record.epoch;
  // Switches that could not be read change nothing.
  p.table.scored = null;
  await p.table.alarm(now + 1);
  assert.equal(p.table.game.director?.policy, POLICY_VERSION);
  p.table.scored = false;
  const commits = p.table.commits.length;
  await p.table.alarm(now + 2);
  assert.equal(p.table.game.director?.policy, NEUTRAL_POLICY);
  assert.equal(p.table.record.policy, NEUTRAL_POLICY);
  assert.equal(p.table.record.epoch, epoch + 1);
  assert.equal(p.table.commits[commits], 'director');
  // What was already applied stays as it was applied.
  assert.equal(p.table.record.receipts.length, scored);
  // Turning the switch back on does not bring the scoring back.
  p.table.scored = true;
  now = await playOut(p, now + 2, { execute: 'others' });
  assert.equal(p.table.game.phase, 'ended');
  const receipts = p.table.record.receipts;
  assert.deepEqual(
    receipts.map((r) => r.policy),
    receipts.map((_, i) => (i < scored ? POLICY_VERSION : NEUTRAL_POLICY)),
  );
  assert.ok(receipts.length > scored);
  assert.equal(new Set(receipts.map((r) => r.key)).size, receipts.length);
  // No seat was shown anything of the change, and nobody gained a
  // Storyteller's access through it.
  for (const n of SEATS) {
    const mine = JSON.stringify(seen(p.table, n, now));
    assert.ok(!mine.includes(NEUTRAL_POLICY) && !mine.includes(POLICY_VERSION));
  }
  await refusedHost(p, { winner: 'good' }, now + 1);
  assert.equal(p.count('games'), 1);
  assert.equal(p.recorded().games[0].host_account, null);
});

void test('the deal and every server turn stay inside the pilot’s 100 ms budget at eight seats', async () => {
  const deal: number[] = [],
    evaluation: number[] = [],
    turn: number[] = [];
  const timed = <T>(into: number[], work: () => T) => {
    const began = performance.now();
    const result = work();
    into.push(performance.now() - began);
    return result;
  };
  for (let i = 0; i < 12; i++) {
    const p = pilot({ secret: () => 'budget-' + i });
    timed(deal, () =>
      planDeal(lanternsLobby(1, undefined, accountOf(1)), 'budget-' + i, 1_000),
    );
    await playOut(p, await start(p, 1_000), {
      execute: i % 2 ? 'monster' : 'others',
      // The same pure work the table is about to do, measured apart
      // from its storage.
      probe: (table, now) => {
        const d = table.meta.director;
        if (!d || !table.game.director) return;
        timed(evaluation, () =>
          propose(table.game, d, table.meta.version, now),
        );
        timed(turn, () => directorTurn(table.game, d, table.meta.version, now));
      },
    });
    assert.equal(p.table.game.phase, 'ended');
  }
  const p95 = (values: number[]) =>
    values.slice().sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1];
  assert.equal(deal.length, 12);
  assert.ok(evaluation.length > 100);
  for (const [name, values] of Object.entries({ deal, evaluation, turn }))
    assert.ok(p95(values) <= 100, `${name} p95 ${p95(values).toFixed(1)} ms`);
});
