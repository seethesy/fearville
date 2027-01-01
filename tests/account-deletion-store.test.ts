import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { deleteAccountData } from '../lib/accounts/deletion.ts';
import { newGame, newPlayer } from '../lib/game/types.ts';
import {
  createStatements,
  SESSION_COLUMNS,
  loadStored,
  type SessionRow,
} from '../lib/game/part-store.ts';

function fixture() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  for (const file of readdirSync('drizzle')
    .filter((f) => f.endsWith('.sql'))
    .sort())
    for (const sql of readFileSync(`drizzle/${file}`, 'utf8').split(
      '--> statement-breakpoint',
    ))
      if (sql.trim()) sqlite.exec(sql);
  type Value = string | number | null;
  const statement = (sql: string, params: Value[] = []) => ({
    sql,
    params,
    bind: (...values: unknown[]) => statement(sql, values as Value[]),
    first: async () => sqlite.prepare(sql).get(...params) ?? null,
    all: async () => ({ results: sqlite.prepare(sql).all(...params) }),
  });
  let beforeBatch: (() => void) | undefined;
  const db = {
    prepare: (sql: string) => statement(sql),
    batch: async (list: ReturnType<typeof statement>[]) => {
      const hook = beforeBatch;
      beforeBatch = undefined;
      hook?.();
      sqlite.exec('BEGIN');
      try {
        const results = list.map((s) => ({
          meta: {
            changes: Number(sqlite.prepare(s.sql).run(...s.params).changes),
          },
        }));
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  } as unknown as D1Database;
  const game = newGame('DELETE', 'Other host');
  const player = newPlayer('Xavier Quill', 1);
  player.id = 'px';
  player.avatar = 'data:image/png;base64,PRIVATE';
  game.players = [player, newPlayer('Zoe', 2)];
  game.notebooks = { px: { text: 'private notebook', roles: {}, players: {} } };
  game.messages = [
    {
      id: 'm',
      from: 'px',
      to: 'all',
      text: 'private chat',
      at: 1,
      kind: 'chat',
    },
  ];
  game.history = [
    {
      id: 'h',
      at: 1,
      text: 'Xavier Quill joined',
      before: JSON.stringify(game),
    },
  ];
  sqlite.exec(
    "INSERT INTO accounts(id,name,email,created) VALUES ('deleted','Xavier Quill','x@example.invalid',0)",
  );
  const seed = async () => {
    await db.batch(createStatements(db, game, 1));
    sqlite.exec(
      "INSERT INTO account_seats(id,account,code,player,host) VALUES ('seat','deleted','DELETE','px',0)",
    );
    sqlite
      .prepare('INSERT INTO session_snapshots(code,id,state) VALUES (?,?,?)')
      .run(game.code, 'h', JSON.stringify(game));
  };
  return {
    sqlite,
    db,
    game,
    seed,
    race: (hook: () => void) => {
      beforeBatch = hook;
    },
  };
}

void test('account deletion anonymises split parts and rewind snapshots', async () => {
  const f = fixture();
  try {
    await f.seed();
    await deleteAccountData(f.db, 'deleted');
    const row = f.sqlite
      .prepare(`SELECT ${SESSION_COLUMNS} FROM sessions s WHERE code='DELETE'`)
      .get() as SessionRow;
    const { game } = loadStored(row);
    assert.equal(game.players[0].name, 'Former player');
    assert.equal(game.messages.length, 0);
    assert.equal(game.notebooks?.px, undefined);
    assert.equal(
      f.sqlite.prepare("SELECT id FROM accounts WHERE id='deleted'").get(),
      undefined,
    );
    for (const table of ['sessions', 'session_parts', 'session_snapshots']) {
      const dump = JSON.stringify(
        f.sqlite.prepare(`SELECT * FROM ${table}`).all(),
      );
      for (const privateText of [
        'Xavier Quill',
        'private notebook',
        'private chat',
        'base64,PRIVATE',
      ])
        assert.ok(
          !dump.includes(privateText),
          `${table} contains ${privateText}`,
        );
    }
  } finally {
    f.sqlite.close();
  }
});

void test('account deletion retries a concurrent core save before removing the account', async () => {
  const f = fixture();
  try {
    await f.seed();
    f.race(() =>
      f.sqlite.exec(
        "UPDATE sessions SET version=version+1, state=json_set(state,'$.hostName','Concurrent host') WHERE code='DELETE'",
      ),
    );
    await deleteAccountData(f.db, 'deleted');
    const row = f.sqlite
      .prepare(`SELECT ${SESSION_COLUMNS} FROM sessions s WHERE code='DELETE'`)
      .get() as SessionRow;
    assert.equal(loadStored(row).game.hostName, 'Concurrent host');
    assert.equal(loadStored(row).game.players[0].name, 'Former player');
  } finally {
    f.sqlite.close();
  }
});

void test('account deletion retries a concurrent chat save and removes the new private message', async () => {
  const f = fixture();
  try {
    await f.seed();
    f.race(() =>
      f.sqlite.exec(
        'UPDATE session_parts SET state=json_insert(state,\'$[#]\',json(\'{"id":"new","from":"px","to":"all","text":"concurrent private chat","at":2,"kind":"chat"}\')), rev=rev+1 WHERE code=\'DELETE\' AND part=\'chat:00000\'',
      ),
    );
    await deleteAccountData(f.db, 'deleted');
    const dump = JSON.stringify(
      f.sqlite.prepare('SELECT * FROM session_parts').all(),
    );
    assert.ok(!dump.includes('private chat'));
  } finally {
    f.sqlite.close();
  }
});

void test('account deletion anonymises report snapshots and reporter seat links', async () => {
  const f = fixture();
  try {
    await f.seed();
    f.sqlite.exec(
      "INSERT INTO player_reports(id,kind,reason,target_account,target_name,content,note,resolution,created) VALUES ('target','chat','other','deleted','Xavier Quill','private chat','private notebook','Xavier Quill warned',1)",
    );
    f.sqlite.exec(
      "INSERT INTO player_reports(id,kind,reason,reporter_account,reporter_seat,note,created) VALUES ('reporter','player','other','deleted','DELETE:px','private notebook',1)",
    );
    f.sqlite.exec(
      "INSERT INTO player_reports(id,kind,reason,reporter_seat,note,created) VALUES ('guest','chat','other','DELETE:px','private notebook',1)",
    );
    await deleteAccountData(f.db, 'deleted');
    const reports = f.sqlite.prepare('SELECT * FROM player_reports').all();
    assert.equal(reports.length, 3, 'anonymous report metadata survives');
    for (const privateText of [
      'Xavier Quill',
      'private chat',
      'private notebook',
      'DELETE:px',
      'deleted',
    ])
      assert.ok(!JSON.stringify(reports).includes(privateText));
  } finally {
    f.sqlite.close();
  }
});

void test('account deletion anonymises the recaps of games the account ran as Storyteller', async () => {
  const f = fixture();
  try {
    const recap = {
      id: 'HOSTED:1',
      ended: 2,
      winner: 'good',
      script: 'horrors',
      players: [{ id: 'pz', name: 'Zoe', role: 'Watchman', shown: 'Watchman' }],
      decisions: [
        {
          id: 'd',
          at: 1,
          actor: 'Xavier Quill',
          text: 'Xavier Quill woke Zoe.',
        },
      ],
      messages: [
        {
          id: 'h',
          from: 'host',
          to: 'pz',
          text: 'private storyteller chat',
          at: 1,
          kind: 'chat',
        },
        { id: 'z', from: 'pz', to: 'host', text: 'Zoe asks', at: 1 },
      ],
      votes: {},
    };
    f.sqlite
      .prepare(
        "INSERT INTO games(id,code,host_account,host_name,winner,reason,players,days,nights,started,ended,recap) VALUES ('HOSTED:1','HOSTED','deleted','Xavier Quill','good','test',5,1,1,1,2,?)",
      )
      .run(JSON.stringify(recap));
    await deleteAccountData(f.db, 'deleted');
    const row = f.sqlite
      .prepare(
        "SELECT host_account, host_name, recap FROM games WHERE id='HOSTED:1'",
      )
      .get() as {
      host_account: string | null;
      host_name: string;
      recap: string;
    };
    assert.equal(row.host_account, null);
    assert.equal(row.host_name, 'Former player');
    assert.ok(!row.recap.includes('Xavier Quill'));
    assert.ok(!row.recap.includes('private storyteller chat'));
    const saved = JSON.parse(row.recap) as typeof recap;
    assert.equal(saved.decisions[0].actor, 'Former player');
    assert.deepEqual(
      saved.messages.map((m) => m.id),
      ['z'],
    );
  } finally {
    f.sqlite.close();
  }
});

void test('account deletion anonymises earlier recaps at a table the account has left', async () => {
  const f = fixture();
  try {
    // Game 1 at the table: the account played seat px. It left in the next
    // lobby, so it holds no saved seat there, and a newcomer took px.
    const recap = {
      id: 'DELETE:5',
      ended: 9,
      winner: 'good',
      script: 'horrors' as const,
      players: [
        {
          id: 'px',
          name: 'Xavier Quill',
          role: 'Watchman',
          shown: 'Watchman',
          avatar: 'data:image/png;base64,PRIVATE',
          notebook: { text: 'private notebook', roles: {}, players: {} },
        },
      ],
      decisions: [
        { id: 'd', at: 1, actor: 'Other host', text: 'Xavier Quill died.' },
      ],
      messages: [
        {
          id: 'old',
          from: 'px',
          to: 'host',
          text: 'private chat',
          at: 1,
          kind: 'chat' as const,
        },
      ],
      votes: { px: ['px'] },
    };
    const newcomer = newPlayer('Newcomer', 1);
    newcomer.id = 'px';
    f.game.players = [newcomer];
    f.game.notebooks = {};
    f.game.messages = [
      {
        id: 'now',
        from: 'px',
        to: 'all',
        text: 'newcomer chat',
        at: 10,
        kind: 'chat',
      },
    ];
    f.game.history = [];
    f.game.recaps = [recap];
    await f.db.batch(createStatements(f.db, f.game, 1));
    f.sqlite
      .prepare(
        "INSERT INTO games(id,code,host_name,winner,reason,players,days,nights,started,ended,recap) VALUES ('DELETE:5','DELETE','Other host','good','test',5,1,1,5,9,?)",
      )
      .run(JSON.stringify(recap));
    f.sqlite.exec(
      "INSERT INTO game_players(game,player,account,name,role,team,won,alive) VALUES ('DELETE:5','px','deleted','Xavier Quill','watchman','good',1,1)",
    );
    const changed = await deleteAccountData(f.db, 'deleted');
    assert.deepEqual(changed, ['DELETE']);
    const row = f.sqlite
      .prepare(`SELECT ${SESSION_COLUMNS} FROM sessions s WHERE code='DELETE'`)
      .get() as SessionRow;
    const { game } = loadStored(row);
    // The newcomer in the same seat keeps their name and words.
    assert.equal(game.players[0].name, 'Newcomer');
    assert.deepEqual(
      game.messages.map((m) => m.text),
      ['newcomer chat'],
    );
    assert.equal(game.recaps?.[0].players[0].name, 'Former player');
    assert.deepEqual(game.recaps?.[0].votes, { px: ['px'] });
    for (const table of ['sessions', 'session_parts', 'games']) {
      const dump = JSON.stringify(
        f.sqlite.prepare(`SELECT * FROM ${table}`).all(),
      );
      for (const privateText of [
        'Xavier Quill',
        'private notebook',
        'private chat',
        'base64,PRIVATE',
      ])
        assert.ok(
          !dump.includes(privateText),
          `${table} contains ${privateText}`,
        );
    }
  } finally {
    f.sqlite.close();
  }
});

void test('the AI games stay when an admin goes, without a word of who that was', async () => {
  const f = fixture();
  try {
    await f.seed();
    f.sqlite.exec(`
      INSERT INTO ai_runs(id,settings,games,speed,state,created,admin)
        VALUES ('r','{}',2,8,'done',1,'deleted'),('w','{}',2,8,'waiting',1,'other');
      INSERT INTO ai_games(run,place,seed,script,players,style,speed,state,app,policy,started,log_gone,log_by)
        VALUES ('r',1,'s','horrors',5,'balanced',8,'won','a','p',1,2,'deleted'),
               ('r',2,'t','horrors',5,'balanced',8,'won','a','p',1,2,'other');
      INSERT INTO ai_game_pairs(admin,n,first,second,answer,parts,at)
        VALUES ('deleted',1,1,2,'same','[]',1),('other',1,1,2,'same','[]',1);`);
    await deleteAccountData(f.db, 'deleted');
    const rows = (query: string) =>
      f.sqlite
        .prepare(query)
        .all()
        .map((r) => Object.values(r)[0]);
    assert.deepEqual(rows('SELECT log_by FROM ai_games ORDER BY id'), [
      null,
      'other',
    ]);
    assert.deepEqual(rows('SELECT admin FROM ai_game_pairs'), ['other']);
    assert.deepEqual(rows('SELECT admin FROM ai_runs ORDER BY id'), [
      null,
      'other',
    ]);
  } finally {
    f.sqlite.close();
  }
});

void test('an account with text editing rights is deleted, with its right and its drafts', async () => {
  const f = fixture();
  try {
    await f.seed();
    f.sqlite.exec(`
      INSERT INTO accounts(id,name,email,created) VALUES ('other','Zoe','z@example.invalid',0);
      INSERT INTO text_editors(account,granted,granted_by)
        VALUES ('deleted',1,'other'),('other',1,'other');
      INSERT INTO ui_text_drafts(key,value,editor,updated)
        VALUES ('home.join','Mine','deleted',1),('home.create','Theirs','other',1);
      INSERT INTO ui_text_versions(key,value,at,admin) VALUES ('home.join','Live',1,'deleted');`);
    await deleteAccountData(f.db, 'deleted');
    const rows = (query: string) =>
      f.sqlite
        .prepare(query)
        .all()
        .map((r) => Object.values(r)[0]);
    assert.deepEqual(rows('SELECT id FROM accounts'), ['other']);
    assert.deepEqual(rows('SELECT account FROM text_editors'), ['other']);
    assert.deepEqual(rows('SELECT key FROM ui_text_drafts'), ['home.create']);
    // A version is official text, not the account's own, and cannot change.
    assert.deepEqual(rows('SELECT value FROM ui_text_versions'), ['Live']);
  } finally {
    f.sqlite.close();
  }
});
