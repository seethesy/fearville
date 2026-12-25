// Deleting an account with friends, ratings, finished games, a live
// seat and a hosted game leaves no personal data, keeps "Former player" seats
// and keeps the star value of ratings it gave. Local D1 only.
import test from 'node:test';
import { steps } from './cases.ts';
import type { Body, Json } from './api.ts';
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { d1 } from './local-d1.ts';

const base = process.env.CT_TEST_URL || 'http://localhost:3000';
assert.ok(
  ['localhost', '127.0.0.1'].includes(new URL(base).hostname),
  'Fixtures are local-only.',
);
const id = 'del-' + randomBytes(6).toString('hex');
const X = id + '-x',
  Y = id + '-y',
  Z = id + '-z';
const NAME = 'Xavier Quill' + id.slice(-4);
const EMAIL = `${id}-x@example.invalid`;
const COMMENT = 'comment-by-x-' + id;
const NOTE = 'note-by-x-' + id;
const CHAT = 'chat-by-x-' + id;
const HOST_CHAT = 'storyteller-chat-by-x-' + id;
const PHOTO = 'data:image/png;base64,' + id;
const token = {
  [X]: randomBytes(32).toString('base64url'),
  [Y]: randomBytes(32).toString('base64url'),
  [Z]: randomBytes(32).toString('base64url'),
};
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const q = (s: string) => `'${String(s).replace(/'/g, "''")}'`;

function sql(statement: string) {
  return d1(statement);
}
const rows = (statement: string) => sql(statement).at(-1)!.results;

const recap = (players: [string, string][]) =>
  JSON.stringify({
    id: 'R',
    ended: 2,
    winner: 'good',
    script: 'horrors',
    players: players.map(([pid, name]) => ({
      id: pid,
      name,
      role: 'Watchman',
      shown: 'Watchman',
      avatar: pid === 'px' ? PHOTO : 'ghost',
      notebook: pid === 'px' ? { text: NOTE } : undefined,
    })),
    decisions: [
      { id: 'd', at: 1, actor: 'Storyteller', text: `${NAME} was executed.` },
    ],
    messages: [
      { id: 'm', from: 'px', to: 'pz', text: CHAT, at: 1, kind: 'chat' },
    ],
    votes: {},
  });

sql(`
INSERT INTO accounts(id,name,email,created) VALUES (${q(X)},${q(NAME)},${q(EMAIL)},0),(${q(Y)},'Storyteller Y','${id}-y@example.invalid',0),(${q(Z)},'Friend Z','${id}-z@example.invalid',0);
INSERT INTO account_sessions(hash,account,expires) VALUES ('${sha(token[X])}',${q(X)},${Date.now() + 600000}),('${sha(token[Y])}',${q(Y)},${Date.now() + 600000}),('${sha(token[Z])}',${q(Z)},${Date.now() + 600000});
INSERT INTO identities(id,account,provider) VALUES ('google:${X}',${q(X)},'google');
INSERT INTO friendships(requester,addressee,status,created,updated) VALUES (${q(X)},${q(Z)},'accepted',0,0);
INSERT INTO account_settings(account) VALUES (${q(X)});
INSERT INTO account_profiles(account,lobby_name) VALUES (${q(X)},${q(NAME)});
INSERT INTO tutorial_progress(account,tutorial,status,updated) VALUES (${q(X)},'lobby','completed',0);
INSERT INTO games(id,code,host_account,host_name,winner,reason,players,days,nights,started,ended,recap) VALUES ('${id}-g1','111111',${q(Y)},'Storyteller Y','good','test',5,1,1,1,2,${q(
  recap([
    ['px', NAME],
    ['pz', 'Friend Z'],
  ]),
)});
INSERT INTO games(id,code,host_account,host_name,winner,reason,players,days,nights,started,ended,recap) VALUES ('${id}-g2','222222',${q(X)},${q(NAME)},'evil','test',5,1,1,1,2,${q(
  JSON.stringify({
    id: 'R2',
    ended: 2,
    winner: 'evil',
    script: 'horrors',
    players: [
      { id: 'pz', name: 'Friend Z', role: 'Watchman', shown: 'Watchman' },
    ],
    decisions: [
      { id: 'd', at: 1, actor: NAME, text: `${NAME} woke Friend Z.` },
    ],
    messages: [
      { id: 'h', from: 'host', to: 'pz', text: HOST_CHAT, at: 1, kind: 'chat' },
    ],
    votes: {},
  }),
)});
INSERT INTO game_players(game,player,account,name,role,team,won,alive) VALUES ('${id}-g1','px',${q(X)},${q(NAME)},'watchman','good',1,1),('${id}-g1','pz',${q(Z)},'Friend Z','watchman','good',1,1),('${id}-g2','pz',${q(Z)},'Friend Z','watchman','good',0,1);
INSERT INTO storyteller_ratings(game,rater,storyteller,stars,comment,created) VALUES ('${id}-g1',${q(X)},${q(Y)},4,${q(COMMENT)},0),('${id}-g2',${q(Z)},${q(X)},5,'for x',0);
`);

async function call(path: string, account: string, body?: Body) {
  const r = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      'cf-connecting-ip': id,
      ...(account ? { 'X-Account-Authorization': 'Bearer ' + account } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: r.status, data: await r.json<Json>() };
}

// A live table hosted by Y where X holds a player seat.

