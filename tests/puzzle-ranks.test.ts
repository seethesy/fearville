import test from 'node:test';
import assert from 'node:assert/strict';
import { migratedD1 } from './sqlite-d1.ts';
import { ranks } from '../lib/puzzles/ranks.ts';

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
  const list = async (metric = 'best', level = 0, players = 'friends') =>
    (
      await ranks(
        db,
        'ann',
        new URLSearchParams({
          metric,
          level: String(level),
          players,
          pattern: 'board',
        }),
      )
    ).rows;
  return { sqlite, add, list };
}
void test('ranks require five per average and order all four values by level', async () => {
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
