import test from 'node:test';
import assert from 'node:assert/strict';
import { migratedD1 } from './sqlite-d1.ts';
import { ranks } from '../lib/puzzles/ranks.ts';
import { puzzleShelf } from '../lib/puzzles/shelf.ts';

function fixture() {
  const { db, sqlite } = migratedD1();
  for (const name of ['ann', 'bob', 'cam']) {
    sqlite
      .prepare(
        "INSERT INTO accounts(id,name,email,handle,created) VALUES (?,'SECRET','',?,0)",
      )
      .run(name, name);
  }
  sqlite.exec("INSERT INTO friendships VALUES('ann','bob','accepted',0,0)");
  let n = 0;
  function add(
    who: string,
    total: number,
    active: number,
    level = 1,
    replay = 0,
  ) {
    const id = String(++n);
    sqlite
      .prepare(
        "INSERT INTO puzzle_attempts(id,account,source,pattern,level,seed,revision,board_key,puzzle,holder,created,updated,solved,total,active,replay) VALUES(?,?,'free','board',?,'seed',0,?,'{}','page',0,0,?,?,?,?)",
      )
      .run(id, who, level, id, n, total, active, replay);
  }
  const answer = (metric = 'best', level = 0, players = 'friends') =>
    ranks(
      db,
      'ann',
      new URLSearchParams({
        metric,
        level: String(level),
        players,
        pattern: 'board',
      }),
    );
  const list = async (...query: Parameters<typeof answer>) =>
    (await answer(...query)).rows;
  /** What the Puzzle Room shows ann of their own puzzles. */
  const results = async () =>
    (
      await puzzleShelf(
        db,
        { account: 'ann', guest: null },
        { guest: null, flags: null, now: 0 },
      )
    ).results;
  return { sqlite, add, list, answer, results };
}
void test('Total adds up the levels, and the last solve that raised it breaks a tie', async () => {
  const { add, list } = fixture();
  add('ann', 60, 1000);
  add('bob', 100, 900);
  add('ann', 40, 1000, 2);
  assert.deepEqual(
    (await list('total')).map((r) => [r.name, r.value, r.place]),
    [
      ['bob', 100, 1],
      ['ann', 100, 1],
    ],
  );
  assert.deepEqual(
    (await list('total', 1)).map((r) => [r.name, r.value, r.place]),
    [
      ['bob', 100, 1],
      ['ann', 60, 2],
    ],
  );
  add('bob', 1, 5000);
  assert.deepEqual(
    (await list('total')).map((r) => r.value),
    [101, 100],
  );
});
void test('only counted solves score, and a conceded puzzle counts as Conceded alone', async () => {
  const { sqlite, add, list, results } = fixture();
  add('ann', 60, 1000);
  add('ann', 30, 500);
  add('ann', 25, 800, 2);
  const board = async () => [
    (await list('best'))[0].value,
    (await list('fastest'))[0].value,
    (await list('total'))[0].value,
  ];
  assert.deepEqual(await board(), [60, 500, 115]);
  // A replay, a campaign level and a practice run, each better than all.
  add('ann', 999, 1, 1, 1);
  for (const change of ["source='campaign',ref='1'", "ref='practice'"]) {
    add('ann', 999, 1);
    sqlite.exec(
      `UPDATE puzzle_attempts SET ${change} WHERE rowid=last_insert_rowid()`,
    );
  }
  const concede = (level: number, change = '') => {
    add('ann', 0, 1, level);
    sqlite.exec(
      `UPDATE puzzle_attempts SET solved=NULL,total=NULL,conceded=9${change} WHERE rowid=last_insert_rowid()`,
    );
  };
  concede(1);
  concede(3);
  // A conceded replay, campaign level or practice run is no result either.
  concede(1, ',replay=1');
  concede(1, ",source='campaign',ref='2'");
  concede(1, ",ref='practice'");
  assert.deepEqual(await board(), [60, 500, 115]);
  assert.deepEqual(
    (await results())?.map((r) => [
      r.level,
      r.best,
      r.fastest,
      r.total,
      r.played,
      r.conceded,
    ]),
    [
      [1, 60, 500, 90, 2, 1],
      [2, 25, 800, 25, 1, 0],
      [3, 0, 0, 0, 0, 1],
    ],
  );
});
void test('Global says when the player is left out by their own setting', async () => {
  const { sqlite, answer, add } = fixture();
  add('ann', 60, 1000);
  assert.equal((await answer('total', 0, 'everyone')).hidden, true);
  assert.equal((await answer()).hidden, undefined);
  sqlite.exec(
    "INSERT INTO account_settings(account,stats_visibility) VALUES ('ann','public')",
  );
  const { hidden, own } = await answer('total', 0, 'everyone');
  assert.deepEqual([hidden, own?.place], [undefined, 1]);
});
void test('an app that asks for an average still gets it, from five solves on', async () => {
  const { list, add } = fixture();
  for (let i = 0; i < 4; i++) {
    add('ann', 100, 1000);
    add('bob', 80, 800);
  }
  assert.equal((await list()).length, 2);
  assert.deepEqual(await list('average'), []);
  add('ann', 70, 1100);
  add('bob', 90, 900);
  add('bob', 600, 3000, 2);
  add('ann', 9999, 1, 1, 1);
  for (const [metric, level, expected] of [
    ['best', 1, [100, 90]],
    ['best', 0, [600, 100]],
    ['average', 1, [94, 82]],
    ['average', 0, [1010 / 6, 94]],
    ['fastest', 0, [800, 1000]],
    ['fastest', 1, [800, 1000]],
    ['time', 1, [820, 1020]],
    ['time', 0, [1020, 7100 / 6]],
  ] as const)
    assert.deepEqual(
      (await list(metric, level)).map((r) => r.value),
      expected,
    );
  assert.deepEqual(await list('time', 2), []);
});
void test('privacy, ties, either block direction and deletion precede placement', async () => {
  const { list, sqlite, add } = fixture();
  add('bob', 50, 1);
  add('cam', 90, 1);
  add('ann', 50, 1);
  const everyone = () => list('best', 0, 'everyone');
  assert.deepEqual(await everyone(), []);
  assert.deepEqual(
    (await list()).map((r) => [r.name, r.place]),
    [
      ['bob', 1],
      ['ann', 1],
    ],
  );
  sqlite.exec(
    "INSERT INTO account_settings(account,stats_visibility) VALUES ('cam','public'),('bob','private'),('ann','public')",
  );
  assert.equal((await list()).length, 1);
  assert.deepEqual(
    (await everyone()).map((r) => r.name),
    ['cam', 'ann'],
  );
  sqlite.exec(
    "UPDATE account_settings SET stats_visibility='public' WHERE account='bob'; INSERT INTO friendships VALUES ('cam','ann','blocked',0,0),('ann','bob','blocked',0,0) ON CONFLICT DO UPDATE SET status='blocked'",
  );
  assert.deepEqual(
    (await everyone()).map((r) => [r.name, r.place]),
    [['ann', 1]],
  );
  sqlite.exec("DELETE FROM accounts WHERE id='ann'");
  assert.equal((await everyone()).length, 2);
});
void test('a saved picture is listed as its avatar and, beside it, its scene', async () => {
  const { sqlite, add, list } = fixture();
  add('ann', 100, 1000);
  add('bob', 90, 900);
  const save = sqlite.prepare(
    'INSERT INTO account_profiles(account,avatar) VALUES (?1,?2) ON CONFLICT(account) DO UPDATE SET avatar=?2',
  );
  save.run('ann', 'witch:moss:lake');
  save.run('bob', 'horned:sea');
  assert.deepEqual(
    (await list()).map(({ avatar, backdrop }) => [avatar, backdrop]),
    [
      ['witch:moss', 'lake'],
      ['horned:sea', undefined],
    ],
  );
});
