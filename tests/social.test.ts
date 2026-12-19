import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, newPlayer } from '../lib/game/types.ts';
import { execute } from '../lib/game/engine.ts';
import {
  deriveResult,
  gameID,
  winnerOf,
  normalizeHandle,
  validStars,
  text,
  ratingBlock,
  RATING_WINDOW,
  HOST_XP,
  NO_STORYTELLER_TO_RATE,
} from '../lib/social/derive.ts';

const host = { id: 'host', host: true };
function game(roles: string[]) {
  const g = newGame('ABCDEF', 'Host');
  g.players = roles.map((r, i) => ({
    ...newPlayer('Seat ' + (i + 1), i + 1),
    role: r,
    shown: r,
  }));
  g.bluffs = ['doctor', 'watchman', 'judge'];
  g.redHerring = g.players[0].id;
  return g;
}

void test('nothing is recorded before a game ends or for an abandoned lobby', () => {
  const g = game([
    'mortician',
    'hoflibrarian',
    'teacher',
    'basilisk',
    'monster',
  ]);
  assert.equal(deriveResult(g, 1, 2), null);
  execute(g, host, { action: 'end', winner: 'good' }, 100);
  assert.equal(g.phase, 'ended');
  assert.equal(deriveResult(g, 1, 2), null, 'ended from the lobby');
});

void test('a finished game records final alignment, roles, and the winner', () => {
  const g = game([
    'mortician',
    'hoflibrarian',
    'teacher',
    'basilisk',
    'monster',
  ]);
  execute(g, host, { action: 'start' }, 100);
  g.players[2].alive = false;
  execute(g, host, { action: 'end', winner: 'evil' }, 200);
  const record = deriveResult(g, 50, 200);
  assert.ok(record);
  assert.equal(record.id, gameID('ABCDEF', 50));
  assert.equal(record.winner, 'evil');
  assert.equal(record.reason, 'Evil');
  assert.equal(record.players, 5);
  assert.equal(record.nights, 1);
  assert.deepEqual(
    record.seats.map((s) => [s.role, s.team, s.won, s.alive]),
    [
      ['mortician', 'good', false, true],
      ['hoflibrarian', 'good', false, true],
      ['teacher', 'good', false, false],
      ['basilisk', 'evil', true, true],
      ['monster', 'evil', true, true],
    ],
  );
});

void test('a game the AI Storyteller ran records the same seats as a casual game a person ran, with no Storyteller', () => {
  const roles = ['mortician', 'hoflibrarian', 'teacher', 'basilisk', 'monster'];
  const end = (g: ReturnType<typeof game>) => {
    execute(g, host, { action: 'start' }, 100);
    g.players[2].alive = false;
    g.mvpVotes = { [g.players[0].id]: [g.players[1].id] };
    execute(g, host, { action: 'end', winner: 'good' }, 200);
    return g;
  };
  const human = end(game(roles));
  const ai = end(game(roles));
  // The same finished game, at a table the server runs.
  ai.players.forEach((p, i) => (p.id = human.players[i].id));
  ai.hostName = 'AI Storyteller';
  ai.automatic = { organizer: ai.players[0].id, account: 'organizer' };
  const [mine, theirs] = [ai, human].map((g) => deriveResult(g, 50, 200)!);
  assert.deepEqual(mine.seats, theirs.seats);
  // Only who ran the game differs.
  const { automatic, hostXp, hostName, ...result } = mine;
  const { automatic: byPerson, hostXp: earned, hostName: _, ...other } = theirs;
  assert.deepEqual(result, other);
  assert.deepEqual([automatic, hostXp, hostName], [true, 0, 'AI Storyteller']);
  assert.deepEqual([byPerson, earned], [false, HOST_XP]);
  assert.equal(HOST_XP, 300);
  // It is casual whatever a snapshot beside it claims.
  ai.progression = { ranked: true, hostAccount: 'somebody', seats: [] };
  human.progression = { ranked: true, hostAccount: 'somebody', seats: [] };
  assert.equal(deriveResult(ai, 50, 200)!.ranked, false);
  assert.equal(deriveResult(human, 50, 200)!.ranked, true);
});

void test('winner labels with rulings still map to a team', () => {
  assert.equal(winnerOf('Evil · Banshee execution'), 'evil');
  assert.equal(winnerOf('Good'), 'good');
  assert.equal(winnerOf(''), null);
});

void test('handles are normalized and validated', () => {
  assert.equal(normalizeHandle('@Art_Fan9 '), 'art_fan9');
  assert.throws(() => normalizeHandle('ab'));
  assert.throws(() => normalizeHandle('has space'));
  assert.throws(() => normalizeHandle('storyteller'));
  assert.throws(() => normalizeHandle({ toString: () => 'object' }));
  assert.equal(text({ a: 1 }), '');
  assert.equal(text('  padded  ', 3), 'pad');
});

void test('ratings accept whole stars from one to five', () => {
  assert.equal(validStars('4'), 4);
  assert.throws(() => validStars(0));
  assert.throws(() => validStars(2.5));
  assert.throws(() => validStars(6));
});

void test('Storyteller rating eligibility and its two-week window', () => {
  const base = { me: 'b', storyteller: 'a', played: true, ended: 0, now: 1 };
  assert.equal(ratingBlock(base), '');
  assert.match(ratingBlock({ ...base, storyteller: null }), /not linked/);
  assert.match(
    ratingBlock({ ...base, storyteller: 'b' }),
    /were the Storyteller/,
  );
  assert.match(ratingBlock({ ...base, played: false }), /Only players seated/);
  assert.equal(ratingBlock({ ...base, now: RATING_WINDOW - 1 }), '');
  assert.match(ratingBlock({ ...base, now: RATING_WINDOW }), /window/);
  // A game the AI Storyteller ran has nobody to rate, whoever asks.
  for (const input of [base, { ...base, storyteller: null }])
    assert.equal(
      ratingBlock({ ...input, automatic: true }),
      NO_STORYTELLER_TO_RATE,
    );
});
