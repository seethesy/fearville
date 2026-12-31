// The players' say in whether the AI Storyteller reads public claims, at the
// real table object: accounts, blocks, the switch, storage and restarts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { askListening, LISTENING_TERMS, listens } from '../lib/game/online.ts';
import { seatId } from '../lib/game/storyteller/fixture.ts';
import { uuid } from '../lib/game/types.ts';
import { accountOf, readingTable, type ReadingTable } from './reading-table.ts';

/** What a game keeps of it once it is off. */
const OFF = { agreed: [], closed: true, terms: LISTENING_TERMS };
const reading = (t: ReadingTable) => listens(t.game());
const state = (t: ReadingTable, n: number) => t.seen(n).online?.listening;

void test('every player signed in, in the test and agreed: it is on from the first night', async () => {
  const t = await readingTable();
  assert.deepEqual(await t.start(), []);
  assert.equal(t.game().phase, 'night');
  assert.ok(reading(t));
  assert.deepEqual(state(t, 4), { state: 'on', agreed: true });
});

void test('a guest or an account outside the test cannot agree, and the game plays without it', async () => {
  for (const options of [{ guests: [6] }, { outside: [6] }]) {
    const t = await readingTable(options);
    const refused = await t.start();
    assert.equal(refused.length, 1);
    assert.match(refused[0], /closed test/);
    assert.equal(t.game().phase, 'night');
    assert.ok(!reading(t));
    // The seat that could not agree is not told apart from the others.
    for (const n of [1, 6])
      assert.deepEqual(state(t, n), { state: 'off', agreed: false });
  }
});

void test('with the switch off nobody can be asked, and nobody asked earlier is read', async () => {
  const off = await readingTable({ reads: 'off' });
  assert.match(
    await off.act(1, { action: 'automaticListening', enabled: true }),
    /right now/,
  );
  const late = await readingTable();
  await late.act(1, { action: 'automaticListening', enabled: true });
  for (const n of late.seats) assert.equal(await late.agree(n), '');
  await late.flip('ai.text', 'off');
  assert.equal(await late.act(1, { action: 'startAutomatic' }), '');
  assert.ok(!reading(late));
});

void test('an organizer outside the test cannot offer it', async () => {
  const t = await readingTable({ outside: [1] });
  assert.match(
    await t.act(1, { action: 'automaticListening', enabled: true }),
    /closed test/,
  );
  assert.equal(t.game().online!.listening, undefined);
});

void test('taking it back over a live socket ends it at once and leaves the game alone', async () => {
  const t = await readingTable();
  await t.start();
  await t.day();
  const before = structuredClone(t.game());
  const director = structuredClone(t.director()!);
  assert.equal(await t.agree(3, false), '');
  assert.ok(!reading(t));
  // Neither the game nor its saved copy says who it was.
  await t.settled();
  const saved = await t.db
    .prepare('SELECT state FROM sessions WHERE code=?')
    .bind(t.code)
    .first<{ state: string }>();
  for (const g of [t.game(), JSON.parse(saved!.state)])
    assert.deepEqual(g.online.listening, OFF);
  // Whatever was worked out before can no longer be applied.
  assert.equal(t.director()!.consent, director.consent + 1);
  assert.deepEqual(t.director()!.receipts, director.receipts);
  assert.deepEqual({ ...t.game(), online: 0 }, { ...before, online: 0 });
  // The words the player says are still said.
  assert.equal((await t.say(3, 'still here')).ok, true);
});

void test('it ends when the table’s records change under it', async () => {
  const cases: [string, (t: ReadingTable) => Promise<unknown>][] = [
    [
      'a player blocks another',
      (t) =>
        t.run(
          "INSERT INTO friendships (requester,addressee,status,created,updated) VALUES (?,?,'blocked',0,0)",
          accountOf(2),
          accountOf(7),
        ),
    ],
    [
      'an account leaves the test',
      (t) => t.run('DELETE FROM claim_testers WHERE account=?', accountOf(5)),
    ],
    [
      'an account is deleted',
      (t) => t.run('DELETE FROM accounts WHERE id=?', accountOf(5)),
    ],
    ['the switch goes off', (t) => t.flip('ai.text', 'off')],
    ['AI Storyteller tables close', (t) => t.flip('ai', 'off')],
  ];
  for (const [why, change] of cases) {
    const t = await readingTable();
    await t.start();
    assert.ok(reading(t), why);
    await change(t);
    // The table is told, as it is about every such change.
    await t.table.notify(t.code);
    assert.ok(!reading(t), why);
    assert.equal(t.game().phase, 'night', why);
    assert.ok(t.game().director, why);
  }
});

void test('a change nobody told the table about is found by its alarm and by the next action', async () => {
  for (const by of ['alarm', 'action'] as const) {
    const t = await readingTable();
    await t.start();
    await t.run('DELETE FROM claim_testers WHERE account=?', accountOf(5));
    t.inside.dropSeats();
    if (by === 'alarm') await t.table.alarm();
    else
      await t.act(2, { action: 'saveNotebook', notebook: { text: 'a note' } });
    assert.ok(!reading(t), by);
  }
});

