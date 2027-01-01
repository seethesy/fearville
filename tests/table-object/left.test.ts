// Who has the table open, and what becomes of one that everyone has left.
import {
  abortAllDurableObjects,
  runDurableObjectAlarm,
  runInDurableObject,
} from 'cloudflare:test';
import { afterEach, expect, test, vi } from 'vitest';
import { database } from '@/db';
import { closureOf, TABLE_LEFT, wasLeft } from '@/lib/game/closures';
import { forgetFlags, upsertFlag } from '@/lib/flags/flags';
import {
  enableAutomatic,
  type DirectorState,
} from '@/lib/game/storyteller/director';
import { organizedLanterns } from '@/lib/game/storyteller/fixture';
import {
  ASKED_LATELY,
  goneAt,
  isHere,
  LEFT_GAME,
  LEFT_IDLE,
  LOOK_AGAIN,
} from '@/lib/game/table-object/presence';
import type { TableContext } from '@/lib/game/table-object/context';
import { TABLE_RETENTION } from '@/lib/game/table-object';
import type { Actor, Game } from '@/lib/game/types';
import { lookAtTables } from '@/lib/runtime/expiry';
import { table as objectOf } from '@/lib/game/table-client';
import type { FixtureId } from '@/lib/staging/fixtures';
import { connect, openTable, until, type Table } from './table';

afterEach(() => vi.useRealTimers());
const MINUTE = 60_000;
/** Move the clock the object reads, without waiting. */
const clock = (now: number) => {
  vi.useFakeTimers({ toFake: ['Date'], now });
};
/** The time comes, and with it the table's alarm if one is due by then. */
async function pass(table: Table, now: number) {
  clock(now);
  const due = await table.wakesAt();
  if (due !== null && due <= now) await runDurableObjectAlarm(table.stub);
}
/** Every alarm the table sets up to `end` runs at its own time. */
async function runUntil(table: Table, end: number) {
  for (;;) {
    const due = await table.wakesAt();
    if (due === null || due > end) break;
    clock(Math.max(due, Date.now()));
    await runDurableObjectAlarm(table.stub);
  }
  clock(end);
}
const first = <T>(sql: string, ...values: unknown[]) =>
  database()
    .prepare(sql)
    .bind(...values)
    .first<T>();
/** Nothing of the table is left: not in its object, not in D1. */
async function expectGone(table: Table) {
  expect((await table.stored()) === null, 'deleted').toBe(true);
  expect(await table.wakesAt()).toBeNull();
  expect(
    await runInDurableObject(table.stub, (_, state) =>
      state.storage.sql
        .exec(
          "SELECT name FROM sqlite_master WHERE name NOT LIKE '\\_%' ESCAPE '\\'",
        )
        .toArray(),
    ),
  ).toEqual([]);
  for (const name of [
    'sessions',
    'session_parts',
    'session_snapshots',
    'members',
    'account_seats',
    'session_invites',
    'ranked_seats',
  ])
    expect(
      await first(`SELECT code FROM ${name} WHERE code=?`, table.code),
      name,
    ).toBeNull();
}
/** A page as it asks while it has no socket. */
const poll = (table: Table, by: Actor) => table.stub.read(table.code, by, true);
/** The last page goes. Returns when, as the table noted it (waiting moves the
 * clock on by a few milliseconds). */
async function leave(table: Table, page: Awaited<ReturnType<typeof connect>>) {
  page.hangUp();
  await until(async () => !(await table.mark()).held);
  // The alarm is set in the same turn of the table's queue.
  await runInDurableObject(table.stub, (object) =>
    (object as unknown as TableContext).queue.run(async () => {}),
  );
  return (await table.mark()).at;
}

test('a lobby nobody has open is there after 29 minutes and gone after 30', async () => {
  const table = await openTable('lobby');
  const left = (await table.mark()).at;
  await abortAllDurableObjects();
  await pass(table, left + 29 * MINUTE);
  expect(await table.stored()).not.toBeNull();
  expect(await table.wakesAt()).toBe(left + 30 * MINUTE);

  await pass(table, left + 30 * MINUTE);
  await expectGone(table);
});

