// The Rated choice at the real table object: who may make it, what the admin's
// switch that leaves rated games to the AI Storyteller refuses and settles, and
// a rated game the AI Storyteller runs meeting another table's rated seats.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RATED_NEEDS_AI } from '../lib/game/rated.ts';
import { seatId, standardLobby } from '../lib/game/storyteller/fixture.ts';
import { ORGANIZER_ONLY } from '../lib/game/storyteller/table.ts';
import {
  newGame,
  newPlayer,
  uuid,
  type Command,
  type Game,
} from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';
import { actorFor, openTable } from './real-table.ts';

const ROLES = ['mortician', 'teacher', 'judge', 'basilisk', 'monster'];
const accountOf = (id: string) => 'account-' + id;

/** `lobby` as a live table, every seat of it signed in. */
async function ratedTable(lobby: Game) {
  const t = await openTable(lobby);
  const run = (sql: string, ...values: (string | number)[]) =>
    t.db
      .prepare(sql)
      .bind(...values)
      .run();
  const seated = lobby.players.map((p) => p.id);
  for (const id of lobby.automatic ? seated : ['host', ...seated]) {
    await run(
      'INSERT INTO accounts (id,name,email,created) VALUES (?,?,?,0)',
      accountOf(id),
      id,
      id + '@example.invalid',
    );
    await run(
      'INSERT INTO account_seats (id,account,code,player,host) VALUES (?,?,?,?,?)',
      lobby.code + ':' + id,
      accountOf(id),
      lobby.code,
      id,
      Number(id === 'host'),
    );
  }
  t.inside.dropSeats();
  const { forgetFlags } = await import('../lib/flags/flags.ts');
  const rows = async (sql: string) =>
    (await t.db.prepare(sql).all<Record<string, unknown>>()).results;
  return {
    ...t,
    run,
    game: () => t.inside.game!,
    /** The admin's switch, as a changed row and a forgotten cache. */
    async needsAi(on: boolean) {
      await run(
        "INSERT INTO feature_flags (key,environment,value,updated_by,updated_at) VALUES ('ai.rated','local',?,'test',0) ON CONFLICT(key,environment) DO UPDATE SET value=excluded.value",
        JSON.stringify(on ? 'on' : 'off'),
      );
      forgetFlags();
    },
    /** One device's action; returns why it was refused, or ''. */
    async act(id: string, command: Command): Promise<string> {
      const reply = (await t.inside.action(
        lobby.code,
        actorFor(id),
        {
          version: t.inside.meta!.version,
          requestId: uuid(),
          ...command,
        },
        false,
        true,
        'session-' + id,
      )) as { error?: string };
      await t.settled();
      return reply.error ?? '';
    },
    shown: (id: string) =>
      view(
        t.inside.game!,
        { id, host: id === 'host' },
        t.inside.meta!.version,
        Date.now(),
      ),
    locks: async () => (await rows('SELECT account FROM ranked_seats')).length,
    games: async () =>
      (
        await rows('SELECT ranked,host_account FROM games ORDER BY started')
      ).map((row) => ({ ...row })),
    /** Every Elo change so far, game by game and seat by seat. */
    elo: async () =>
      (
        await rows(
          'SELECT p.elo_delta FROM game_players p JOIN games g ON g.id=p.game ORDER BY g.started,p.player',
        )
      ).map((r) => r.elo_delta),
  };
}
type RatedTable = Awaited<ReturnType<typeof ratedTable>>;

/** Five players and the person who runs their games. */
function personLobby() {
  const g = newGame('482913', 'Host');
  g.players = ROLES.map((_, i) => ({
    ...newPlayer(`Seat ${i + 1}`, i + 1),
    id: `p${i + 1}`,
  }));
  return g;
}
/** Gives the seats their roles by hand and starts the game. */
async function begin(t: RatedTable) {
  const dealt = structuredClone(t.game());
  dealt.players.forEach((p, i) => (p.role = p.shown = ROLES[i]));
  dealt.bluffs = ['doctor', 'watchman', 'vigilante'];
  await t.inside.commit(dealt, undefined, 'test', Date.now());
  assert.equal(await t.act('host', { action: 'start' }), '');
}

