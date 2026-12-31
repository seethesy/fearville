// Village Square text: what a frame may carry, how the Square's own storage
// keeps, pages and deletes what was said, who reads a finished game's
// transcript, and how the table connection says and hears text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  keepsText,
  mergeText,
  parseTextFrame,
  parseTextSend,
  refreshText,
  textCursor,
  TEXT_LIMIT,
  TEXT_PAGE,
  TEXT_UNSENT,
  type TextDelivery,
  type TextMessage,
} from '../lib/game/online/text.ts';
import {
  keepSquareText,
  recapSquarePage,
  squarePage,
  TEXT_ID_USED,
} from '../lib/game/online/square-store.ts';
import {
  houseChannel,
  requireAccess,
  SQUARE,
  type CommsContext,
} from '../lib/game/online.ts';
import { closeLobbyStatements } from '../lib/game/closures.ts';
import { deleteAccountData } from '../lib/accounts/deletion.ts';
import { execute } from '../lib/game/engine.ts';
import { recapOf, returnToLobby } from '../lib/game/lobby.ts';
import { TableConnection } from '../lib/game/socket-client.ts';
import { view } from '../lib/game/view.ts';
import {
  newGame,
  newOnline,
  newPlayer,
  type Actor,
  type Game,
  type Phase,
} from '../lib/game/types.ts';
import {
  speakerName,
  squarePane,
  SQUARE_WORDS,
} from '../components/online/status.ts';

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const host: Actor = { id: 'host', host: true };
const seat = (id: string): Actor => ({ id, host: false });