test('whoever had a seat, and whoever has the code, can be told why it is gone', async () => {
  const table = await openTable('lobby');
  await runUntil(table, (await table.mark()).at + LEFT_IDLE);
  const now = Date.now();
  for (const { credentialHash } of [table.host, table.first, table.second])
    expect(await closureOf(database(), credentialHash!, now)).toEqual(
      TABLE_LEFT,
    );
  expect(await wasLeft(database(), table.code, now)).toBe(true);
  expect(await wasLeft(database(), '000000', now)).toBe(false);
  expect(await closureOf(database(), 'somebody-else', now)).toBeNull();
  // The closure names nobody and holds nothing of the game.
  const { results } = await database()
    .prepare('SELECT * FROM lobby_closures')
    .all();
  for (const row of results)
    expect(Object.keys(row).toSorted()).toEqual([
      'closed',
      'expires',
      'token_hash',
    ]);
  // The refusal is an ordinary one, and makes no table anew.
  expect((await connect(table, table.first)).status).not.toBe(101);
  await expectGone(table);
});

test('a finished game goes after 30 minutes and stays in the record', async () => {
  const table = await openTable('ended-no-rite');
  const left = (await table.mark()).at;
  const { game, meta } = (await table.stored())!;
  const id = `${table.code}:${game.gameStartedAt ?? meta.created}`;
  // The fixture was never recorded, as if its record had been lost.
  expect(await first('SELECT id FROM games WHERE id=?', id)).toBeNull();

  await pass(table, left + 29 * MINUTE);
  expect(await table.stored()).not.toBeNull();
  await pass(table, left + 30 * MINUTE);
  await expectGone(table);
  const record = await first<{ winner: string; recap: string }>(
    'SELECT winner,recap FROM games WHERE id=?',
    id,
  );
  expect(record!.winner).toBeTruthy();
  expect(JSON.parse(record!.recap).players).toHaveLength(game.players.length);
  expect(
    await first('SELECT COUNT(*) AS n FROM game_players WHERE game=?', id),
  ).toEqual({ n: game.players.length });
});

test('a recorded game whose recap only the table holds takes it along', async () => {
  // Back in the lobby after one game, whose record has no recap of its own.
  const table = await openTable('ended-no-rite');
  await table.act(table.host, { action: 'returnLobby', version: 0 });
  const { game } = (await table.stored())!;
  expect(game.phase).toBe('lobby');
  const [{ id }] = game.recaps!;
  const recap = () =>
    first<{ recap: string | null }>('SELECT recap FROM games WHERE id=?', id);
  await until(async () => (await recap())?.recap);
  await database()
    .prepare('UPDATE games SET recap=NULL WHERE id=?')
    .bind(id)
    .run();
  await runUntil(table, (await table.mark()).at + LEFT_IDLE);
  await expectGone(table);
  expect(JSON.parse((await recap())!.recap!).players).toHaveLength(
    game.players.length,
  );
});

test('a finished game stays while its result cannot be written', async () => {
  const table = await openTable('ended-no-rite');
  const left = (await table.mark()).at;
  await database().exec('ALTER TABLE games RENAME TO games_away');
  try {
    clock(left + LEFT_IDLE);
    await expect(
      runInDurableObject(table.stub, (object) =>
        (object as unknown as { alarm(): Promise<void> }).alarm(),
      ),
    ).rejects.toThrow();
  } finally {
    await database().exec('ALTER TABLE games_away RENAME TO games');
  }
  expect(await table.stored()).not.toBeNull();
  await table.stub.lookIfLeft(table.code);
  await expectGone(table);
  expect(
    await first('SELECT id FROM games WHERE code=?', table.code),
  ).not.toBeNull();
});

test('a game in progress is there after 2 hours 59 minutes and gone after 3 hours', async () => {
  const table = await openTable('discussion');
  const left = (await table.mark()).at;
  await runUntil(table, left + 179 * MINUTE);
  expect((await table.stored())!.game.phase).toBe('discussion');
  await abortAllDurableObjects();
  await runUntil(table, left + 180 * MINUTE);
  await expectGone(table);
});

test('a page that is connected keeps the table, however long nobody acts', async () => {
  const table = await openTable('lobby');
  const page = await connect(table, table.first);
  const start = Date.now();
  expect((await table.mark()).held).toBe(1);
  await runUntil(table, start + 2 * LEFT_GAME);
  expect((await table.stored())!.game.phase).toBe('lobby');
  expect(page.closed()).toBeUndefined();

  // The second page to go starts the countdown, not the first.
  const other = await connect(table, table.host);
  page.hangUp();
  await until(() =>
    runInDurableObject(
      table.stub,
      (_, state) => state.getWebSockets(table.first.id).length === 0,
    ),
  );
  expect((await table.mark()).held).toBe(1);
  const closing = Date.now();
  const left = await leave(table, other);
  expect(left - closing).toBeLessThan(1000);
  expect(await table.wakesAt()).toBe(left + LEFT_IDLE);
  await pass(table, left + 29 * MINUTE);
  expect(await table.stored()).not.toBeNull();
  await pass(table, left + 30 * MINUTE);
  await expectGone(table);
});

