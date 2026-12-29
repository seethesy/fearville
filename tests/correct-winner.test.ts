// The Storyteller announces the winners and can correct them until the next
// lobby opens: the corrected result stands everywhere as if it had been
// announced first, and no game ever counts twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execute } from '../lib/game/engine.ts';
import { newGame, newPlayer, type Command } from '../lib/game/types.ts';
import { controls } from '../lib/game/view/controls.ts';
import { view } from '../lib/game/view.ts';
import { effectful, settleEffects } from '../lib/social/records.ts';
import { snapshotRatings } from '../lib/social/progression.ts';
import { migratedD1 } from './sqlite-d1.ts';

const host = { id: 'host', host: true };
const STARTED = 1000;

/**
 * A table on its first night with a Mortician, a Teacher, a Judge, a Basilisk
 * and a Monster, then an Executioner who met their goal and a Drifter who has
 * died. Every command goes through the result records like a commit does.
 */
function table(ranked: boolean, seventh: 'drifter' | 'jester' = 'drifter') {
  const { db, sqlite } = migratedD1();
  const g = newGame('ENDING', 'Host');
  g.players = [
    'mortician',
    'teacher',
    'judge',
    'basilisk',
    'monster',
    'executioner',
    'jester',
  ].map((role, i) => ({
    ...newPlayer(`Seat ${i + 1}`, i + 1),
    id: `p${i + 1}`,
    role,
    shown: role,
  }));
  g.bluffs = ['doctor', 'watchman', 'vigilante'];
  execute(
    g,
    host,
    { action: 'start', override: true, charge_p6: 'p1' },
    STARTED,
  );
  // The Drifter is retired: a table saved with one still plays.
  g.players[6].role = g.players[6].shown = seventh;
  g.players[6].alive = seventh === 'jester';
  g.hms!.travelerWins = ['p6'];
  g.ranked = ranked;
  g.progression = {
    ranked,
    hostAccount: 'teller',
    seats: snapshotRatings(
      g.players.map((p, i) => ({
        player: p.id,
        account: `a${i + 1}`,
        team: i < 3 ? 'good' : i < 5 ? 'evil' : 'neutral',
        rating: 1000 + i * 10,
        rankedGames: 0,
      })),
      ranked,
    ),
  };
  for (const id of ['teller', ...g.players.map((_, i) => `a${i + 1}`)])
    sqlite
      .prepare(
        "INSERT INTO accounts(id,name,email,created,role,handle) VALUES (?,?,?,0,'player',?)",
      )
      .run(id, id, `${id}@example.invalid`, `h_${id}`);
  sqlite
    .prepare(
      "INSERT INTO sessions(code,state,version,created) VALUES ('ENDING','{}',1,0)",
    )
    .run();
  let now = STARTED;
  return {
    g,
    db,
    async run(c: Command, actor = host) {
      now += 1000;
      const before = structuredClone(g);
      const said = execute(g, actor, c, now);
      if (effectful(before, g, c.action))
        await settleEffects(
          db,
          g,
          {
            before: before.phase,
            started: before.gameStartedAt ?? 0,
            action: c.action,
            now,
          },
          0,
        );
      return said;
    },
    /** What the records hold, without the ids that differ by nature. */
    records() {
      const rows = (sql: string) => sqlite.prepare(sql).all();
      return {
        games: rows('SELECT id,winner,reason,ranked,host_xp FROM games'),
        players: rows(
          'SELECT player,account,team,won,base_xp,mvp_xp,mvp_votes,elo_delta FROM game_players ORDER BY player',
        ),
        recap: rows('SELECT recap FROM games').map((r) => {
          const recap = JSON.parse(String(r.recap));
          return {
            winner: recap.winner,
            travelerWins: recap.travelerWins,
            votes: recap.votes,
            told: recap.decisions.map((d: { text: string }) => d.text),
          };
        }),
      };
    },
  };
}
const field = (g: ReturnType<typeof newGame>, key: string) =>
  controls(g, host)
    .find((c) => c.action === 'end')
    ?.fields.find((f) => f.key === key);
const winners = (g: ReturnType<typeof newGame>, id: string) =>
  view(g, { id, host: id === 'host' }, 1, 5000).recaps.at(-1)?.winners;

void test('no side is chosen beforehand, and each Traveler has what the rules say', () => {
  const { g } = table(false);
  assert.equal(field(g, 'winner')?.value, '');
  assert.equal(field(g, 'traveler_p6')?.value, true, 'met their goal');
  assert.equal(field(g, 'traveler_p7')?.value, false, 'the Drifter is dead');
  assert.throws(
    () => execute(g, host, { action: 'end', winner: '' }, 2000),
    /Choose a winning team/,
  );
  g.players[6].alive = true;
  assert.equal(field(g, 'traveler_p7')?.value, true, 'alive as the game ends');
});