/** D1 over an in-memory SQLite database with every migration applied. */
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
  const run = (sql: string, params: Value[]) => {
    const prepared = sqlite.prepare(sql);
    return /^\s*(SELECT|WITH)\b/i.test(sql)
      ? { results: prepared.all(...params), meta: { changes: 0 } }
      : {
          results: [],
          meta: { changes: Number(prepared.run(...params).changes) },
        };
  };
  const statement = (sql: string, params: Value[] = []) => ({
    sql,
    params,
    bind: (...values: unknown[]) => statement(sql, values as Value[]),
    first: async () => sqlite.prepare(sql).get(...params) ?? null,
    all: async () => ({ results: sqlite.prepare(sql).all(...params) }),
    run: async () => run(sql, params),
  });
  const db = {
    prepare: (sql: string) => statement(sql),
    batch: async (list: ReturnType<typeof statement>[]) => {
      sqlite.exec('BEGIN');
      try {
        const results = list.map((s) => run(s.sql, s.params));
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  } as unknown as D1Database;
  const account = (id: string) =>
    sqlite
      .prepare('INSERT INTO accounts(id,name,email,created) VALUES (?,?,?,0)')
      .run(id, id, id + '@example.invalid');
  const session = (code: string) =>
    sqlite
      .prepare(
        "INSERT INTO sessions(code,state,version,created) VALUES (?,'{}',0,1)",
      )
      .run(code);
  /** A finished game with its recap; `square` is the recap's transcript. */
  const game = (
    id: string,
    code: string,
    options: {
      square?: string;
      host?: string;
      recap?: string | null;
      players?: Record<string, string | null>;
    } = {},
  ) => {
    sqlite
      .prepare(
        "INSERT INTO games(id,code,host_account,host_name,winner,reason,players,days,nights,started,ended,recap) VALUES (?,?,?,'Host','good','',5,1,1,1,2,?)",
      )
      .run(
        id,
        code,
        options.host ?? null,
        options.recap === undefined
          ? JSON.stringify({
              id,
              players: [],
              ...(options.square ? { square: options.square } : {}),
            })
          : options.recap,
      );
    for (const [player, linked] of Object.entries(options.players ?? {}))
      sqlite
        .prepare(
          "INSERT INTO game_players(game,player,account,name,role,team,won,alive) VALUES (?,?,?,?,'Villager','good',1,1)",
        )
        .run(id, player, linked, player);
  };
  const block = (viewer: string, blocked: string) =>
    sqlite
      .prepare(
        "INSERT INTO friendships(requester,addressee,status,created,updated) VALUES (?,?,'blocked',0,0)",
      )
      .run(viewer, blocked);
  let said = 0;
  /** Keep a message in a transcript; returns it as its readers get it. */
  const say = async (
    transcript: string,
    from: string,
    text: string,
    options: { account?: string | null; code?: string; id?: string } = {},
  ) =>
    (
      await keepSquareText(db, {
        transcript,
        id: options.id ?? ID(++said),
        code: options.code ?? 'CODE01',
        seat: from,
        account: options.account ?? null,
        text,
        at: 1000 + said,
      })
    ).message;
  const texts = (transcript: string) =>
    (
      sqlite
        .prepare(
          'SELECT text FROM square_messages WHERE transcript=? ORDER BY seq',
        )
        .all(transcript) as { text: string }[]
    ).map((row) => row.text);
  return { sqlite, db, account, session, game, block, say, texts };
}

void test('a text frame carries a channel, a transcript, an id and words; anything else a client adds is dropped', () => {
  const sent = parseTextSend({
    type: 'text',
    id: ID(1),
    channel: SQUARE,
    transcript: 't1',
    text: '  Good morning  ',
    // A client cannot name the sender, the time or the order.
    from: 'host',
    seat: 'ada',
    seq: 1,
    at: 5,
    account: 'someone',
  });
  assert.deepEqual(sent, {
    channel: SQUARE,
    transcript: 't1',
    id: ID(1),
    text: 'Good morning',
  });
  const frame = { id: ID(1), channel: SQUARE, transcript: 't1', text: 'Hi' };
  for (const [change, error] of [
    [{ id: 'not-an-id' }, /identifier/],
    [{ id: undefined }, /identifier/],
    [{ channel: 5 }, /conversation/],
    [{ transcript: undefined }, /conversation/],
    [{ text: '   ' }, /Write a message/],
    [{ text: 7 }, /Write a message/],
    [{ text: 'x'.repeat(TEXT_LIMIT + 1) }, /under 1000 characters/],
  ] as const)
    assert.throws(() => parseTextSend({ ...frame, ...change }), error);
  assert.equal(
    parseTextSend({ ...frame, text: 'x'.repeat(TEXT_LIMIT) }).text.length,
    TEXT_LIMIT,
  );
  // Words that look like a command stay words.
  for (const text of ['/advance', '{"action":"advance"}', 'vote yes'])
    assert.equal(parseTextSend({ ...frame, text }).text, text);
  // Only the Village Square keeps what was said.
  assert.equal(keepsText(SQUARE), true);
  assert.equal(keepsText(houseChannel('h1')), false);
  assert.equal(textCursor(null), undefined);
  assert.equal(textCursor('41'), 41);
  for (const forged of ['0', '-3', '1.5', 'abc', '1 OR 1=1'])
    assert.throws(() => textCursor(forged), /Invalid page/);
});

void test('a reader holds each message once, in the server’s order, also after a retry or a catch-up', () => {
  const m = (seq: number, id = ID(seq)): TextMessage => ({
    id,
    seq,
    from: 'ada',
    text: 'm' + seq,
    at: seq,
  });
  // Live copies, overlapping pages and an acknowledged retry add nothing.
  const held = mergeText([m(3), m(1)], [m(2), m(3), m(1)]);
  assert.deepEqual(
    held.map((x) => x.seq),
    [1, 2, 3],
  );
  // The newest page replaces what was held before it; only what arrived
  // live after the page stays, so no gap hides between old and new text.
  const refreshed = refreshText([m(1), m(2), m(3), m(60)], [m(40), m(41)]);
  assert.deepEqual(
    refreshed.map((x) => x.seq),
    [40, 41, 60],
  );
  // Frames from the table: an ack, a delivery, and nothing else.
  const delivery = {
    type: 'text',
    channel: SQUARE,
    transcript: 't',
    message: m(1),
  };
  assert.deepEqual(parseTextFrame(delivery), delivery);
  assert.equal(parseTextFrame({ ...delivery, message: { id: 'x' } }), null);
  assert.equal(parseTextFrame({ type: 'textAck', id: ID(1), ok: true }), null);
  assert.ok(parseTextFrame({ type: 'textAck', id: ID(1), ok: false }));
  assert.equal(parseTextFrame({ type: 'view' }), null);
  assert.equal(parseTextFrame(null), null);
});

void test('the living, the dead and guests speak in the Square; wrong phases, houses, earlier games, removed seats and observers do not', () => {
  const g = newGame('ONLINE', 'Host');
  g.online = newOnline();
  g.players = ['Ada', 'Ben', 'Cy', 'Eli'].map((name, i) => ({
    ...newPlayer(name, i + 1),
    id: name.toLowerCase(),
  }));
  // Cy is dead with no vote left; Eli was removed from the table.
  Object.assign(g.players[2], { alive: false, publicAlive: false });
  g.players[2].ghost = false;
  g.players[3].departed = true;
  const transcript = g.online.transcript;
  const say = (actor: Actor, context: CommsContext = {}, t = transcript) =>
    requireAccess(
      g,
      actor,
      { channel: SQUARE, transcript: t },
      'send',
      context,
    );
  for (const phase of ['lobby', 'discussion', 'voting', 'ended'] as Phase[]) {
    g.phase = phase;
    // A guest's seat is a seat like any other: nothing here names an account.
    for (const actor of [host, seat('ada'), seat('cy')])
      assert.equal(say(actor).send, true, `${actor.id} in ${phase}`);
  }
  g.phase = 'discussion';
  assert.throws(() => say(seat('eli')), /cannot speak/);
  assert.throws(() => say(seat('nobody')), /cannot speak/);
  assert.throws(() => say({ ...host, observer: true }), /cannot speak/);
  assert.throws(() => say(seat('ada'), { muted: true }), /cannot speak/);
  assert.throws(() => say(seat('ada'), {}, 'earlier'), /earlier game/);
  g.online.restricted = ['ben'];
  assert.throws(() => say(seat('ben')), /cannot speak/);
  // Night: nobody speaks, everyone still reads.
  g.phase = 'night';
  assert.throws(() => say(seat('ada')), /cannot speak/);
  assert.equal(
    requireAccess(g, seat('ada'), { channel: SQUARE, transcript }, 'history')
      .history,
    true,
  );
  // A seat in a house has no Square at all, on any connection or over HTTP.
  g.phase = 'discovery';
  g.online.houses = [{ id: 'h1', owner: 'ada', locked: false, created: 1 }];
  g.online.visits = {
    ada: { id: 'v', house: 'h1', session: 's-ada', since: 1 },
  };
  for (const context of [{}, { session: 's-ada' }, { session: 'other' }]) {
    assert.throws(() => say(seat('ada'), context), /cannot speak/);
    assert.throws(
      () =>
        requireAccess(
          g,
          seat('ada'),
          { channel: SQUARE, transcript },
          'history',
          context,
        ),
      /nothing to read/,
    );
  }
  // Everyone else keeps the Square through Discovery.
  assert.equal(say(seat('cy')).send, true);
  // The next game has a transcript of its own: the old one is refused.
  g.phase = 'ended';
  g.winner = 'good';
  returnToLobby(g, 5);
  assert.notEqual(g.online!.transcript, transcript);
  assert.throws(() => say(seat('ada')), /earlier game/);
  // A table in person has no Square.
  delete g.online;
  assert.throws(() => say(seat('ada')), /Online Play is off/);
});

void test('a retry keeps one copy; the same id with another author or other words fails', async () => {
  const { db, texts } = fixture();
  const entry = {
    transcript: 't1',
    id: ID(1),
    code: 'CODE01',
    seat: 'ada',
    account: null,
    text: 'Hello all',
    at: 10,
  };
  const first = await keepSquareText(db, entry);
  assert.equal(first.fresh, true);
  assert.deepEqual(first.message, {
    id: ID(1),
    seq: first.message.seq,
    from: 'ada',
    text: 'Hello all',
    at: 10,
  });
  // The same message again, later: the first copy, nothing new.
  const again = await keepSquareText(db, { ...entry, at: 99 });
  assert.equal(again.fresh, false);
  assert.deepEqual(again.message, first.message);
  await assert.rejects(
    keepSquareText(db, { ...entry, text: 'Hello all!' }),
    new RegExp(TEXT_ID_USED),
  );
  await assert.rejects(
    keepSquareText(db, { ...entry, seat: 'ben' }),
    new RegExp(TEXT_ID_USED),
  );
  assert.deepEqual(texts('t1'), ['Hello all']);
  // The id belongs to its transcript: another game may use it.
  const other = await keepSquareText(db, { ...entry, transcript: 't2' });
  assert.equal(other.fresh, true);
  assert.ok(other.message.seq > first.message.seq);
  assert.deepEqual(texts('t2'), ['Hello all']);
});

void test('paging back through a long transcript loses nothing, and blocked authors are left out before a page is cut', async () => {
  const { db, say } = fixture();
  const total = TEXT_PAGE * 2 + 20;
  for (let i = 1; i <= total; i++)
    await say('t1', i % 3 === 0 ? 'ben' : 'ada', 'line ' + i);
  // Another game under the same code never shows up in these pages.
  await say('t2', 'ada', 'other game');
  const read = async (seats: string[] = []) => {
    const pages: TextMessage[][] = [];
    let before: number | undefined;
    for (;;) {
      const page = await squarePage(db, 't1', { before, filter: { seats } });
      pages.unshift(page.items);
      if (page.before === null) break;
      before = page.before;
    }
    return pages;
  };
  const pages = await read();
  assert.deepEqual(
    pages.map((p) => p.length),
    [20, TEXT_PAGE, TEXT_PAGE],
  );
  assert.deepEqual(
    pages.flat().map((m) => m.text),
    Array.from({ length: total }, (_, i) => 'line ' + (i + 1)),
  );
  const seqs = pages.flat().map((m) => m.seq);
  assert.deepEqual(
    seqs,
    [...seqs].sort((a, b) => a - b),
  );
  // Ben is blocked: his lines are gone before paging, so pages stay full
  // and their sizes say nothing about what was left out.
  const visible = Array.from({ length: total }, (_, i) => i + 1).filter(
    (i) => i % 3 !== 0,
  );
  const filtered = await read(['ben']);
  assert.deepEqual(
    filtered.map((p) => p.length),
    [visible.length - TEXT_PAGE, TEXT_PAGE],
  );
  assert.deepEqual(
    filtered.flat().map((m) => m.text),
    visible.map((i) => 'line ' + i),
  );
  assert.ok(filtered.flat().every((m) => m.from === 'ada'));
  // The newest page alone is the live window a seat returns to.
  const newest = await squarePage(db, 't1');
  assert.equal(newest.items.at(-1)?.text, 'line ' + total);
  assert.equal(newest.items.length, TEXT_PAGE);
  assert.deepEqual(await squarePage(db, 'no-such-transcript'), {
    items: [],
    before: null,
  });
});

void test('after play, an account that took part reads the right game’s transcript; nobody else does', async () => {
  const { db, account, game, say, block } = fixture();
  for (const id of ['storyteller', 'ada-account', 'ben-account', 'stranger'])
    account(id);
  // Two games under one code, each with its own transcript.
  game('CODE01:1', 'CODE01', {
    square: 't1',
    host: 'storyteller',
    players: { ada: 'ada-account', ben: 'ben-account', guest: null },
  });
  game('CODE01:2', 'CODE01', {
    square: 't2',
    host: 'storyteller',
    players: { ada: 'ada-account' },
  });
  await say('t1', 'ada', 'lobby hello', { account: 'ada-account' });
  await say('t1', 'ben', 'day one', { account: 'ben-account' });
  await say('t1', 'host', 'well played', { account: 'storyteller' });
  await say('t1', 'guest', 'bye');
  await say('t2', 'ada', 'second game', { account: 'ada-account' });
  const read = async (who: string, id: string) => {
    const page = await recapSquarePage(db, who, id);
    return page && { me: page.me, texts: page.items.map((m) => m.text) };
  };
  const first = ['lobby hello', 'day one', 'well played', 'bye'];
  assert.deepEqual(await read('ada-account', 'CODE01:1'), {
    me: 'ada',
    texts: first,
  });
  assert.deepEqual(await read('storyteller', 'CODE01:1'), {
    me: 'host',
    texts: first,
  });
  // The same code, another game: its own text only.
  assert.deepEqual(await read('ada-account', 'CODE01:2'), {
    me: 'ada',
    texts: ['second game'],
  });
  // Ben played the first game only; a stranger played neither; a guest has
  // no account to ask with.
  assert.equal(await read('ben-account', 'CODE01:2'), null);
  assert.equal(await read('stranger', 'CODE01:1'), null);
  assert.equal(await read('', 'CODE01:1'), null);
  assert.equal(await read('ada-account', 'CODE01:9'), null);
  // Blocks hold after play: Ada blocked Ben's account and the Storyteller's.
  block('ada-account', 'ben-account');
  assert.deepEqual((await read('ada-account', 'CODE01:1'))?.texts, [
    'lobby hello',
    'well played',
    'bye',
  ]);
  block('ada-account', 'storyteller');
  assert.deepEqual((await read('ada-account', 'CODE01:1'))?.texts, [
    'lobby hello',
    'bye',
  ]);
  // Ben's own view is untouched by Ada's blocks.
  assert.deepEqual((await read('ben-account', 'CODE01:1'))?.texts, first);
});

void test('a seat linked to a blocked account after it spoke is still left out after play', async () => {
  const { db, account, game, say, block } = fixture();
  for (const id of ['ada-account', 'late-account']) account(id);
  game('CODE01:1', 'CODE01', {
    square: 't1',
    players: { ada: 'ada-account', late: 'late-account' },
  });
  // The seat spoke as a guest; its account was linked when the game ended.
  await say('t1', 'late', 'said as a guest');
  await say('t1', 'ada', 'mine', { account: 'ada-account' });
  block('ada-account', 'late-account');
  assert.deepEqual(
    (await recapSquarePage(db, 'ada-account', 'CODE01:1'))?.items.map(
      (m) => m.text,
    ),
    ['mine'],
  );
});

void test('recaps without a transcript stay readable and show no Square text', async () => {
  const { db, account, game, say } = fixture();
  account('ada-account');
  // A game played in person, a recap saved without detail, and one whose
  // stored recap is not JSON: each has a recap row and no transcript.
  game('PLAIN1:1', 'PLAIN1', { players: { ada: 'ada-account' } });
  game('OLD001:1', 'OLD001', { recap: null, players: { ada: 'ada-account' } });
  game('ODD001:1', 'ODD001', {
    recap: 'not json',
    players: { ada: 'ada-account' },
  });
  await say('stray', 'ada', 'unrelated text', { code: 'PLAIN1' });
  for (const id of ['PLAIN1:1', 'OLD001:1', 'ODD001:1'])
    assert.deepEqual(await recapSquarePage(db, 'ada-account', id), {
      items: [],
      before: null,
      me: 'ada',
    });
});

void test('a transcript lasts as long as its recap: closing a table removes only text no recap holds', async () => {
  const { sqlite, db, session, game, say, texts } = fixture();
  session('CODE01');
  session('OTHER1');
  game('CODE01:1', 'CODE01', { square: 'finished' });
  await say('finished', 'ada', 'kept with the recap');
  await say('lobby-now', 'ada', 'the next lobby, never played');
  await say('elsewhere', 'ada', 'another table', { code: 'OTHER1' });
  // The Storyteller closes the lobby.
  await db.batch(closeLobbyStatements(db, 'CODE01', 5));
  assert.deepEqual(texts('finished'), ['kept with the recap']);
  assert.deepEqual(texts('lobby-now'), []);
  assert.deepEqual(texts('elsewhere'), ['another table']);
  // A recap deleted while its table is open (the Storyteller took the
  // game's end back) leaves the text of the game that goes on.
  game('OTHER1:1', 'OTHER1', { square: 'elsewhere' });
  sqlite.prepare("DELETE FROM games WHERE id='OTHER1:1'").run();
  assert.deepEqual(texts('elsewhere'), ['another table']);
  // With the table gone, a deleted recap takes its transcript along.
  sqlite.prepare("DELETE FROM games WHERE id='CODE01:1'").run();
  assert.deepEqual(texts('finished'), []);
  // And a table deleted with no recap leaves nothing behind.
  sqlite.prepare("DELETE FROM sessions WHERE code='OTHER1'").run();
  assert.deepEqual(texts('elsewhere'), []);
  // A recap that is not JSON blocks neither deletion.
  session('ODD001');
  game('ODD001:1', 'ODD001', { recap: 'not json' });
  await say('odd', 'ada', 'odd', { code: 'ODD001' });
  sqlite.prepare("DELETE FROM sessions WHERE code='ODD001'").run();
  sqlite.prepare("DELETE FROM games WHERE id='ODD001:1'").run();
  assert.deepEqual(texts('odd'), []);
});

void test('deleting an account removes what it wrote in every Square and leaves everyone else’s text', async () => {
  const { sqlite, db, account, game, say, texts } = fixture();
  for (const id of ['deleted', 'other', 'storyteller']) account(id);
  // A finished game the account played, and an open table it sits at.
  game('DONE01:1', 'DONE01', {
    square: 'done',
    host: 'storyteller',
    players: { px: 'deleted', po: 'other', late: 'deleted' },
  });
  const open = newGame('OPEN01', 'Storyteller');
  open.online = newOnline();
  sqlite
    .prepare(
      'INSERT INTO sessions(code,state,version,created) VALUES (?,?,0,1)',
    )
    .run('OPEN01', JSON.stringify(open));
  sqlite
    .prepare(
      "INSERT INTO account_seats(id,account,code,player,host) VALUES ('OPEN01:py','deleted','OPEN01','py',0),('OPEN01:pz','other','OPEN01','pz',0)",
    )
    .run();
  await say('done', 'px', 'mine, signed in', {
    account: 'deleted',
    code: 'DONE01',
  });
  // Said before the seat was linked to the account.
  await say('done', 'late', 'mine, as a guest', { code: 'DONE01' });
  await say('done', 'po', 'someone else', { account: 'other', code: 'DONE01' });
  await say('done', 'host', 'the Storyteller', {
    account: 'storyteller',
    code: 'DONE01',
  });
  await say('live', 'py', 'mine at the open table', { code: 'OPEN01' });
  await say('live', 'pz', 'theirs at the open table', {
    account: 'other',
    code: 'OPEN01',
  });
  await deleteAccountData(db, 'deleted');
  assert.deepEqual(texts('done'), ['someone else', 'the Storyteller']);
  assert.deepEqual(texts('live'), ['theirs at the open table']);
  // The others still read the finished game's transcript.
  assert.deepEqual(
    (await recapSquarePage(db, 'other', 'DONE01:1'))?.items.map((m) => m.text),
    ['someone else', 'the Storyteller'],
  );
  // A Storyteller's account: its own words go from the games it ran.
  await deleteAccountData(db, 'storyteller');
  assert.deepEqual(texts('done'), ['someone else']);
});

void test('deleting an account that runs an open table leaves the Storyteller text of an earlier table with the same code', async () => {
  const { sqlite, db, account, game, texts } = fixture();
  for (const id of ['deleted', 'earlier']) account(id);
  const entry = { code: 'REUSE1', seat: 'host', account: null };
  // An earlier table used the code; its recap still holds its transcript.
  game('REUSE1:1', 'REUSE1', { square: 'earlier', host: 'earlier' });
  await keepSquareText(db, {
    ...entry,
    transcript: 'earlier',
    id: ID(901),
    text: 'the earlier Storyteller',
    at: 50,
  });
  // The same code now names a table the deleted account runs.
  sqlite
    .prepare(
      "INSERT INTO sessions(code,state,version,created) VALUES ('REUSE1','{}',0,100)",
    )
    .run();
  sqlite
    .prepare(
      "INSERT INTO account_seats(id,account,code,player,host) VALUES ('REUSE1:host','deleted','REUSE1','host',1)",
    )
    .run();
  await keepSquareText(db, {
    ...entry,
    transcript: 'now',
    id: ID(902),
    text: 'mine, before signing in',
    at: 150,
  });
  await deleteAccountData(db, 'deleted');
  assert.deepEqual(texts('earlier'), ['the earlier Storyteller']);
  assert.deepEqual(texts('now'), []);
});

void test('Square text is never game state: no message, recap, snapshot or view holds it, and game chat never enters the Square', () => {
  const g = newGame('ONLINE', 'Host');
  g.online = newOnline();
  g.players = ['Ada', 'Ben', 'Cy', 'Dee', 'Eli'].map((name, i) => ({
    ...newPlayer(name, i + 1),
    id: name.toLowerCase(),
  }));
  // The game's own conversations: a private message and an announcement.
  execute(
    g,
    seat('ada'),
    { action: 'chat', text: 'private to Storyteller' },
    1,
  );
  execute(g, host, { action: 'chat', to: 'all', text: 'announcement' }, 2);
  assert.deepEqual(
    g.messages.map((m) => m.text),
    ['private to Storyteller', 'announcement'],
  );
  // Online Play holds who is where, never what was said.
  assert.deepEqual(Object.keys(g.online).sort(), [
    'houses',
    'transcript',
    'visits',
  ]);
  const recap = recapOf(g, 3);
  assert.equal(recap.square, g.online.transcript);
  assert.deepEqual(
    Object.keys(view(g, seat('ada'), 1, 3).online ?? {}).sort(),
    [
      'place',
      'restricted',
      'square',
      'transcript',
      'visit',
      'voice',
      'warning',
    ],
  );
  // Only the Square's own store writes its table, and it reads nothing of
  // the game: chat, notes, role messages and reports have no way in.
  const sources = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory()
        ? sources(`${dir}/${entry.name}`)
        : /\.(ts|tsx)$/.test(entry.name)
          ? [`${dir}/${entry.name}`]
          : [],
    );
  const writers = ['lib', 'app', 'components', 'hooks']
    .flatMap(sources)
    .filter((file) =>
      /INSERT INTO square_messages|UPDATE square_messages/.test(
        readFileSync(file, 'utf8'),
      ),
    );
  assert.deepEqual(writers, ['lib/game/online/square-store.ts']);
  const store = readFileSync('lib/game/online/square-store.ts', 'utf8');
  // Of a table's own row it asks one thing, when the table was created,
  // and never the game stored there.
  assert.doesNotMatch(store, /session_parts|session_snapshots/);
  assert.doesNotMatch(store, /\bs\.(?!code\b|created\b)\w+|sessions\.\w+/);
  assert.equal(store.match(/\bsessions\b/g)?.length, 1);
  assert.doesNotMatch(store, /player_reports|notebook/);
});