test('a table opened again at minute 29 counts its 30 minutes from the next time it is left', async () => {
  const table = await openTable('lobby');
  const left = (await table.mark()).at;
  await pass(table, left + 29 * MINUTE);
  const page = await connect(table, table.second);
  await pass(table, left + 35 * MINUTE);
  expect(await table.stored()).not.toBeNull();
  const again = await leave(table, page);
  await pass(table, again + 29 * MINUTE);
  expect(await table.stored()).not.toBeNull();
  await pass(table, again + 30 * MINUTE);
  await expectGone(table);
});

test('a page that only asks over HTTP keeps the table too, also when the object sleeps between', async () => {
  const table = await openTable('lobby');
  let now = (await table.mark()).at;
  const marks = new Set<number>();
  const asks = (2 * LEFT_IDLE) / 30_000;
  for (let i = 0; i < asks; i++) {
    now += 30_000;
    await runUntil(table, now);
    await poll(table, table.first);
    marks.add((await table.mark()).at);
    if (i % 3) await abortAllDurableObjects();
  }
  // Written for every other request, never for each.
  expect(marks.size).toBeLessThanOrEqual(asks / 2 + 1);

  // It asks for the last time, and the object forgets what it did not keep.
  await abortAllDurableObjects();
  await runUntil(table, now + 29 * MINUTE);
  expect(await table.stored()).not.toBeNull();
  await runUntil(table, now + 30 * MINUTE);
  await expectGone(table);
});

test('many pages without a socket cost one write in their time, and count to the second', async () => {
  const table = await openTable('lobby');
  const start = (await table.mark()).at;
  const marks = new Set<number>();
  for (let second = 0; second <= 120; second += 5) {
    clock(start + second * 1000);
    for (const by of [table.host, table.first, table.second])
      await poll(table, by);
    marks.add((await table.mark()).at);
  }
  expect(marks.size).toBe(1 + Math.floor(120_000 / ASKED_LATELY));
  const last = start + 120_000;
  await runUntil(table, last + LEFT_IDLE - 1);
  expect(await table.stored()).not.toBeNull();
  await runUntil(table, last + LEFT_IDLE);
  await expectGone(table);
});

test('an action over HTTP is a page too; the home page asking for its seat is not', async () => {
  const table = await openTable('lobby');
  const left = (await table.mark()).at;
  clock(left + 20 * MINUTE);
  await table.stub.read(table.code, table.first);
  await table.stub.read(table.code);
  expect((await table.mark()).at).toBe(left);
  await table.stub.action(table.code, table.host, {
    action: 'setRanked',
    ranked: false,
    version: 0,
  });
  expect((await table.mark()).at).toBe(left + 20 * MINUTE);
});

test('an admin who watches does not keep the table', async () => {
  const table = await openTable('lobby');
  const left = (await table.mark()).at;
  const db = database();
  const watcher: Actor = {
    id: 'admin-observer',
    host: false,
    observer: true,
    credentialHash: `${table.code}-watcher`,
  };
  await db.batch([
    db
      .prepare(
        "INSERT INTO accounts (id,name,email,created,role) VALUES ('watcher','Admin','watcher@example.invalid',0,'admin')",
      )
      .bind(),
    db
      .prepare(
        'INSERT INTO members (token_hash,code,player,host,expires) VALUES (?,?,?,0,?)',
      )
      .bind(watcher.credentialHash, table.code, watcher.id, left + 1e12),
    db
      .prepare(
        "INSERT INTO admin_table_grants (token,admin,code,mode,created) VALUES (?,'watcher',?,'observe',0)",
      )
      .bind(watcher.credentialHash, table.code),
  ]);
  const page = await connect(table, watcher);
  expect(page.status).toBe(101);
  await pass(table, left + 20 * MINUTE);
  await poll(table, watcher);
  expect(await table.mark()).toEqual({ at: left, held: 0 });
  await pass(table, left + 30 * MINUTE);
  await expectGone(table);
  await until(() => page.closed());
  expect(page.closed()!.code).toBe(1001);
});