void test('a Traveler the Storyteller adds wins for every player and in the recap, and one they take out does not', async () => {
  const t = table(false);
  const { g } = t;
  await t.run({
    action: 'end',
    winner: 'evil',
    traveler_p6: false,
    traveler_p7: true,
    // Nobody else moves between winning and losing.
    traveler_p1: true,
  });
  assert.equal(g.winner, 'Evil · Travelers: Seat 7 (Drifter) also win');
  for (const viewer of ['host', 'p1', 'p7'])
    assert.deepEqual(winners(g, viewer), ['p4', 'p5', 'p7']);
  assert.deepEqual(
    t
      .records()
      .players.filter((p) => p.won)
      .map((p) => p.player),
    ['p4', 'p5', 'p7'],
  );
  const told = g.decisions!.at(-1)!.text;
  assert.match(told, /Seat 7 \(Drifter\) wins, by the Storyteller’s decision/);
  assert.doesNotMatch(told, /Seat 6/);
});

void test('without a word about the Travelers, the rules decide', async () => {
  const t = table(false);
  await t.run({ action: 'end', winner: 'good' });
  assert.equal(t.g.winner, 'Good · Travelers: Seat 6 (Executioner) also win');
  assert.deepEqual(winners(t.g, 'p2'), ['p1', 'p2', 'p3', 'p6']);
});

for (const ranked of [true, false])
  void test(`correcting ${ranked ? 'a ranked' : 'an unranked'} game leaves every record as if the right side had been announced first`, async () => {
    const travelers = { traveler_p6: false, traveler_p7: true };
    const right = table(ranked);
    await right.run({ action: 'end', winner: 'evil', ...travelers });

    const t = table(ranked);
    await t.run({ action: 'end', winner: 'good' });
    const wrong = t.records();
    assert.equal(field(t.g, 'winner')?.value, 'good');
    assert.equal(field(t.g, 'traveler_p6')?.value, true);
    const ended = t.g.gameEndedAt;
    await t.run({ action: 'end', winner: 'evil', ...travelers });
    assert.equal(t.g.phase, 'ended');
    assert.equal(t.g.gameEndedAt, ended, 'the length of the game stays');
    assert.notDeepEqual(t.records(), wrong);
    // The one ending in the recap is the corrected one.
    const told = (r: ReturnType<typeof t.records>) => ({
      ...r,
      recap: r.recap.map((x) => ({
        ...x,
        told: x.told.map((text: string) => text.split('\n')[0]),
      })),
    });
    assert.deepEqual(told(t.records()), told(right.records()));
    const elo = t.records().players.map((p) => Number(p.elo_delta));
    if (ranked) assert.ok(elo[3] > 0 && elo[0] < 0);
    else assert.deepEqual(new Set(elo), new Set([0]));

    // Twice, back again: still one game, with the first result.
    await t.run({ action: 'end', winner: 'good' });
    await t.run({
      action: 'end',
      winner: 'good',
      traveler_p6: true,
      traveler_p7: false,
    });
    assert.deepEqual(t.records().players, wrong.players);
    assert.equal(t.records().games.length, 1);
  });

void test('correcting from the Jester to Good and back writes the records and the Elo of each ending', async () => {
  const good = table(true, 'jester');
  await good.run({ action: 'end', winner: 'good' });
  const asGood = good.records();

  const t = table(true, 'jester');
  const seats = t.g.progression!.seats;
  await t.run({ action: 'overridePhase', phase: 'dayReview' });
  await t.run({ action: 'execute', target: 'p7', resolve: true });
  assert.equal(t.g.phase, 'ended');
  const asJester = t.records();
  assert.equal(asJester.games[0].winner, 'jester');
  // One winner: the Executioner who had met their goal has lost too.
  assert.deepEqual(
    asJester.players.map((p) => p.won),
    [0, 0, 0, 0, 0, 0, 1],
  );
  assert.deepEqual(
    asJester.players.map((p) => p.elo_delta),
    seats.map((s, i) => (i === 6 ? 2 * s.win : Math.round(s.loss / 4))),
  );
  assert.equal(field(t.g, 'winner')?.value, 'jester');
  assert.equal(field(t.g, 'traveler_p6')?.value, true, 'their goal is kept');

  await t.run({ action: 'end', winner: 'good' });
  assert.equal(t.g.winner, 'Good · Travelers: Seat 6 (Executioner) also win');
  assert.deepEqual(t.records().players, asGood.players);
  await t.run({ action: 'end', winner: 'jester' });
  assert.equal(t.g.winner, 'Jester · Seat 7');
  assert.deepEqual(t.records().players, asJester.players);
  assert.equal(t.records().games.length, 1);
  const { told } = t.records().recap[0];
  assert.equal(told.filter((x: string) => /wins alone/.test(x)).length, 1);
  assert.ok(!told.some((x: string) => /Good wins/.test(x)));

  // Undoing back to before the execution takes the game out of the records.
  for (let i = 0; i < 3; i++) await t.run({ action: 'undo' });
  assert.equal(t.g.phase, 'dayReview');
  assert.equal(t.records().games.length, 0);
});