void test('while rated games need the AI Storyteller a game a person starts is not rated, and a running game keeps its value', async () => {
  const t = await ratedTable(personLobby());
  await t.needsAi(true);
  assert.equal(
    await t.act('host', { action: 'setRanked', ranked: true }),
    RATED_NEEDS_AI,
  );
  assert.equal(t.game().unrated, undefined, 'the choice itself stays on');
  await begin(t);
  assert.equal(t.game().ranked, false);
  assert.equal(t.shown('p1').ranked, false);
  assert.equal(t.shown('p1').ratingPreview, null);
  assert.equal(await t.locks(), 0);
  // Off again while the game runs: it stays what it started as.
  await t.needsAi(false);
  assert.equal(await t.act('host', { action: 'end', winner: 'good' }), '');
  assert.deepEqual(await t.elo(), [0, 0, 0, 0, 0]);

  // The next game at the same table is rated, whatever the switch says once
  // it has started.
  assert.equal(await t.act('host', { action: 'returnLobby' }), '');
  await begin(t);
  assert.equal(t.game().ranked, true);
  assert.equal(await t.locks(), 5);
  await t.needsAi(true);
  assert.equal(t.shown('p1').ranked, true);
  assert.equal(await t.act('host', { action: 'end', winner: 'good' }), '');
  assert.deepEqual(
    (await t.elo()).slice(5),
    [213, 213, 213, -212, -212],
    'recorded with the value it started with',
  );
  assert.deepEqual(await t.games(), [
    { ranked: 0, host_account: accountOf('host') },
    { ranked: 1, host_account: accountOf('host') },
  ]);
  assert.equal(await t.locks(), 0);

  // Turning it off is always possible; turning it on again is not.
  assert.equal(await t.act('host', { action: 'returnLobby' }), '');
  assert.equal(await t.act('host', { action: 'setRanked', ranked: false }), '');
  assert.equal(
    await t.act('host', { action: 'setRanked', ranked: true }),
    RATED_NEEDS_AI,
  );
  assert.equal(t.shown('p1').ranked, false);
});

void test('at a table the AI Storyteller runs the organizer alone decides, until the game starts, whatever the switch says', async () => {
  const t = await ratedTable(
    standardLobby(8, 1, undefined, accountOf(seatId(1))),
  );
  const [organizer, other] = [seatId(1), seatId(2)];
  const casual = () =>
    [organizer, other].map((id) => t.shown(id).storyteller?.casual);
  assert.deepEqual(casual(), [false, false]);
  await t.needsAi(true);
  const off = { action: 'setRanked', ranked: false };
  assert.equal(await t.act(other, off), ORGANIZER_ONLY);
  await assert.rejects(t.act('host', off), /AUTH/);
  assert.deepEqual(casual(), [false, false]);
  assert.equal(await t.act(organizer, off), '');
  assert.deepEqual(casual(), [true, true]);
  assert.equal(
    await t.act(organizer, { action: 'setRanked', ranked: true }),
    '',
  );
  assert.equal(await t.act(organizer, { action: 'startAutomatic' }), '');
  assert.equal(t.game().ranked, true);
  assert.deepEqual(casual(), [false, false]);
  assert.equal(await t.locks(), 8);
  assert.match(await t.act(organizer, off), /settled once it starts/);
});

void test('a rated start that meets another table’s rated seat is refused whole, and the next try plays with that seat unrated', async () => {
  const t = await ratedTable(
    standardLobby(8, 1, undefined, accountOf(seatId(1))),
  );
  await t.run(
    "INSERT INTO sessions (code,state,version,created) VALUES ('OTHERS','{}',1,0)",
  );
  // The other table takes the account between this start's look and its write.
  const batch = t.db.batch.bind(t.db);
  t.db.batch = async (...all: Parameters<typeof batch>) => {
    t.db.batch = batch;
    await t.run(
      "INSERT INTO ranked_seats (account,code,game) VALUES (?,'OTHERS','OTHERS:1')",
      accountOf(seatId(2)),
    );
    return batch(...all);
  };
  const start = () => t.act(seatId(1), { action: 'startAutomatic' });
  assert.match(await start(), /already playing/);
  assert.equal(t.game().phase, 'lobby');
  assert.ok(t.game().players.every((p) => !p.role));
  assert.equal(t.inside.meta!.director, undefined);
  assert.equal(await start(), '');
  assert.equal(t.game().ranked, true);
  assert.deepEqual(
    t.game().progression!.seats.map((s) => s.win > 0),
    [true, false, true, true, true, true, true, true],
  );
});