test('connections that a restart ends without a word start the countdown when the table notices', async () => {
  const table = await openTable('lobby');
  await connect(table, table.first);
  const open = Date.now();
  // A page was open for hours, longer than any countdown.
  await runUntil(table, open + 2 * LEFT_GAME);
  const restart = Date.now();
  await abortAllDurableObjects();
  // Nobody comes back. The table never takes that for having been left long
  // ago, and looks within five minutes.
  await runUntil(table, restart + LOOK_AGAIN);
  const mark = await table.mark();
  expect(mark.held).toBe(0);
  expect(mark.at).toBeGreaterThanOrEqual(restart);
  expect(mark.at).toBeLessThanOrEqual(restart + LOOK_AGAIN);
  await runUntil(table, mark.at + 29 * MINUTE);
  expect(await table.stored()).not.toBeNull();
  await runUntil(table, mark.at + 30 * MINUTE);
  await expectGone(table);
});

test('a dropped connection that comes back within the time loses nothing', async () => {
  const table = await openTable('voting');
  const page = await connect(table, table.first);
  const left = await leave(table, page);
  await runUntil(table, left + 2 * LEFT_IDLE);
  const back = await connect(table, table.first);
  await until(() => back.frames.length === 2);
  expect(back.frames[1].data!.me).toBe(table.first.id);
  await runUntil(table, left + 2 * LEFT_GAME);
  expect((await table.stored())!.game.phase).toBe('voting');
});

test('a night that runs while every phone is locked is not cut short, and its timers keep no table', async () => {
  const table = await openTable('night-1', (game, now) => {
    game.nightChoiceDeadline = now + 10 * MINUTE;
    const task = game.nightChoiceTasks![0];
    const judge = game.players.find((p) => p.role === 'judge')!;
    game.nightChoices = {
      [task.key]: { id: 'sent', target: judge.id, target2: '' },
    };
  });
  const left = (await table.mark()).at;
  const before = (await table.stored())!;
  expect(await table.wakesAt()).toBe(before.game.nightChoiceDeadline);
  await runUntil(table, left + 179 * MINUTE);
  const after = (await table.stored())!;
  // The timer ran out on its own and the app took up the night.
  expect(after.meta.version).toBeGreaterThan(before.meta.version);
  expect(after.game.done.length).toBeGreaterThan(before.game.done.length);
  expect((await table.mark()).at).toBe(left);
  await runUntil(table, left + 180 * MINUTE);
  await expectGone(table);
});

test.for<FixtureId>(['rite-board', 'rite-ritual', 'rite-lab'])(
  'a running Night Rite (%s) goes on for its three hours and no longer',
  async (fixture) => {
    const table = await openTable(fixture, (game) => {
      game.rite!.config.timed = true;
    });
    const left = (await table.mark()).at;
    await runUntil(table, left + 179 * MINUTE);
    expect((await table.stored())!.game.rite).toBeTruthy();
    expect((await table.mark()).at).toBe(left);
    await runUntil(table, left + 180 * MINUTE);
    await expectGone(table);
  },
);

test('a table the AI Storyteller runs plays on without anyone, and follows the same times', async () => {
  for (const key of ['ai', 'ai.scoring'])
    await upsertFlag('local', key, 'on', 'test').run();
  forgetFlags();
  let director: DirectorState | undefined;
  const table = await openTable('lobby', (game, now) => {
    const { code } = game;
    for (const key of Object.keys(game)) delete game[key as keyof Game];
    Object.assign(game, organizedLanterns(now), { code });
    director = enableAutomatic(game, 'left-table', true);
  });
  await runInDurableObject(table.stub, async (object) => {
    const inside = object as unknown as TableContext;
    inside.meta!.director = director;
    inside.parts.save(inside.game!, inside.meta!);
    await inside.schedule();
  });
  const left = (await table.mark()).at;
  const before = (await table.stored())!.meta.version;
  await runUntil(table, left + 30 * MINUTE);
  const during = (await table.stored())!;
  // Its own turns moved the game on, and are nobody's presence.
  expect(during.meta.version).toBeGreaterThan(before);
  expect(during.game.phase).not.toBe('lobby');
  expect((await table.mark()).at).toBe(left);

  // Should the game end by itself, its half hour counts from there.
  let end = left + LEFT_GAME;
  for (let at = left + 31 * MINUTE; at < end; at += MINUTE) {
    await runUntil(table, at);
    const { game } = (await table.stored())!;
    end = goneAt(game, left);
  }
  await runUntil(table, end - 1);
  expect(await table.stored()).not.toBeNull();
  await runUntil(table, end);
  await expectGone(table);
});

