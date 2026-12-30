// The Rated choice of a table a person runs, from the lobby to the recorded
// result: rated unless its Storyteller turns it off, settled at the start,
// kept for the next game, and in an unrated game no Elo for anybody while
// everything else a game gives stays.
import test from 'node:test';
import assert from 'node:assert/strict';
import { decidedOn } from '../lib/game/concurrency.ts';
import { execute } from '../lib/game/engine.ts';
import { newGame, newPlayer, type Command } from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';
import {
  effectful,
  prepareProgression,
  settleEffects,
} from '../lib/social/records.ts';
import { migratedD1 } from './sqlite-d1.ts';

const host = { id: 'host', host: true };
const ROLES = ['mortician', 'teacher', 'judge', 'basilisk', 'monster'];

/** A lobby of five signed-in players, their Storyteller too, on real tables. */
function table() {
  const { db, sqlite } = migratedD1();
  const g = newGame('RATING', 'Host');
  g.players = ROLES.map((_, i) => ({
    ...newPlayer(`Seat ${i + 1}`, i + 1),
    id: `p${i + 1}`,
  }));
  sqlite
    .prepare(
      "INSERT INTO sessions(code,state,version,created) VALUES ('RATING','{}',1,0)",
    )
    .run();
  const sit = sqlite.prepare(
    'INSERT INTO account_seats (id,account,code,player,host) VALUES (?,?,?,?,?)',
  );
  for (const id of ['host', ...g.players.map((p) => p.id)]) {
    sqlite
      .prepare(
        "INSERT INTO accounts(id,name,email,created,role,handle) VALUES (?,?,?,0,'player',?)",
      )
      .run('of-' + id, id, `${id}@example.invalid`, 'h_' + id);
    sit.run('RATING:' + id, 'of-' + id, 'RATING', id, Number(id === 'host'));
  }
  let now = 1000;
  const t = {
    g,
    /** One command as the table object runs it. */
    async run(c: Command, actor = host) {
      now += 1000;
      const before = structuredClone(g);
      execute(g, actor, c, now);
      if (c.action === 'start') await prepareProgression(db, g, false);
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
    },
    /** A whole game with these roles, and a vote that makes seat 2 the MVP. */
    async play() {
      g.players.forEach((p, i) => (p.role = p.shown = ROLES[i]));
      g.bluffs = ['doctor', 'watchman', 'vigilante'];
      await t.run({ action: 'start' });
      const during = t.seen('p1');
      await t.run({ action: 'end', winner: 'good' });
      const recap = t.seen('p1').recaps.at(-1)!;
      await t.run(
        { action: 'mvpVote', recap: recap.id, player: 'p2' },
        { id: 'p1', host: false },
      );
      return during;
    },
    seen: (id: string) => view(g, { id, host: id === 'host' }, 1, now),
    /** Rated or not, as the Storyteller and every player read it. */
    shown: () =>
      ['host', ...g.players.map((p) => p.id)].map((id) => t.seen(id).ranked),
    records: () => ({
      games: sqlite
        .prepare(
          'SELECT ranked,host_account,host_xp FROM games ORDER BY ended,id',
        )
        .all()
        .map((row) => ({ ...row })),
      seats: sqlite
        .prepare(
          'SELECT p.player,p.base_xp,p.mvp_xp,p.mvp_votes,p.elo_delta FROM game_players p JOIN games g ON g.id=p.game ORDER BY g.ended,g.id,p.player',
        )
        .all()
        .map((row) => ({ ...row })),
    }),
  };
  return t;
}
const all = (rated: boolean) => Array.from({ length: 6 }, () => rated);
const none = { player: '', base_xp: 0, mvp_xp: 0, mvp_votes: 0, elo_delta: 0 };