class Socket {
  sent: string[] = [];
  readyState = 0;
  onopen: WebSocket['onopen'] = null;
  onclose: WebSocket['onclose'] = null;
  onerror: WebSocket['onerror'] = null;
  onmessage: WebSocket['onmessage'] = null;
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.onopen?.call(this as unknown as WebSocket, new Event('open'));
  }
  drop() {
    this.readyState = 3;
    this.onclose?.call(
      this as unknown as WebSocket,
      new Event('close') as CloseEvent,
    );
  }
  message(data: unknown) {
    this.onmessage?.call(
      this as unknown as WebSocket,
      { data: JSON.stringify(data) } as MessageEvent,
    );
  }
  texts() {
    return this.sent
      .map((raw) => JSON.parse(raw) as { type: string; id?: string })
      .filter((frame) => frame.type === 'text');
  }
}
function clock() {
  let now = 0,
    id = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const setTimer = ((fn: () => void, ms: number) => {
    timers.set(++id, { fn, at: now + ms });
    return id;
  }) as unknown as typeof setTimeout;
  const clearTimer = ((key: number) =>
    timers.delete(key)) as unknown as typeof clearTimeout;
  const advance = (ms: number) => {
    const end = now + ms;
    for (;;) {
      const next = [...timers]
        .filter(([, v]) => v.at <= end)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      now = next[1].at;
      timers.delete(next[0]);
      next[1].fn();
    }
    now = end;
  };
  return { setTimer, clearTimer, advance };
}

