import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calibration,
  expectedWin,
  volatility,
  eloChange,
  shownRating,
  ratingChanges,
  snapshotRatings,
  mvpShares,
  levelProgress,
} from '../lib/social/progression.ts';
import { canView } from '../lib/social/privacy-options.ts';
import { newGame, newPlayer } from '../lib/game/types.ts';
import { execute } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';

void test('Elo formula, volatility and calibration boundaries', () => {
  assert.equal(expectedWin(1000, 1000), 0.5);
  assert.ok(Math.abs(expectedWin(3500, 1000) - 10 / 11) < 1e-12);
  for (const [rating, k] of [
    [-100, 250],
    [1999, 250],
    [2000, 217],
    [3999, 217],
    [4000, 183],
    [6000, 150],
    [8000, 117],
    [10000, 117],
    [100000, 117],
  ])
    assert.equal(volatility(rating), k);
  for (const [games, multiplier] of [
    [0, 1.7],
    [9, 1.7],
    [10, 1.3],
    [24, 1.3],
    [25, 1],
    [100, 1],
  ])
    assert.equal(calibration(games), multiplier);
  // A first even game moves about 250 × 1.7 × 0.5.
  assert.deepEqual(ratingChanges(1000, 1000, 0), { win: 213, loss: -212 });
  assert.deepEqual(ratingChanges(1000, 1000, 10), { win: 163, loss: -162 });
  assert.deepEqual(ratingChanges(1000, 1000, 25), { win: 125, loss: -125 });
});
void test('Travelers are rated against every other seat; guests count as 1000 but never change', () => {
  const seats = snapshotRatings(
    [
      {
        player: 'a',
        account: 'a',
        team: 'good',
        rating: 1600,
        rankedGames: 30,
      },
      {
        player: 'g',
        account: null,
        team: 'good',
        rating: 1000,
        rankedGames: 0,
      },
      {
        player: 'e',
        account: 'e',
        team: 'evil',
        rating: 1400,
        rankedGames: 30,
      },
      {
        player: 't',
        account: 't',
        team: 'neutral',
        rating: 1200,
        rankedGames: 30,
      },
    ],
    true,
  );
  const [good, guest, evil, traveler] = seats;
  assert.equal(traveler.opponentRating, (1600 + 1000 + 1400) / 3);
  assert.equal(traveler.teamRating, null);
  assert.deepEqual(
    { win: traveler.win, loss: traveler.loss },
    ratingChanges(1200, 4000 / 3, 30),
  );
  assert.ok(traveler.win > 0 && traveler.rated);
  // Good and Evil ignore Travelers; the guest counts at 1000.
  assert.equal(good.opponentRating, 1400);
  assert.equal(good.teamRating, 1000);
  assert.equal(evil.opponentRating, (1600 + 1000) / 2);
  assert.deepEqual([guest.rated, guest.win, guest.loss], [false, 0, 0]);
});
void test('a Jester’s win doubles their gain and takes a quarter of each other seat’s loss; no other ending changes the formula', () => {
  const even = { win: 125, loss: -125 };
  assert.equal(eloChange(even, 'jester', true), 250);
  assert.equal(eloChange(even, 'jester', false), -31);
  for (const side of ['good', 'evil', null] as const) {
    assert.equal(eloChange(even, side, true), 125);
    assert.equal(eloChange(even, side, false), -125);
  }
  assert.equal(eloChange({ win: 0, loss: 0 }, 'jester', false), 0);
  assert.ok(Object.is(eloChange({ win: 1, loss: -1 }, 'jester', false), 0));
});
void test('the Jester’s own Win figure is doubled, and only once their card is turned over', () => {
  const preview = { rating: 1000, win: 125, loss: -125 };
  assert.equal(shownRating(preview, 'jester', true).win, 250);
  assert.equal(shownRating(preview, 'jester', false).win, 125);
  assert.equal(shownRating(preview, 'executioner', true).win, 125);
  assert.equal(shownRating(preview, 'jester', true).loss, -125);
});
void test('unrated seats and one-alignment tables change nobody', () => {
  const blocked = snapshotRatings(
    [
      {
        player: 'a',
        account: 'a',
        team: 'good',
        rating: 1000,
        rankedGames: 0,
        rated: false,
      },
      { player: 'b', account: 'b', team: 'evil', rating: 1000, rankedGames: 0 },
    ],
    true,
  );
  assert.deepEqual([blocked[0].win, blocked[0].loss], [0, 0]);
  assert.equal(blocked[1].win, 213);
  const oneSided = snapshotRatings(
    [
      { player: 'a', account: 'a', team: 'good', rating: 1000, rankedGames: 0 },
      { player: 'b', account: 'b', team: 'good', rating: 1000, rankedGames: 0 },
      {
        player: 't',
        account: 't',
        team: 'neutral',
        rating: 1000,
        rankedGames: 0,
      },
    ],
    true,
  );
  assert.ok(oneSided.every((p) => !p.rated && p.win === 0 && p.loss === 0));
});
void test('expectations use own rating and opposing team only', () => {
  const seats = snapshotRatings(
    [
      { player: 'a', account: 'a', team: 'good', rating: 1000, rankedGames: 0 },
      {
        player: 'b',
        account: 'b',
        team: 'good',
        rating: 9000,
        rankedGames: 30,
      },
      {
        player: 'c',
        account: 'c',
        team: 'evil',
        rating: 2000,
        rankedGames: 25,
      },
      {
        player: 'd',
        account: 'd',
        team: 'evil',
        rating: 4000,
        rankedGames: 25,
      },
    ],
    true,
  );
  assert.equal(seats[0].opponentRating, 3000);
  assert.equal(seats[0].teamRating, 9000);
  assert.equal(seats[1].opponentRating, 3000);
  assert.equal(seats[2].opponentRating, 5000);
  assert.notEqual(seats[0].win, seats[1].win);
  assert.equal(snapshotRatings([seats[0]], false)[0].opponentRating, null);
  assert.equal(snapshotRatings(seats, false)[0].win, 0);
});
void test('MVP pool includes each host vote and preserves fractional shares', () => {
  const shares = mvpShares(['a', 'b', 'c', 'd'], {
    a: ['b'],
    b: ['a'],
    c: ['a'],
    host: ['a', 'b', 'c'],
  });
  assert.equal(shares.a.xp, 50);
  assert.equal(shares.a.votes, 3);
  assert.equal(shares.b.xp, 100 / 3);
  assert.ok(
    Math.abs(Object.values(shares).reduce((sum, r) => sum + r.xp, 0) - 100) <
      1e-10,
  );
  assert.equal(mvpShares(['a', 'b'], {}).a.xp, 0);
  assert.equal(
    mvpShares(['a', 'b'], {
      a: ['a'],
      stranger: ['b'],
      host: ['b', 'b', 'invalid'],
    }).b.xp,
    100,
  );
});
void test('a game with no Storyteller counts the seats’ MVP votes exactly as a casual game does, and no host votes', () => {
  const players = ['a', 'b', 'c', 'd'];
  const seats = { a: ['b'], b: ['a'], c: ['a'] };
  // With no Storyteller's votes cast, the two kinds of game agree.
  assert.deepEqual(mvpShares(players, seats, false), mvpShares(players, seats));
  // Votes filed under the Storyteller count for nothing there.
  assert.deepEqual(
    mvpShares(players, { ...seats, host: ['a', 'b', 'c'] }, false),
    mvpShares(players, seats),
  );
  assert.equal(mvpShares(players, { host: ['a', 'b', 'c'] }, false).a.xp, 0);
  assert.equal(mvpShares(players, { host: ['a', 'b', 'c'] }).a.votes, 1);
  // Still one vote each, never for oneself, only from seats of the game.
  assert.equal(
    mvpShares(players, { a: ['a', 'b', 'c'], stranger: ['c'] }, false).b.votes,
    0,
  );
});
void test('exponential levels have exact boundaries and no arbitrary cap', () => {
  assert.equal(levelProgress(0).level, 1);
  assert.equal(levelProgress(499).level, 1);
  assert.equal(levelProgress(500).level, 2);
  assert.equal(levelProgress(500).required, 575);
  assert.equal(levelProgress(1074).level, 2);
  assert.equal(levelProgress(1075).level, 3);
  assert.ok(levelProgress(1e30).level > 400);
  assert.equal(levelProgress(-1).xp, 0);
  assert.equal(levelProgress(Number.NaN).level, 1);
});
void test('privacy allows self, honors each visibility and never bypasses blocks', () => {
  for (const visibility of ['public', 'friends', 'private'] as const) {
    assert.ok(canView(visibility, 'self'));
    assert.equal(canView(visibility, 'blocked'), false);
    assert.equal(canView(visibility, 'unavailable'), false);
  }
  assert.ok(canView('public', 'none'));
  assert.ok(canView('friends', 'friends'));
  assert.equal(canView('friends', 'none'), false);
  assert.equal(canView('private', 'friends'), false);
});
void test('ranked controls are host-only and previews never expose other seats or hidden calibration', () => {
  const g = newGame('RANKED', 'Host');
  g.players = [
    'mortician',
    'hoflibrarian',
    'teacher',
    'basilisk',
    'monster',
  ].map((role, i) => ({ ...newPlayer(`Seat ${i}`, i + 1), role, shown: role }));
  const host = { id: 'host', host: true },
    actor = { id: g.players[0].id, host: false };
  assert.throws(() =>
    execute(g, actor, { action: 'setRanked', ranked: true }, 1),
  );
  execute(g, host, { action: 'setRanked', ranked: true }, 1);
  g.bluffs = ['doctor', 'watchman', 'judge'];
  g.redHerring = g.players[0].id;
  execute(g, host, { action: 'start' }, 100);
  g.progression = {
    ranked: true,
    hostAccount: 'secret-host',
    seats: snapshotRatings(
      g.players.map((p, i) => ({
        player: p.id,
        account: `secret-account-${i}`,
        team: i < 3 ? 'good' : 'evil',
        rating: 1000,
        rankedGames: 0,
      })),
      true,
    ),
  };
  assert.throws(() =>
    execute(g, host, { action: 'setRanked', ranked: false }, 101),
  );
  assert.deepEqual(view(g, actor, 1, 101).ratingPreview, {
    rating: 1000,
    win: 213,
    loss: -212,
  });
  execute(g, host, { action: 'end', winner: 'good' }, 200);
  assert.ok(!JSON.stringify(view(g, actor, 1, 200)).includes('secret-account'));
  assert.ok(!JSON.stringify(view(g, actor, 1, 200)).includes('rankedGames'));
});
void test('the game-end reward shows Elo only for rated seats and Travelers by their own goal', () => {
  const g = newGame('RATED', 'Host');
  g.players = [
    'mortician',
    'executioner',
    'teacher',
    'basilisk',
    'monster',
  ].map((role, i) => ({ ...newPlayer(`Seat ${i}`, i + 1), role, shown: role }));
  const host = { id: 'host', host: true };
  g.bluffs = ['doctor', 'watchman', 'judge'];
  g.redHerring = g.players[0].id;
  execute(
    g,
    host,
    {
      action: 'start',
      override: true,
      ['charge_' + g.players[1].id]: g.players[0].id,
    },
    100,
  );
  g.progression = {
    ranked: true,
    hostAccount: null,
    seats: snapshotRatings(
      g.players.map((p, i) => ({
        player: p.id,
        account: i === 4 ? null : `account-${i}`,
        team: i === 1 ? 'neutral' : i < 3 ? 'good' : 'evil',
        rating: 1000,
        rankedGames: 0,
      })),
      true,
    ),
  };
  // The Executioner's target was executed: their own goal succeeded.
  g.hms!.travelerWins = [g.players[1].id];
  execute(g, host, { action: 'end', winner: 'evil' }, 200);
  const reward = (i: number) =>
    view(g, { id: g.players[i].id, host: false }, 1, 200).recaps.at(-1)
      ?.myReward;
  assert.equal(reward(1)?.eloDelta, 213, 'the Executioner met their goal');
  assert.equal(reward(0)?.eloDelta, -212);
  assert.equal(reward(4)?.eloDelta, null, 'guests show no Elo change');
  assert.equal(
    view(g, { id: g.players[4].id, host: false }, 1, 200).ratingPreview,
    null,
  );
});
void test('a casual game the AI Storyteller ran shows each seat the reward a casual game a person ran shows it, and no Storyteller’s reward', () => {
  const g = newGame('CASUAL', 'Host');
  g.players = ['mortician', 'teacher', 'judge', 'basilisk', 'monster'].map(
    (role, i) => ({ ...newPlayer(`Seat ${i}`, i + 1), role, shown: role }),
  );
  const host = { id: 'host', host: true };
  g.bluffs = ['doctor', 'watchman', 'executioner'];
  g.redHerring = g.players[0].id;
  execute(g, host, { action: 'start' }, 100);
  g.ranked = false;
  g.progression = {
    ranked: false,
    hostAccount: null,
    seats: snapshotRatings(
      g.players.map((p, i) => ({
        player: p.id,
        account: i === 4 ? null : `account-${i}`,
        team: i < 3 ? 'good' : 'evil',
        rating: 1200,
        rankedGames: 3,
      })),
      false,
    ),
  };
  execute(g, host, { action: 'end', winner: 'good' }, 200);
  g.mvpVotes = { [g.players[0].id]: [g.players[1].id] };
  const ai = structuredClone(g);
  ai.automatic = { organizer: ai.players[0].id, account: 'account-0' };
  const reward = (game: typeof g, id: string) =>
    view(game, { id, host: id === 'host' }, 1, 200).recaps.at(-1)?.myReward;
  for (const [i, p] of g.players.entries()) {
    assert.deepEqual(reward(ai, p.id), reward(g, p.id));
    assert.deepEqual(reward(ai, p.id), {
      baseXp: i < 3 ? 150 : 100,
      mvpXp: i === 1 ? 100 : 0,
      xp: (i < 3 ? 150 : 100) + (i === 1 ? 100 : 0),
      eloDelta: null,
      saved: i !== 4,
    });
  }
  // A person who ran the game is shown a Storyteller's XP. At the
  // server's table nobody is.
  assert.equal(reward(g, 'host')?.baseXp, 300);
  assert.equal(reward(ai, 'host'), null);
});