void test('a table nobody changes is rated, also one saved with an earlier game’s value', async () => {
  for (const saved of [undefined, false, true]) {
    const t = table();
    if (saved !== undefined) t.g.ranked = saved;
    assert.deepEqual(t.shown(), all(true), String(saved));
    const during = await t.play();
    assert.equal(during.ranked, true);
    assert.deepEqual(during.ratingPreview, {
      rating: 1000,
      win: 213,
      loss: -212,
    });
    assert.deepEqual(t.records().games, [
      { ranked: 1, host_account: 'of-host', host_xp: 300 },
    ]);
    assert.deepEqual(
      t.records().seats.map((s) => s.elo_delta),
      [213, 213, 213, -212, -212],
    );
  }
});

void test('with Rated off nobody’s Elo changes, and XP, the MVP share and the Storyteller’s record stay', async () => {
  const rated = table();
  await rated.play();
  const t = table();
  await t.run({ action: 'setRanked', ranked: false });
  assert.deepEqual(t.shown(), all(false), 'every page follows at once');
  const during = await t.play();
  assert.equal(during.ranked, false);
  assert.equal(during.ratingPreview, null);
  assert.ok(t.g.progression!.seats.every((s) => s.win === 0 && s.loss === 0));
  assert.deepEqual(t.records().games, [
    { ranked: 0, host_account: 'of-host', host_xp: 300 },
  ]);
  // Exactly the rated game's record but for the rating.
  assert.deepEqual(
    t.records().seats,
    rated.records().seats.map((s) => ({ ...s, elo_delta: 0 })),
  );
  assert.deepEqual(t.records().seats[1], {
    ...none,
    player: 'p2',
    base_xp: 150,
    mvp_xp: 100,
    mvp_votes: 1,
  });
  const recap = t.seen('p1').recaps.at(-1)!;
  assert.equal(recap.ranked, false);
  assert.equal(recap.myReward?.eloDelta, null);
  assert.equal(recap.myReward?.saved, true);
  assert.equal(t.seen('host').recaps.at(-1)!.myReward?.saved, true);
});

void test('the next game keeps the choice, and an unrated game is not one of the first rated ones', async () => {
  const t = table();
  await t.run({ action: 'setRanked', ranked: false });
  await t.play();
  await t.run({ action: 'returnLobby' });
  assert.deepEqual(t.shown(), all(false));
  await t.play();
  await t.run({ action: 'returnLobby' });
  await t.run({ action: 'setRanked', ranked: true });
  assert.deepEqual(t.shown(), all(true));
  const during = await t.play();
  assert.deepEqual(
    during.ratingPreview,
    { rating: 1000, win: 213, loss: -212 },
    'still the first rated game',
  );
  await t.run({ action: 'returnLobby' });
  assert.deepEqual(t.shown(), all(true));
  assert.deepEqual(
    t.records().games.map((g) => g.ranked),
    [0, 0, 1],
  );
});

void test('only the Storyteller chooses, in the lobby, and the Sandbox is never rated', async () => {
  const t = table();
  const off = { action: 'setRanked', ranked: false };
  await assert.rejects(
    t.run(off, { id: 'p1', host: false }),
    /Only the Storyteller/,
  );
  await assert.rejects(
    t.run({ action: 'setRanked', ranked: 'no' }),
    /Choose rated or not rated/,
  );
  assert.deepEqual(t.shown(), all(true));
  // A start sent before the choice changed was decided on another table.
  const seen = decidedOn(t.g);
  await t.run(off);
  assert.notEqual(decidedOn(t.g), seen);
  // One undo takes the choice back like any other decision.
  await t.run({ action: 'undo' });
  assert.deepEqual(t.shown(), all(true));

  await t.play();
  for (const phase of ['ended', 'night'] as const) {
    t.g.phase = phase;
    await assert.rejects(t.run(off), /settled once it starts/);
    assert.deepEqual(t.shown(), all(true));
  }

  const sandbox = table();
  sandbox.g.sandbox = true;
  assert.deepEqual(sandbox.shown(), all(false));
  await assert.rejects(
    sandbox.run({ action: 'setRanked', ranked: true }),
    /Sandbox games are never rated/,
  );
});
