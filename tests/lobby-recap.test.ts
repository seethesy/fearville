import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, newPlayer } from '../lib/game/types.ts';
import { execute, tasks } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { dealRoles, storytellerPicks } from './setup-picks.ts';
import { migratedD1 } from './sqlite-d1.ts';
import { workerEnvironment } from './worker-modules.ts';

const host = { id: 'host', host: true };
function setup() {
  const g = newGame('RECAPS', 'Storyteller');
  g.sandbox = true;
  g.players = ['mortician', 'teacher', 'judge', 'basilisk', 'monster'].map(
    (r, i) => ({ ...newPlayer(`Player ${i + 1}`, i + 1), role: r, shown: r }),
  );
  return g;
}
const actor = (id: string) => ({ id, host: false });
void test('all twenty players can claim distinct seats; seat twenty-one remains invalid', () => {
  const g = newGame('FULL', 'Storyteller');
  g.script = 'celestialsPlus'; // seats 20
  g.players = Array.from({ length: 20 }, (_, i) =>
    newPlayer(`Player ${i + 1}`, 0),
  );
  for (const [i, player] of g.players.entries())
    execute(g, actor(player.id), { action: 'claimSeat', seat: i + 1 }, i);
  assert.deepEqual(
    g.players.map((player) => player.seat),
    Array.from({ length: 20 }, (_, i) => i + 1),
  );
  execute(g, actor(g.players[19].id), { action: 'leaveSeat' }, 20);
  assert.throws(
    () =>
      execute(
        g,
        actor(g.players[19].id),
        { action: 'claimSeat', seat: 21 },
        21,
      ),
    /valid seat/,
  );
});
function finished() {
  const g = setup();
  execute(g, host, { action: 'start' }, 1000);
  execute(g, host, { action: 'end', winner: 'good' }, 65000);
  return g;
}
void test('claiming seats never moves someone else and leaving retains membership and appearance', () => {
  const g = setup();
  const p = g.players[0],
    q = g.players[1];
  p.seat = 0;
  p.avatar = 'avatar-01';
  execute(g, actor(p.id), { action: 'claimSeat', seat: 8, player: q.id }, 1);
  assert.equal(p.seat, 8);
  assert.equal(q.seat, 2);
  assert.throws(
    () => execute(g, actor(q.id), { action: 'claimSeat', seat: 8 }, 2),
    /just claimed/,
  );
  // A seated player moves to an open seat in one claim.
  execute(g, actor(q.id), { action: 'claimSeat', seat: 9 }, 2);
  assert.equal(q.seat, 9);
  assert.equal(p.seat, 8);
  execute(g, actor(q.id), { action: 'claimSeat', seat: 2 }, 2);
  assert.equal(q.seat, 2);
  execute(g, actor(q.id), { action: 'leaveSeat' }, 3);
  assert.throws(
    () => execute(g, actor(q.id), { action: 'claimSeat', seat: 8 }, 4),
    /just claimed/,
  );
  execute(g, actor(p.id), { action: 'leaveSeat' }, 5);
  assert.equal(p.seat, 0);
  assert.equal(p.avatar, 'avatar-01');
  assert.ok(g.players.includes(p));
  assert.throws(
    () => execute(g, host, { action: 'claimSeat', seat: 1 }, 6),
    /own seats/,
  );
  for (const seat of [0, 19, 1.2])
    assert.throws(
      () => execute(g, actor(p.id), { action: 'claimSeat', seat }, 7),
      /valid seat/,
    );
});
void test('roles cannot be dealt with unseated players; gaps compact in clockwise order on start', () => {
  const g = setup();
  g.players[0].seat = 0;
  assert.throws(
    () =>
      execute(
        g,
        host,
        { action: 'start', override: true, reason: 'Try bypass' },
        1000,
      ),
    /^UserError: Player 1 has no seat yet\./,
  );
  execute(g, actor(g.players[0].id), { action: 'claimSeat', seat: 9 }, 2);
  execute(g, host, { action: 'start' }, 1000);
  assert.equal(g.players.at(-1)?.name, 'Player 1');
  assert.deepEqual(
    g.players.map((p) => p.seat),
    [1, 2, 3, 4, 5],
  );
  assert.throws(
    () => execute(g, actor(g.players[0].id), { action: 'leaveSeat' }, 3),
    /lobby/,
  );
});
void test('elapsed time freezes at victory and remains frozen across polls and return', () => {
  const g = finished();
  const first = view(g, host, 1, 90000).recaps[0];
  const second = view(g, host, 1, 190000).recaps[0];
  assert.equal(first.started, 1000);
  assert.equal(first.ended, 65000);
  assert.equal(second.ended, first.ended);
  execute(g, host, { action: 'returnLobby' }, 200000);
  assert.equal(g.recaps?.[0].ended, 65000);
  assert.equal(g.gameStartedAt, undefined);
  assert.equal(g.gameEndedAt, undefined);
});
void test('MVP votes enforce eligibility, no self-votes, one player vote that moves and three distinct host votes', () => {
  const g = finished();
  const ids = g.players.map((p) => p.id);
  const recap = view(g, host, 1, 70000).recaps[0].id;
  const vote = (who: typeof host, player: string) =>
    execute(g, who, { action: 'mvpVote', player, recap }, 70000);
  assert.throws(() => vote(actor(ids[0]), ids[0]), /yourself/);
  assert.throws(() => vote(actor('stranger'), ids[0]), /no longer/);
  assert.throws(() => vote(host, 'missing'), /Choose a player/);
  // Two quick changes end on the last one, and a repeat changes nothing.
  vote(actor(ids[0]), ids[2]);
  vote(actor(ids[0]), ids[1]);
  vote(actor(ids[0]), ids[1]);
  vote(host, ids[0]);
  vote(host, ids[0]);
  vote(host, ids[1]);
  vote(host, ids[2]);
  const names = g.players.slice(0, 3).map((p) => p.name);
  assert.throws(
    () => vote(host, ids[3]),
    (e: Error) =>
      e.message ===
      `You have given all three votes. Take one back first: ${names[0]}, ${names[1]} or ${names[2]}.`,
  );
  const v = view(g, actor(ids[0]), 2, 75000).recaps[0];
  assert.equal(v.mvpCounts[ids[1]], 2);
  assert.deepEqual(v.myVotes, [ids[1]]);
  assert.ok(!('votes' in v));
});
void test('an MVP vote is taken back, and the Storyteller moves one by taking it back first', () => {
  const g = finished();
  const ids = g.players.map((p) => p.id);
  const recap = view(g, host, 1, 70000).recaps[0].id;
  const vote = (who: typeof host, player: string, withdraw = false) =>
    execute(g, who, { action: 'mvpVote', player, recap, withdraw }, 70000);
  const counts = () => view(g, host, 1, 70000).recaps[0].mvpCounts;
  vote(actor(ids[0]), ids[1]);
  vote(actor(ids[0]), ids[1], true);
  vote(actor(ids[0]), ids[1], true);
  assert.deepEqual(counts(), {});
  assert.deepEqual(view(g, actor(ids[0]), 1, 1).recaps[0].myVotes, []);
  for (const id of ids.slice(0, 3)) vote(host, id);
  vote(host, ids[1], true);
  vote(host, ids[3]);
  assert.deepEqual(counts(), { [ids[0]]: 1, [ids[2]]: 1, [ids[3]]: 1 });
});
void test('voting stays open in the lobby and closes when the next game starts', () => {
  const g = finished();
  const ids = g.players.map((p) => p.id);
  const recap = view(g, host, 1, 70000).recaps[0].id;
  const open = () =>
    view(g, actor(ids[0]), 1, 1).recaps.map((r) => r.voting ?? false);
  const vote = (player: string) =>
    execute(g, actor(ids[0]), { action: 'mvpVote', player, recap }, 70000);
  vote(ids[1]);
  execute(g, host, { action: 'returnLobby' }, 71000);
  assert.deepEqual(open(), [true]);
  vote(ids[2]);
  // The next game, and that one finished as well.
  g.phase = 'night';
  g.gameStartedAt = 80000;
  assert.deepEqual(open(), [false]);
  assert.throws(() => vote(ids[1]), /next game has started/);
  g.phase = 'ended';
  g.gameEndedAt = 90000;
  g.winner = 'Evil';
  assert.deepEqual(open(), [false, true]);
  assert.throws(() => vote(ids[1]), /next game has started/);
  assert.deepEqual(g.recaps![0].votes, { [ids[0]]: [ids[2]] });
});
void test('everyone sees who won a finished game, a winning Traveler among them', () => {
  const g = finished();
  const [traveler] = g.players;
  traveler.role = 'executioner';
  g.hms = { ...g.hms, travelerWins: [traveler.id] } as typeof g.hms;
  for (const who of [host, actor(g.players[1].id)]) {
    const { winners, players } = view(g, who, 1, 70000).recaps[0];
    assert.ok(winners.includes(traveler.id));
    const good = players.filter(
      (p) => p.team === 'townsfolk' || p.team === 'outsider',
    );
    assert.deepEqual(
      winners.filter((id) => id !== traveler.id).sort(),
      good.map((p) => p.id).sort(),
    );
  }
});
void test('another player returning does not close voting or duplicate a recap', () => {
  const g = finished(),
    ids = g.players.map((p) => p.id);
  const recap = view(g, host, 1, 70000).recaps[0].id;
  execute(g, actor(ids[0]), { action: 'returnLobby', recap }, 70000);
  execute(
    g,
    actor(ids[1]),
    { action: 'mvpVote', recap, player: ids[0] },
    71000,
  );
  execute(g, actor(ids[1]), { action: 'returnLobby', recap }, 72000);
  assert.equal(g.recaps?.length, 1);
  assert.equal(view(g, host, 1, 80000).recaps[0].mvpCounts[ids[0]], 1);
  const outsider = newPlayer('New arrival', 0);
  g.players.push(outsider);
  assert.throws(
    () =>
      execute(
        g,
        actor(outsider.id),
        { action: 'mvpVote', recap, player: ids[0] },
        80000,
      ),
    /participants/,
  );
});
void test('notes and direct messages stay private during play and are revealed only in completed recaps', () => {
  const g = setup(),
    ids = g.players.map((p) => p.id);
  execute(g, host, { action: 'start' }, 1000);
  const notebook = {
    text: 'Secret suspicion',
    roles: { monster: 2 },
    players: {},
  };
  execute(
    g,
    actor(ids[0]),
    { action: 'saveNotebook', started: 1000, notebook },
    2000,
  );
  execute(
    g,
    actor(ids[0]),
    { action: 'chat', to: 'host', text: 'Secret message' },
    3000,
  );
  for (const who of [host, actor(ids[1])]) {
    const v = view(g, who, 1, 4000);
    assert.equal(v.notebook, null);
    assert.equal(v.recaps.length, 0);
  }
  assert.equal(view(g, actor(ids[0]), 1, 4000).notebook?.text, notebook.text);
  execute(g, host, { action: 'end', winner: 'evil' }, 5000);
  const recap = view(g, actor(ids[1]), 1, 6000).recaps[0];
  assert.equal(recap.players[0].notebook?.text, notebook.text);
  assert.ok(recap.messages?.some((m) => m.text === 'Secret message'));
  execute(g, host, { action: 'returnLobby' }, 7000);
  execute(
    g,
    actor(ids[0]),
    {
      action: 'saveNotebook',
      started: 1000,
      notebook: { ...notebook, text: 'Last keystroke' },
    },
    8000,
  );
  assert.equal(g.recaps?.[0].players[0].notebook?.text, 'Last keystroke');
  assert.equal(g.notebooks, undefined);
});
void test('recap activity links night targets and effects to both actor and target', () => {
  const g = setup();
  execute(g, host, { action: 'start' }, 1000);
  const basilisk = g.players[3],
    target = g.players[0];
  const task = tasks(g).find((t) => t.role === 'basilisk')!;
  execute(
    g,
    host,
    { action: 'night', task: task.key, target: target.id },
    2000,
  );
  const event = g.decisions?.at(-1);
  assert.ok(event?.playerIds?.includes(basilisk.id));
  assert.ok(event?.playerIds?.includes(target.id));
  assert.match(event?.text ?? '', /fears/);
});
void test('multiple rounds retain independent numbered recaps, votes and notes', () => {
  const g = finished(),
    ids = g.players.map((p) => p.id);
  execute(g, host, { action: 'returnLobby' }, 70000);
  dealRoles(g, 80000);
  execute(g, host, { action: 'start', ...storytellerPicks(g) }, 90000);
  const before = view(g, host, 1, 95000).recaps;
  assert.equal(before.length, 1);
  execute(g, host, { action: 'end', winner: 'evil' }, 100000);
  const recaps = view(g, actor(ids[0]), 1, 110000).recaps;
  assert.deepEqual(
    recaps.map((r) => r.number),
    [1, 2],
  );
  assert.notEqual(recaps[0].id, recaps[1].id);
  assert.equal(recaps[0].winner, 'Good');
  assert.equal(recaps[1].winner, 'Evil');
  assert.equal(recaps[1].started, 90000);
  assert.throws(
    () =>
      execute(g, host, { action: 'returnLobby', recap: recaps[0].id }, 110000),
    /different game/,
  );
});
void test('a table the AI Storyteller runs marks its recaps, keeps them through the lobby and takes no Storyteller’s votes', () => {
  const g = finished(),
    ids = g.players.map((p) => p.id);
  g.sandbox = false;
  g.automatic = { organizer: ids[0], account: 'organizer' };
  const recap = view(g, actor(ids[1]), 1, 70000).recaps[0];
  assert.equal(recap.storyteller, 'ai');
  const vote = (who: typeof host, player: string) =>
    execute(g, who, { action: 'mvpVote', player, recap: recap.id }, 70000);
  // One vote for a seat, the organizer included; none for a Storyteller.
  assert.throws(() => vote(host, ids[0]), /runs itself/);
  vote(actor(ids[0]), ids[1]);
  // Only the organizer takes the group back, and the table stays the
  // server's, with the finished game's recap marked as it was.
  assert.throws(
    () => execute(g, actor(ids[1]), { action: 'returnLobby' }, 71000),
    /organizer/,
  );
  assert.throws(
    () => execute(g, host, { action: 'returnLobby' }, 71000),
    /runs itself/,
  );
  execute(g, actor(ids[0]), { action: 'returnLobby' }, 72000);
  assert.equal(g.phase, 'lobby');
  assert.deepEqual(g.automatic, { organizer: ids[0], account: 'organizer' });
  assert.equal(g.recaps?.length, 1);
  assert.equal(g.recaps?.[0].storyteller, 'ai');
  // A vote that arrives from the lobby still counts once.
  execute(
    g,
    actor(ids[2]),
    { action: 'mvpVote', recap: recap.id, player: ids[1] },
    73000,
  );
  const kept = view(g, actor(ids[2]), 2, 74000).recaps[0];
  assert.equal(kept.mvpCounts[ids[1]], 2);
  assert.deepEqual(kept.myVotes, [ids[1]]);
  assert.deepEqual(
    Object.keys(g.recaps![0].votes ?? {}).sort(),
    [ids[0], ids[2]].sort(),
  );
  // A table people run marks nothing.
  assert.equal(
    view(finished(), host, 1, 70000).recaps[0].storyteller,
    undefined,
  );
});
void test('rewinding victory removes current recap and starts a fresh end timestamp', () => {
  const g = finished();
  execute(g, host, { action: 'undo' }, 80000);
  assert.notEqual(g.phase, 'ended');
  assert.equal(g.gameEndedAt, undefined);
  assert.equal(view(g, host, 1, 90000).recaps.length, 0);
  execute(g, host, { action: 'end', winner: 'evil' }, 100000);
  assert.equal(view(g, host, 1, 200000).recaps[0].ended, 100000);
});