test('a game that ends while nobody is there keeps the half hour from its end', async () => {
  const ended = async (minutes: number) => {
    const table = await openTable('ended-no-rite', (game: Game, now) => {
      game.gameEndedAt = now + minutes * MINUTE;
    });
    const left = (await table.mark()).at;
    return (await table.wakesAt())! - left;
  };
  expect(await ended(-10)).toBe(LEFT_IDLE);
  expect(await ended(60)).toBeGreaterThan(89 * MINUTE);
  expect(await ended(60)).toBeLessThanOrEqual(90 * MINUTE);
  // Never longer than the game itself had.
  expect(await ended(170)).toBe(LEFT_GAME);
});

test('a page that outlived its seat’s credential no longer keeps the table', async () => {
  const table = await openTable('lobby');
  const page = await connect(table, table.first);
  const stays = await connect(table, table.second);
  const { retainAt } = (await table.stored())!.meta;
  await database()
    .prepare('UPDATE members SET expires=? WHERE token_hash=?')
    .bind(retainAt - 1, table.first.credentialHash)
    .run();
  await pass(table, retainAt);
  await until(() => page.closed());
  expect(page.closed()!.code).toBe(1008);
  // Whoever still has a seat keeps it, for as long as they like.
  expect(stays.closed()).toBeUndefined();
  expect((await table.stored())!.meta.retainAt).toBe(
    retainAt + TABLE_RETENTION,
  );
  const left = await leave(table, stays);
  await pass(table, left + LEFT_IDLE);
  await expectGone(table);
});

/** The object as it stands when it holds no mark of who was there last, with
 * its alarm weeks away. */
async function unmarked(table: Table) {
  await runInDurableObject(table.stub, async (_, state) => {
    state.storage.sql.exec('DROP TABLE presence');
    await state.storage.setAlarm(Date.now() + TABLE_RETENTION);
  });
  await abortAllDurableObjects();
}
const sweep = () =>
  lookAtTables(database(), Date.now(), (code) =>
    objectOf(code).lookIfLeft(code),
  );

test('the hourly cleanup starts the countdown of a table nobody opens, and later finds it gone', async () => {
  await database().exec('DELETE FROM sessions');
  const lobby = await openTable('lobby');
  const game = await openTable('discussion');
  const open = await openTable('lobby');
  for (const table of [lobby, game, open]) await unmarked(table);
  const page = await connect(open, open.host);

  // No table this young can be due, so none is woken.
  await sweep();
  expect(await lobby.wakesAt()).toBeGreaterThan(Date.now() + LEFT_GAME);

  const start = Date.now() + 10 * LEFT_GAME;
  clock(start);
  await sweep();
  // However long ago it was made: nobody knows yet that it was left.
  for (const table of [lobby, game, open])
    expect(await table.stored()).not.toBeNull();
  expect(await lobby.wakesAt()).toBe(start + LEFT_IDLE);
  expect(await game.wakesAt()).toBe(start + LEFT_GAME);

  // Asking again changes nothing.
  clock(start + 10 * MINUTE);
  await sweep();
  expect(await lobby.wakesAt()).toBe(start + LEFT_IDLE);
  // Should its alarm be lost, the next visit finds it due.
  clock(start + LEFT_IDLE);
  await sweep();
  await expectGone(lobby);
  clock(start + LEFT_GAME);
  await sweep();
  await sweep();
  await expectGone(game);
  expect(await open.stored()).not.toBeNull();
  expect(page.closed()).toBeUndefined();
});

test('a table that is only in D1 gets its object and its countdown from the cleanup', async () => {
  await database().exec('DELETE FROM sessions');
  const table = await openTable('lobby');
  await runInDurableObject(table.stub, async (_, state) => {
    await state.storage.deleteAlarm();
    await state.storage.deleteAll();
  });
  await abortAllDurableObjects();
  expect(await table.wakesAt()).toBeNull();
  const start = Date.now() + LEFT_GAME;
  clock(start);
  await sweep();
  expect(await table.wakesAt()).toBe(start + LEFT_IDLE);
  await pass(table, start + LEFT_IDLE);
  await expectGone(table);
});

test('the table knows whether a seat has it open now', async () => {
  const table = await openTable('discussion');
  const here = (seat: string) =>
    runInDurableObject(table.stub, (object) =>
      isHere(object as unknown as TableContext, seat),
    );
  const page = await connect(table, table.first);
  expect(await here(table.first.id)).toBe(true);
  expect(await here(table.second.id)).toBe(false);
  expect(await here('host')).toBe(false);
  await poll(table, table.second);
  expect(await here(table.second.id)).toBe(true);
  await leave(table, page);
  expect(await here(table.first.id)).toBe(false);
  clock(Date.now() + ASKED_LATELY);
  expect(await here(table.second.id)).toBe(false);
});
