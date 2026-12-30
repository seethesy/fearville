import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, newPlayer } from '../lib/game/types.ts';
import { execute } from '../lib/game/engine.ts';
import { newAutomaticGame } from '../lib/game/storyteller/table.ts';
import {
  deriveResult,
  gameID,
  gameOutcome,
  winnerOf,
  normalizeHandle,
  validStars,
  text,
  ratingBlock,
  RATING_WINDOW,
  HOST_XP,
  NO_STORYTELLER_TO_RATE,
} from '../lib/social/derive.ts';
import { migratedD1 } from './sqlite-d1.ts';
import { workerEnvironment } from './worker-modules.ts';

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

void test('a game the AI Storyteller ran records the same seats as a game a person ran, with no Storyteller', () => {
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
  // Either is rated exactly when it started as a rated game.
  for (const ranked of [true, false])
    for (const g of [ai, human]) {
      g.progression = { ranked, hostAccount: null, seats: [] };
      assert.equal(deriveResult(g, 50, 200)!.ranked, ranked);
    }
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

const { socialView, profileView, tableView } =
  await import('../lib/social/view.ts');
const { incomingInvites, sessionInvites } =
  await import('../lib/social/invites.ts');
const { sendRequest } = await import('../lib/social/friends.ts');
const { statsFor } = await import('../lib/social/stats.ts');
const { setPrivacy } = await import('../lib/social/privacy.ts');
const { markLeft, markSeen, ONLINE_FOR } =
  await import('../lib/accounts/presence.ts');
const { saveSettings } = await import('../lib/accounts/profile.ts');
const { ratingForGame } = await import('../lib/social/ratings.ts');
const { profileDefaults, saveProfile } =
  await import('../lib/accounts/profile.ts');

const ACCOUNT_NAME = 'Legal Name';
/** A database where every account's sign-in name is `ACCOUNT_NAME` + its id. */
function town(ids: string[], friends: [string, string, string][] = []) {
  const { db, sqlite } = migratedD1();
  workerEnvironment.DB = db;
  for (const id of ids)
    sqlite
      .prepare(
        "INSERT INTO accounts(id,name,email,created,role,handle) VALUES (?,?,?,0,'player',?)",
      )
      .run(id, `${ACCOUNT_NAME} ${id}`, `${id}@example.invalid`, `h_${id}`);
  for (const [from, to, status] of friends)
    sqlite
      .prepare(
        'INSERT INTO friendships(requester,addressee,status,created,updated) VALUES (?,?,?,1,1)',
      )
      .run(from, to, status);
  return sqlite;
}
const AVATAR = 'scarf:sea';

void test('an invitation to a table the AI Storyteller runs says whether its next game is rated', async () => {
  const sqlite = town(['me', 'friend'], [['friend', 'me', 'accepted']]);
  const { game } = newAutomaticGame('ABCDEF', 'Friend', 'friend');
  sqlite
    .prepare(
      'INSERT INTO sessions(code,state,version,created) VALUES (?,?,1,0)',
    )
    .run('ABCDEF', JSON.stringify(game));
  sqlite.exec(
    "INSERT INTO session_invites(id,code,sender,recipient,status,created,expires) VALUES ('in','ABCDEF','friend','me','pending',0,2000)",
  );
  const casual = async () =>
    (await incomingInvites('me', 1000))[0].automatic?.casual;
  assert.equal(await casual(), false);
  sqlite
    .prepare('UPDATE sessions SET state=?')
    .run(JSON.stringify({ ...game, unrated: true }));
  assert.equal(await casual(), true);
});

void test('other players see the display name, or the username, and never the account name', async () => {
  const sqlite = town(
    ['me', 'friend', 'asks', 'asked', 'blocked', 'stranger'],
    [
      ['friend', 'me', 'accepted'],
      ['asks', 'me', 'pending'],
      ['me', 'asked', 'pending'],
      ['me', 'blocked', 'blocked'],
    ],
  );
  const now = 1000;
  const g = newGame('ABCDEF', 'Host');
  sqlite
    .prepare(
      'INSERT INTO sessions(code,state,version,created) VALUES (?,?,1,0)',
    )
    .run('ABCDEF', JSON.stringify(g));
  const invited = sqlite.prepare(
    "INSERT INTO session_invites(id,code,sender,recipient,status,created,expires) VALUES (?,'ABCDEF',?,?,'pending',0,?)",
  );
  invited.run('in', 'friend', 'me', now * 1000);
  invited.run('out', 'me', 'friend', now * 1000);
  sqlite.exec(
    "INSERT INTO games(id,code,host_account,host_name,winner,reason,players,days,nights,started,ended,script) VALUES ('g','ABCDEF','friend','Host','good','Good',1,1,1,0,1,'horrors');" +
      "INSERT INTO game_players(game,player,account,name,role,team,won,alive) VALUES ('g','p','me','Seat','judge','good',1,1)",
  );
  const answers = async () => ({
    social: await socialView('me', now),
    incoming: await incomingInvites('me', now),
    sent: await sessionInvites('ABCDEF', now),
    table: await tableView('me', 'ABCDEF', now),
    rating: await ratingForGame('me', 'g', now),
    friend: await profileView('me', 'h_friend'),
    stranger: await profileView('me', 'h_stranger'),
  });
  const before = await answers();
  assert.ok(!JSON.stringify(before).includes(ACCOUNT_NAME));
  assert.equal(before.social.friends[0].name, 'h_friend');
  assert.equal(before.rating?.storyteller?.name, 'h_friend');

  for (const id of ['friend', 'asks', 'asked', 'blocked', 'stranger'])
    await saveProfile(id, { lobbyName: 'Shown ' + id, avatar: AVATAR });
  const after = await answers();
  assert.ok(!JSON.stringify(after).includes(ACCOUNT_NAME));
  const { social } = after;
  assert.deepEqual(
    [social.friends, social.incoming, social.outgoing, social.blocked].map(
      ([a]) => [a.name, a.handle],
    ),
    ['friend', 'asks', 'asked', 'blocked'].map((id) => [
      'Shown ' + id,
      'h_' + id,
    ]),
  );
  assert.deepEqual(
    [
      after.incoming[0].sender.name,
      after.sent[0].name,
      after.table.friends[0].name,
      after.rating?.storyteller?.name,
      after.friend.account.name,
      after.stranger.account.name,
    ],
    [
      'Shown friend',
      'Shown friend',
      'Shown friend',
      'Shown friend',
      'Shown friend',
      'Shown stranger',
    ],
  );
  // What a search answers.
  const found = await sendRequest('me', 'h_stranger', now);
  assert.ok(!JSON.stringify(found).includes(ACCOUNT_NAME));
  assert.equal(found.account.name, 'Shown stranger');
});

void test('friends stand in the order of the names they are shown under', async () => {
  town(
    ['me', 'a', 'b', 'c'],
    [
      ['me', 'a', 'accepted'],
      ['b', 'me', 'accepted'],
      ['me', 'c', 'accepted'],
    ],
  );
  await saveProfile('a', { lobbyName: 'zoe', avatar: AVATAR });
  await saveProfile('b', { lobbyName: 'Yann', avatar: AVATAR });
  const { friends } = await socialView('me', 1000);
  assert.deepEqual(
    friends.map((f) => f.name),
    ['h_c', 'Yann', 'zoe'],
  );
});

void test('a seat falls back to the username until a display name is saved', async () => {
  town(['me']);
  assert.equal((await profileDefaults('me', 'h_me')).lobbyName, 'h_me');
  await saveProfile('me', { lobbyName: ' Ash ', avatar: AVATAR });
  assert.equal((await profileDefaults('me', 'h_me')).lobbyName, 'Ash');
});

const HOUR = 3_600_000;
const friendOf = async (now: number) =>
  (await socialView('me', now)).friends[0];

void test('a friend is online while they are here, and afterwards last seen when they left', async () => {
  town(['me', 'f'], [['me', 'f', 'accepted']]);
  assert.equal((await friendOf(HOUR)).online, false);
  assert.ok(!('lastSeen' in (await friendOf(HOUR))), 'never here');

  await markSeen('f', HOUR).run();
  assert.equal((await friendOf(HOUR + 1000)).online, true);
  await markLeft('f', HOUR + 1000).run();
  const left = await friendOf(HOUR + 1000);
  assert.equal(left.online, false, 'away at once');
  assert.ok(HOUR + 1000 - left.lastSeen! <= ONLINE_FOR);
  const later = await friendOf(3 * HOUR);
  assert.equal(later.online, false);
  assert.ok(Math.abs(3 * HOUR - later.lastSeen! - 2 * HOUR) <= ONLINE_FOR);
  // Leaving again, much later, does not count as having been here.
  await markLeft('f', 3 * HOUR).run();
  assert.equal((await friendOf(3 * HOUR)).lastSeen, later.lastSeen);
});

void test('hiding the online status hides the time too, and showing it again tells nothing of the time between', async () => {
  town(['me', 'f'], [['me', 'f', 'accepted']]);
  await markSeen('f', HOUR).run();
  await saveSettings('f', { showOnline: false });
  await markSeen('f', 2 * HOUR).run();
  const hidden = await friendOf(2 * HOUR);
  assert.equal(hidden.online, false);
  assert.ok(!('lastSeen' in hidden));

  await saveSettings('f', { showOnline: true });
  const shown = await friendOf(2 * HOUR);
  assert.equal(shown.online, false);
  assert.ok(!('lastSeen' in shown));
  await markSeen('f', 3 * HOUR).run();
  assert.equal((await friendOf(3 * HOUR)).online, true);
});

/** `n` finished games for `account`, won and lost in turn. */
function played(
  sqlite: ReturnType<typeof town>,
  account: string,
  deltas: number[],
) {
  deltas.forEach((delta, i) => {
    const id = `${account}-${i}`;
    sqlite
      .prepare(
        "INSERT INTO games(id,code,host_account,host_name,winner,reason,players,days,nights,started,ended,script,ranked,host_xp) VALUES (?,'X',NULL,'Host','good','Good',1,1,1,0,?,'horrors',1,0)",
      )
      .run(id, i + 1);
    sqlite
      .prepare(
        "INSERT INTO game_players(game,player,account,name,role,team,won,alive,base_xp,mvp_xp,elo_delta) VALUES (?,'p',?,'Seat','judge','good',?,1,400,0,?)",
      )
      .run(id, account, Number(delta > 0), delta);
  });
}

void test("a friend's level, Elo and win rate match their own record, and are missing when private", async () => {
  const sqlite = town(['me', 'f'], [['f', 'me', 'accepted']]);
  assert.deepEqual(
    { ...(await friendOf(1)), id: '', name: '' },
    {
      id: '',
      name: '',
      handle: 'h_f',
      avatar: (await friendOf(1)).avatar,
      since: 1,
      online: false,
      level: 1,
      elo: 1000,
      peakElo: 1000,
      winRate: null,
      together: 0,
      lastPlayed: null,
    },
  );
  played(sqlite, 'f', [200, 150, -180, -40, 60, -30]);
  sqlite.exec(
    "INSERT INTO games(id,code,host_account,host_name,winner,reason,players,days,nights,started,ended,script,host_xp) VALUES ('told','X','f','Host','good','Good',1,1,1,0,9,'horrors',300);" +
      "INSERT INTO admin_progression(account,xp_offset) VALUES ('f',50)",
  );
  const own = await statsFor('f');
  const friend = await friendOf(1);
  assert.deepEqual(
    [friend.level, friend.elo, friend.peakElo, friend.winRate],
    [own.progression.level, own.elo, own.peakElo, own.winRate],
  );
  assert.deepEqual(
    [friend.elo, friend.peakElo, friend.winRate],
    [1160, 1350, 50],
  );
  assert.ok(friend.level! > 1);

  await setPrivacy('f', { stats: 'private' });
  const hidden = await friendOf(1);
  for (const key of ['level', 'elo', 'peakElo', 'winRate'])
    assert.ok(!(key in hidden), key);
});

void test('requests bring the picture the other player uses', async () => {
  town(
    ['me', 'a', 'b'],
    [
      ['a', 'me', 'pending'],
      ['me', 'b', 'pending'],
    ],
  );
  await saveProfile('a', { lobbyName: 'A', avatar: 'witch:moss' });
  const { incoming, outgoing } = await socialView('me', 1);
  assert.equal(incoming[0].avatar, 'witch:moss');
  assert.ok(outgoing[0].avatar, 'the default picture');
});

void test('a hundred friends take no more queries than one', async () => {
  const count = async (friends: number) => {
    const ids = Array.from({ length: friends }, (_, i) => 'f' + i);
    town(
      ['me', ...ids],
      ids.map((id) => ['me', id, 'accepted']),
    );
    const db = workerEnvironment.DB as D1Database;
    let queries = 0;
    workerEnvironment.DB = {
      prepare: (sql: string) => {
        queries++;
        return db.prepare(sql);
      },
    };
    assert.equal((await socialView('me', 1)).friends.length, friends);
    return queries;
  };
  assert.equal(await count(100), await count(1));
});

void test('a finished game ended in its own word for each way it can end', () => {
  const word = (
    won: number | null,
    team: string | null,
    storyteller = false,
    winner = 'good',
  ) => gameOutcome({ won, team, storyteller, winner }).word;
  assert.deepEqual(
    [
      word(1, 'good'),
      word(0, 'evil'),
      word(1, 'neutral'),
      word(0, 'neutral'),
      word(null, null, true),
      // Nobody else has a part in a Jester's win.
      word(1, 'neutral', false, 'jester'),
      word(0, 'neutral', false, 'jester'),
      word(0, 'good', false, 'jester'),
    ],
    ['Won', 'Lost', 'Won', 'Neutral', 'Ran', 'Won', 'Lost', 'Lost'],
  );
});

void test('only an own game that can still be rated says so', async () => {
  const sqlite = town(['me', 'host'], [['me', 'host', 'accepted']]);
  played(sqlite, 'me', [1, 1, 1, 1, 1, 1]);
  const now = 30 * 24 * HOUR;
  const change = (n: number, set: string) =>
    sqlite.exec(`UPDATE games SET ${set} WHERE id='me-${n}'`);
  for (let n = 0; n < 6; n++)
    change(n, `host_account='host',ended=${now - RATING_WINDOW + 1}`);
  change(1, `ended=${now - RATING_WINDOW}`);
  change(2, 'host_account=NULL');
  change(3, "host_account='me'");
  change(4, `recap='{"storyteller":"ai"}'`);
  sqlite.exec(
    `INSERT INTO storyteller_ratings(game,rater,storyteller,stars,comment,created) VALUES ('me-5','me','host',4,'',1)`,
  );
  const { recent } = await socialView('me', now);
  assert.equal(recent.length, 6);
  assert.deepEqual(
    recent.filter((g) => g.canRate).map((g) => g.id),
    ['me-0'],
  );
  // Another player's list never tells what its owner rated.
  const seen = await profileView('host', 'h_me');
  assert.equal(seen.recent?.length, 6);
  assert.ok(seen.recent.every((g) => !('canRate' in g)));
  for (const key of ['host', 'played', 'ai', 'rated'])
    assert.ok(!(key in seen.recent[0]), key);
});

void test('a saved scene reaches friends beside an avatar every page can read', async () => {
  const sqlite = town(['me', 'f'], [['me', 'f', 'accepted']]);
  const save = (part: Record<string, unknown>) =>
    saveProfile('f', { lobbyName: 'Fern', ...part });
  const shown = async () => {
    const friend = await friendOf(HOUR);
    const { account } = await profileView('me', 'h_f');
    const { avatar, backdrop } = await profileDefaults('f');
    assert.deepEqual([friend.avatar, friend.backdrop], [avatar, backdrop]);
    assert.deepEqual([account.avatar, account.backdrop], [avatar, backdrop]);
    return [avatar, backdrop];
  };
  await save({ avatar: 'witch:moss' });
  assert.deepEqual(await shown(), ['witch:moss', undefined]);
  await save({ avatar: 'witch:moss', backdrop: 'library' });
  assert.deepEqual(await shown(), ['witch:moss', 'library']);
  // A page that knows no scenes saves a new color and keeps the scene.
  await save({ avatar: 'witch:gold' });
  assert.deepEqual(await shown(), ['witch:gold', 'library']);
  await assert.rejects(
    save({ avatar: 'witch:gold', backdrop: 'beach' }),
    /backgrounds shown/,
  );
  await save({ avatar: 'witch:gold', backdrop: 'moonrise' });
  assert.deepEqual(await shown(), ['witch:gold', undefined]);

  // The Storyteller's own, as the table saw it, when a player rates them.
  sqlite.exec(
    `INSERT INTO games(id,code,host_account,host_name,winner,reason,players,days,nights,started,ended,script,recap) VALUES ('g','ABCDEF','f','Fern','good','Good',1,1,1,0,1,'horrors','{"hostAvatar":"witch:gold","hostBackdrop":"gate"}');` +
      "INSERT INTO game_players(game,player,account,name,role,team,won,alive) VALUES ('g','p','me','Seat','judge','good',1,1)",
  );
  const rating = await ratingForGame('me', 'g', 1000);
  assert.equal(rating?.hostAvatar, 'witch:gold');
  assert.equal(rating?.hostBackdrop, 'gate');
});