void test('a player who signs out ends it, whatever else that seat is signed in on', async () => {
  const rows: [string, number, boolean][] = [
    ['no other device', 0, false],
    ['a credential that ran out', -1000, false],
    ['another device', 600_000, true],
  ];
  for (const [what, left, valid] of rows) {
    const t = await readingTable();
    await t.start();
    if (left)
      await t.run(
        'INSERT INTO members (token_hash,code,player,host,expires) VALUES (?,?,?,0,?)',
        'older',
        t.code,
        seatId(5),
        Date.now() + left,
      );
    await t.table.notify(t.code);
    assert.ok(reading(t), what);
    await t.run(
      'DELETE FROM members WHERE token_hash=?',
      'credential-' + seatId(5),
    );
    // The records alone end it, unless the seat is still signed in elsewhere.
    await t.table.notify(t.code);
    assert.equal(reading(t), valid, what);
    await t.table.notify(t.code, seatId(5));
    assert.ok(!reading(t), what);
  }
  // In the lobby only their own answer goes.
  const lobby = await readingTable();
  await lobby.act(1, { action: 'automaticListening', enabled: true });
  for (const n of [2, 5]) await lobby.agree(n);
  await lobby.table.notify(lobby.code, seatId(5));
  assert.deepEqual(lobby.game().online!.listening!.agreed, [seatId(2)]);
});

void test('a clock that runs out is kept to while the table’s records cannot be read', async () => {
  const t = await readingTable();
  await t.start();
  await t.day('discussion');
  await t.settled();
  const due = structuredClone(t.game());
  due.deadline = Date.now() - 1;
  await t.inside.commit(due, undefined, 'test', Date.now());
  await t.settled();
  t.inside.dropSeats();
  const prepare = t.db.prepare.bind(t.db);
  let asked = '';
  t.db.prepare = (sql: string) => {
    if (sql.includes('claim_testers')) {
      // By now the game has already moved on.
      asked = t.game().phase;
      throw Error('D1 is away');
    }
    return prepare(sql);
  };
  await t.table.alarm();
  t.db.prepare = prepare;
  assert.equal(asked, 'nomination');
  assert.equal(t.game().phase, 'nomination');
  assert.ok(t.game().deadline! > Date.now());
  // The check that failed ended nothing, and the next one works.
  assert.ok(reading(t));
  await t.run('DELETE FROM claim_testers WHERE account=?', accountOf(5));
  await t.table.alarm();
  assert.ok(!reading(t));
});

void test('a block with somebody who is not at the table changes nothing', async () => {
  const t = await readingTable();
  await t.start();
  await t.run(
    "INSERT INTO accounts (id,name,email,created) VALUES ('other','other','other@example.invalid',0)",
  );
  await t.run(
    "INSERT INTO friendships (requester,addressee,status,created,updated) VALUES (?,'other','blocked',0,0)",
    accountOf(2),
  );
  await t.table.notify(t.code);
  assert.ok(reading(t));
});

void test('switches that cannot be read end nothing', async () => {
  const t = await readingTable();
  await t.start();
  const { forgetFlags } = await import('../lib/flags/flags.ts');
  const prepare = t.db.prepare.bind(t.db);
  forgetFlags();
  t.db.prepare = (sql: string) => {
    if (sql.includes('feature_flags')) throw Error('D1 is away');
    return prepare(sql);
  };
  await t.table.alarm();
  t.db.prepare = prepare;
  assert.ok(reading(t));
});

void test('a copy of the table taken from outside brings no agreement with it', async () => {
  const t = await readingTable();
  await t.start();
  const consent = t.director()!.consent;
  // An administrator's revision, written before a player's answer reached D1.
  await t.run('UPDATE sessions SET version=version+5 WHERE code=?', t.code);
  await t.table.notify(t.code);
  assert.ok(!reading(t));
  assert.equal(t.director()!.consent, consent + 1);

  const lobby = await readingTable();
  await lobby.act(1, { action: 'automaticListening', enabled: true });
  await lobby.agree(2);
  await lobby.settled();
  await lobby.run('UPDATE sessions SET version=version+5 WHERE code=?', t.code);
  await lobby.table.notify(lobby.code);
  assert.deepEqual(lobby.game().online!.listening, askListening());
});

void test('the same answer sent twice is one answer', async () => {
  const t = await readingTable();
  await t.act(1, { action: 'automaticListening', enabled: true });
  const command = {
    action: 'agreeListening',
    agree: true,
    transcript: t.game().online!.transcript,
    requestId: uuid(),
  };
  await t.act(4, command);
  const version = t.inside.meta!.version;
  await t.act(4, command);
  assert.equal(t.inside.meta!.version, version);
  assert.deepEqual(t.game().online!.listening!.agreed, [seatId(4)]);
});

void test('neither the saved copy nor any view says who agreed or why it is off', async () => {
  const t = await readingTable({ outside: [6] });
  await t.start();
  for (const n of t.seats) {
    const shown = JSON.stringify(t.seen(n).online!.listening);
    assert.equal(shown, '{"state":"off","agreed":false}');
  }
  assert.deepEqual(t.game().online!.listening, OFF);
});