void test('without a Jester in play nobody can name one the winner', () => {
  const { g } = table(false);
  assert.throws(
    () => execute(g, host, { action: 'end', winner: 'jester' }, 2000),
    /Choose a winning team/,
  );
});

void test('MVP votes stay through a correction, and through taking it back', async () => {
  const t = table(true);
  await t.run({ action: 'end', winner: 'good' });
  const recap = view(t.g, host, 1, 5000).recaps.at(-1)!.id;
  await t.run({ action: 'mvpVote', recap, player: 'p2' });
  await t.run(
    { action: 'mvpVote', recap, player: 'p1' },
    { id: 'p2', host: false },
  );
  await t.run({ action: 'end', winner: 'evil' });
  const votes = { host: ['p2'], p2: ['p1'] };
  assert.deepEqual(t.g.mvpVotes, votes);
  await t.run({ action: 'mvpVote', recap, player: 'p4' });
  await t.run({ action: 'undo' });
  assert.equal(t.g.phase, 'ended');
  assert.match(t.g.winner, /^Good/);
  assert.deepEqual(t.g.mvpVotes, { ...votes, host: ['p2', 'p4'] });
  assert.equal(t.records().games[0].winner, 'good');
  assert.deepEqual(
    t.records().players.map((p) => p.mvp_votes),
    [1, 1, 0, 1, 0, 0, 0],
  );
});

void test('undoing the ending takes the record out, and announcing it again counts the game once', async () => {
  const t = table(true);
  const before = structuredClone(t.g);
  await t.run({ action: 'end', winner: 'good' });
  await t.run({ action: 'end', winner: 'evil' });
  await t.run({ action: 'undo' });
  await t.run({ action: 'undo' });
  assert.equal(t.g.phase, 'night');
  assert.equal(t.g.winner, before.winner);
  assert.deepEqual(t.g.players, before.players);
  assert.deepEqual(t.g.hms?.travelerWins, before.hms?.travelerWins);
  assert.equal(t.records().games.length, 0);
  assert.equal(t.records().players.length, 0);
  await t.run({ action: 'end', winner: 'evil' });
  assert.equal(t.records().games.length, 1);
  assert.equal(t.records().players.length, 7);
});

void test('once the next lobby is open, or an administrator has canceled the game, nothing is left to correct', async () => {
  const t = table(false);
  await t.run({ action: 'end', winner: 'good' });
  const canceled = structuredClone(t.g);
  canceled.winner = 'Canceled by administration';
  assert.equal(field(canceled, 'winner'), undefined);
  assert.throws(
    () => execute(canceled, host, { action: 'end', winner: 'good' }, 9000),
    /canceled/,
  );
  const recap = view(t.g, host, 1, 5000).recaps.at(-1)!.id;
  await t.run({ action: 'returnLobby', recap });
  assert.equal(field(t.g, 'winner'), undefined);
  assert.equal(t.records().games[0].winner, 'good');
});

void test('going back three decisions gives the same table as three undos', () => {
  const { g } = table(false);
  execute(g, host, { action: 'overridePhase', phase: 'discussion' }, 2000);
  execute(
    g,
    host,
    {
      action: 'edit',
      player: 'p2',
      name: 'Seat 2',
      role: 'teacher',
      shown: 'teacher',
      alive: false,
    },
    3000,
  );
  execute(g, host, { action: 'overridePhase', phase: 'nomination' }, 4000);
  execute(g, host, { action: 'end', winner: 'evil' }, 5000);
  assert.deepEqual(
    g.history.slice(-3).map((h) => h.text),
    ['Edit Seat 2', 'Go to Nominations', 'Announce winners'],
  );
  const after = (back: (g: ReturnType<typeof newGame>) => void) => {
    const copy = structuredClone(g);
    back(copy);
    const { messages: _messages, log: _log, ...kept } = copy;
    return kept;
  };
  const undone = after((copy) => {
    for (const at of [6000, 7000, 8000])
      execute(copy, host, { action: 'undo' }, at);
  });
  const rewound = after((copy) =>
    execute(
      copy,
      host,
      { action: 'rewind', history: copy.history.at(-3)!.id },
      8000,
    ),
  );
  assert.equal(undone.phase, 'discussion');
  assert.equal(undone.players[1].alive, true);
  assert.deepEqual(rewound, undone);
});