void test('Deleting an account', async (t) => {
  const step = steps(t);
  const lobby = await call('/api/session', token[Y], {
    action: 'create',
    name: 'Storyteller Y',
  });
  assert.equal(lobby.status, 200, JSON.stringify(lobby.data));
  const joined = await call('/api/session', token[X], {
    action: 'join',
    code: lobby.data.code,
    name: NAME,
  });
  assert.equal(joined.status, 200, JSON.stringify(joined.data));
  assert.ok(
    JSON.stringify(
      rows(`SELECT state FROM sessions WHERE code=${q(lobby.data.code)}`),
    ).includes(NAME),
  );

  // Seed private data in the split layout and a rewind snapshot, rather than
  // only the core row. Deletion must clean all of these storage surfaces.
  const live = rows(
    `SELECT s.state, a.player FROM sessions s JOIN account_seats a ON a.code=s.code WHERE a.account=${q(X)} AND a.host=0`,
  )[0];
  const core = JSON.parse(live.state);
  core.players.find((p: Json) => p.id === live.player).avatar = PHOTO;
  const messages = [
    {
      id: 'private-message',
      from: live.player,
      to: 'all',
      text: CHAT,
      at: 1,
      kind: 'chat',
    },
  ];
  const notebook = { text: NOTE, roles: {}, players: {} };
  const snapshot = {
    ...core,
    messages,
    notebooks: { [live.player]: notebook },
  };
  delete snapshot.storageLayout;
  sql(`UPDATE sessions SET state=${q(JSON.stringify(core))} WHERE code=${q(lobby.data.code)};
INSERT INTO session_parts(code,part,state,rev) VALUES (${q(lobby.data.code)},'chat:00000',${q(JSON.stringify(messages))},1),(${q(lobby.data.code)},${q('notes:' + live.player)},${q(JSON.stringify(notebook))},1);
INSERT INTO session_snapshots(code,id,state) VALUES (${q(lobby.data.code)},'private-snapshot',${q(JSON.stringify(snapshot))});`);

  await step('the account is deleted and its sign-in ends', async () => {
    assert.equal(
      (
        await call('/api/accounts', token[X], {
          action: 'delete',
          confirm: 'DELETE',
        })
      ).status,
      200,
    );
    assert.equal((await call('/api/accounts', token[X])).data.account, null);
  });

  // All checks read the database in one batch: separate wrangler processes
  // touching the local SQLite file while the worker runs can crash the worker.
  const keyed = [
    ['accounts', 'id'],
    ['identities', 'account'],
    ['account_sessions', 'account'],
    ['account_seats', 'account'],
    ['account_settings', 'account'],
    ['account_profiles', 'account'],
    ['tutorial_progress', 'account'],
    ['game_players', 'account'],
    ['friendships', 'requester'],
    ['friendships', 'addressee'],
    ['storyteller_ratings', 'rater'],
    ['storyteller_ratings', 'storyteller'],
  ];
  const tables = rows(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations'",
  ).map((t) => t.name);
  const results = sql(
    [
      ...keyed.map(
        ([table, column]) =>
          `SELECT COUNT(*) AS n FROM ${table} WHERE ${column}=${q(X)};`,
      ),
      `SELECT name FROM game_players WHERE game='${id}-g1' AND player='px';`,
      `SELECT host_name FROM games WHERE id='${id}-g2';`,
      `SELECT r.stars, r.comment, a.name, a.email FROM storyteller_ratings r JOIN accounts a ON a.id=r.rater WHERE r.game='${id}-g1';`,
      `SELECT AVG(stars) AS avg FROM storyteller_ratings WHERE storyteller=${q(Y)};`,
      `SELECT COUNT(*) AS n FROM storyteller_ratings WHERE game='${id}-g2';`,
      ...tables.map((table) => `SELECT * FROM ${table};`),
    ].join('\n'),
  ).map((r) => r.results);

  await step('no row is keyed to the account', async () => {
    // Nothing keyed to the account remains.
    keyed.forEach(([table, column], i) =>
      assert.equal(results[i][0].n, 0, `${table}.${column}`),
    );
  });
  let at: number;

  await step(
    'finished games and given ratings stay without the account',
    async () => {
      at = keyed.length;
      // Former player seats and hosted-game name.
      assert.equal(results[at++][0].name, 'Former player');
      assert.equal(results[at++][0].host_name, 'Former player');
      // Ratings given keep their stars (Y's average unchanged), without comment.
      assert.deepEqual(results[at++], [
        { stars: 4, comment: '', name: 'Former player', email: '' },
      ]);
      assert.equal(results[at++][0].avg, 4);
      // Ratings received as Storyteller are deleted.
      assert.equal(results[at++][0].n, 0);
    },
  );

  await step('no table holds personal data', async () => {
    // No personal data anywhere: every table's rows are free of the name, email,
    // account id, comment, notes, chat text and photo.
    tables.forEach((table, i) => {
      const dump = JSON.stringify(results[at + i]);
      for (const secret of [
        NAME,
        EMAIL,
        X,
        COMMENT,
        NOTE,
        CHAT,
        HOST_CHAT,
        PHOTO,
      ])
        assert.ok(!dump.includes(secret), `${table} still contains ${secret}`);
    });
  });

  // Clean up the remaining fixtures (cascades remove the rest).
  sql(
    `DELETE FROM sessions WHERE code=${q(lobby.data.code)}; DELETE FROM games WHERE id LIKE '${id}-%'; DELETE FROM accounts WHERE id IN (${q(Y)},${q(Z)}) OR (id LIKE 'former-%' AND id NOT IN (SELECT rater FROM storyteller_ratings));`,
  );
});