void test('the table connection says text once, hears deliveries, and a lost answer is a refusal to retry, never a replay or a reconnect', async () => {
  const time = clock(),
    sockets: Socket[] = [],
    heard: TextDelivery[] = [],
    states: boolean[] = [];
  let views = 0;
  const g: Game = newGame('123456', 'Host');
  const connection = new TableConnection({
    code: g.code,
    me: 'host',
    ...time,
    connect: () => {
      const socket = new Socket();
      sockets.push(socket);
      return socket as unknown as WebSocket;
    },
    poll: async () => {},
    status: (open) => states.push(open),
    view: () => views++,
    text: (frame) => heard.push(frame),
  });
  const request = {
    channel: SQUARE,
    transcript: 't1',
    id: ID(1),
    text: 'Hello',
  };
  connection.start();
  // No open connection: refused at once, nothing sent.
  assert.deepEqual(await connection.say(request), {
    type: 'textAck',
    id: ID(1),
    ok: false,
    error: TEXT_UNSENT,
  });
  const live = (socket: Socket, version: number) => {
    socket.open();
    socket.message({
      type: 'view',
      version,
      serverNow: 1000,
      data: view(g, host, version, 1000),
    });
  };
  live(sockets[0], 1);
  const message = { id: ID(1), seq: 7, from: 'host', text: 'Hello', at: 5 };
  const said = connection.say(request);
  assert.deepEqual(sockets[0].texts(), [{ type: 'text', ...request }]);
  // Another message's answer settles nothing; the matching one does.
  sockets[0].message({ type: 'textAck', id: ID(2), ok: true, message });
  sockets[0].message({ type: 'textAck', id: ID(1), ok: true, message });
  assert.deepEqual((await said).message, message);
  // A delivery reaches the listener and is neither a view nor an ack.
  const delivery = {
    type: 'text',
    channel: SQUARE,
    transcript: 't1',
    message: { ...message, id: ID(3), seq: 8, from: 'ada' },
  };
  sockets[0].message(delivery);
  assert.deepEqual(heard, [delivery]);
  assert.equal(views, 1);
  // The connection drops before the answer: the send is refused, and the
  // new connection does not send it again by itself.
  const lost = connection.say({ ...request, id: ID(4) });
  sockets[0].drop();
  assert.equal((await lost).ok, false);
  time.advance(6000);
  live(sockets[1], 2);
  assert.deepEqual(sockets[1].texts(), []);
  // The sender says it again with the same id: one frame, one answer.
  const retried = connection.say({ ...request, id: ID(4) });
  assert.deepEqual(
    sockets[1].texts().map((frame) => frame.id),
    [ID(4)],
  );
  sockets[1].message({
    type: 'textAck',
    id: ID(4),
    ok: true,
    message: { ...message, id: ID(4), seq: 9 },
  });
  assert.equal((await retried).ok, true);
  // No answer in ten seconds: refused, with the table connection left open
  // so actions go on.
  const before = states.length;
  const silent = connection.say({ ...request, id: ID(5) });
  time.advance(10000);
  assert.deepEqual(await silent, {
    type: 'textAck',
    id: ID(5),
    ok: false,
    error: TEXT_UNSENT,
  });
  assert.equal(states.length, before);
  assert.equal(sockets.length, 2);
  assert.equal(sockets[1].readyState, 1);
  // A refusal from the table comes back as it is.
  const refused = connection.say({ ...request, id: ID(6) });
  sockets[1].message({
    type: 'textAck',
    id: ID(6),
    ok: false,
    error: 'You cannot speak there right now.',
    muted: true,
  });
  assert.deepEqual(
    [(await refused).error, (await refused).muted],
    ['You cannot speak there right now.', true],
  );
  connection.stop();
});