void test('manually reopening a finished game also resets its duration endpoint and MVP votes', () => {
  const g = finished();
  const recap = view(g, host, 1, 70000).recaps[0].id;
  execute(
    g,
    host,
    { action: 'mvpVote', recap, player: g.players[0].id },
    70000,
  );
  execute(
    g,
    host,
    {
      action: 'overridePhase',
      phase: 'discussion',
      override: true,
      reason: 'Reopen game',
    },
    80000,
  );
  assert.equal(g.gameEndedAt, undefined);
  assert.equal(g.mvpVotes, undefined);
  execute(g, host, { action: 'end', winner: 'evil' }, 100000);
  assert.equal(view(g, host, 1, 200000).recaps[0].ended, 100000);
});

void test('a saved lobby names its Storyteller, script and players, and goes with its table', async () => {
  const { accountView, createAccountSession, accountCookie } =
    await import('../lib/accounts/service.ts');
  const { sqlite, db } = migratedD1();
  workerEnvironment.DB = db;
  sqlite.exec(
    "INSERT INTO accounts(id,name,email,handle,created) VALUES ('me','Me','me@example.invalid','me_here',1)",
  );
  const save = (
    code: string,
    change: (g: ReturnType<typeof newGame>) => void,
  ) => {
    const g = newGame(code, 'Hollow Host');
    g.players = [1, 2, 3].map((n) => newPlayer(`Player ${n}`, n));
    change(g);
    sqlite
      .prepare(
        'INSERT INTO sessions(code,state,version,created) VALUES (?,?,1,?)',
      )
      .run(code, JSON.stringify(g), Number(code));
    sqlite
      .prepare(
        "INSERT INTO account_seats(id,account,code,player,host) VALUES (?,'me',?,'p',0)",
      )
      .run('seat-' + code, code);
  };
  save('100002', (g) => {
    g.script = 'holyMoonStars';
    g.players[1].departed = true;
  });
  save('100001', () => {});
  const cookie = `${accountCookie}=${await createAccountSession('me')}`;
  const seats = async () =>
    (
      await accountView(
        new Request('https://fearville.example/', { headers: { cookie } }),
      )
    ).seats.map((seat) => [
      seat.code,
      'hostName' in seat && seat.hostName,
      'script' in seat && seat.script,
      'players' in seat && seat.players,
    ]);
  assert.deepEqual(await seats(), [
    ['100002', 'Hollow Host', 'holyMoonStars', 2],
    ['100001', 'Hollow Host', 'horrors', 3],
  ]);
  sqlite.exec("DELETE FROM sessions WHERE code='100002'");
  assert.deepEqual(
    (await seats()).map(([code]) => code),
    ['100001'],
  );
});

void test('a recap kept with a role’s other name shows the name it goes by now', () => {
  const g = finished();
  execute(g, host, { action: 'returnLobby' }, 200000);
  const recap = g.recaps!.at(-1)!;
  const saved = [
    ['Apothecary', 'apothecary', 'Lamplighter'],
    ['Gargoyle', 'sphinx', 'Nightstalker'],
    ['Hexer', 'hexer', 'Voodoo Doctor'],
    ['Ghoul', 'ghoul', 'Revenant'],
  ];
  for (const [i, [name, roleId]] of saved.entries())
    Object.assign(recap.players[i], { role: name, shown: name, roleId });
  const kept = structuredClone(recap);
  const shown = view(g, host, 1, 60).recaps!.at(-1)!.players;
  for (const [i, [, roleId, now]] of saved.entries()) {
    assert.equal(shown[i].role, now);
    assert.equal(shown[i].shown, now);
    assert.equal(shown[i].roleId, roleId);
  }
  assert.equal(shown[4].role, kept.players[4].role);
  assert.deepEqual(recap, kept, 'what is stored stays');
});