void test('the Square pane names a public destination and puts the status line where the composer would be', () => {
  assert.match(SQUARE_WORDS.audience, /Everyone at the table reads this/);
  assert.match(SQUARE_WORDS.send, /everyone/);
  assert.match(SQUARE_WORDS.label, /Village Square/);
  const online = {
    transcript: 't',
    place: 'square' as const,
    square: { send: true, history: true },
    visit: null,
    restricted: false,
    warning: false,
  };
  // In the Square: the composer, and the header says the Square is public.
  const open = squarePane(online, false);
  assert.deepEqual([open.reading, open.speaking], [true, true]);
  assert.match(open.status, /public to the table/);
  // Night: read-only, the line stands in for the composer.
  const night = squarePane(
    { ...online, place: 'none', square: { send: false, history: true } },
    false,
  );
  assert.deepEqual([night.reading, night.speaking], [true, false]);
  assert.match(night.status, /quiet for the night/);
  // A muted account and a restricted seat read and do not get a composer.
  const muted = squarePane(online, true);
  assert.deepEqual([muted.reading, muted.speaking], [true, false]);
  assert.match(muted.status, /muted for this account/);
  const restricted = squarePane(
    { ...online, restricted: true, square: { send: false, history: true } },
    false,
  );
  assert.deepEqual([restricted.reading, restricted.speaking], [true, false]);
  assert.match(restricted.status, /restricted your chat/);
  // In a house: nothing of the Square, not even what was said before.
  const house = squarePane(
    { ...online, place: 'house', square: { send: false, history: false } },
    false,
  );
  assert.deepEqual([house.reading, house.speaking], [false, false]);
  assert.match(house.status, /closed to you until you leave/);
  // Names beside messages: the Storyteller by title, a seat by its name.
  const players = [{ id: 'ada', name: 'Ada' }];
  assert.equal(speakerName(players, 'host'), 'Storyteller');
  assert.equal(speakerName(players, 'ada'), 'Ada');
  assert.equal(speakerName(players, 'gone'), 'Former player');
});
