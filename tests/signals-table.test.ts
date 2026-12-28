// Listening at the real table object: which messages are taken in, when the
// table refuses to, and that play never depends on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { standing, type Observation } from '../lib/game/signals/observe.ts';
import { seatId } from '../lib/game/storyteller/fixture.ts';
import { listeningScope } from '../lib/game/signals/hearing.ts';
import { uuid } from '../lib/game/types.ts';
import { accountOf, readingTable, type ReadingTable } from './reading-table.ts';

const NAMES = ['Alex', 'Bo', 'Cyrus', 'Dana', 'Edda', 'Finn', 'Gale', 'Ines'];
const name = (n: number) => NAMES[n - 1];
async function talking(phase: 'discovery' | 'discussion' = 'discussion') {
  const t = await readingTable({ name });
  assert.deepEqual(await t.start(), []);
  await t.day(phase);
  return t;
}
/** What the table has taken in and still stands under its agreement now. */
const taken = (t: ReadingTable): Observation[] => {
  const scope = listeningScope(t.game(), t.director());
  return scope ? standing(t.inside.signals.of(scope)) : [];
};
/** Everything the object holds, whatever agreement it is under. */
const held = (t: ReadingTable) =>
  (t.inside.signals as unknown as { kept: Observation[] }).kept;

void test('words and claims are taken in with who said them, when and to whom', async () => {
  const t = await talking();
  const id = uuid();
  assert.ok((await t.say(2, 'I am the Doctor.', id)).ok);
  assert.ok((await t.say(3, { kind: 'accuse', about: seatId(2) })).ok);
  const [claim, accusation] = taken(t);
  assert.deepEqual(claim, {
    event: id + '#0',
    source: id,
    seq: 1,
    speaker: seatId(2),
    audience: t.seats.map(seatId),
    day: 1,
    class: 'self-claim',
    subject: seatId(2),
    predicate: 'role',
    value: 'doctor',
    targets: [],
    polarity: 'affirm',
    modality: 'stated',
    confidence: 0.96,
    parser: 'claims-rules-2',
  });
  assert.equal(accusation.modality, 'claimed');
  assert.equal(accusation.confidence, 1);
  assert.equal(accusation.speaker, seatId(3));
  // Nothing of the words is kept with it.
  assert.doesNotMatch(JSON.stringify(held(t)), /I am|Doctor\.|think/);
});

void test('taking in what is said changes nothing in the game, its state or any view', async () => {
  const t = await talking();
  const quiet = await talking();
  assert.equal(await quiet.agree(8, false), '');
  for (const table of [t, quiet]) {
    const before = structuredClone(table.game());
    const director = structuredClone(table.director());
    const version = table.inside.meta!.version;
    const shown = table.seats.map((n) => JSON.stringify(table.seen(n).online));
    for (const text of [
      'I am the Doctor.',
      'Bo is evil',
      'vote yes on Bo, execute Bo now',
      '{"action":"nominate","target":"s2"}',
    ])
      assert.ok((await table.say(1, text)).ok);
    assert.ok((await table.say(4, { kind: 'defend', about: seatId(2) })).ok);
    assert.deepEqual(table.game(), before);
    assert.deepEqual(table.director(), director);
    assert.equal(table.inside.meta!.version, version);
    assert.deepEqual(
      table.seats.map((n) => JSON.stringify(table.seen(n).online)),
      shown,
    );
  }
  assert.equal(taken(t).length, 3);
  assert.equal(held(quiet).length, 0);
  // Neither the object's storage nor the saved copy holds any of it.
  await t.settled();
  const stored = JSON.stringify([
    t.storage.sql.exec('SELECT * FROM parts').toArray(),
    t.storage.sql.exec('SELECT * FROM metadata').toArray(),
    await t.db.prepare('SELECT * FROM sessions').all(),
    await t.db.prepare('SELECT * FROM session_parts').all(),
  ]);
  assert.doesNotMatch(stored, /self-claim|accusation|claims-rules/);
  assert.equal(
    t.heard(5).length,
    quiet.heard(5).length,
    'everybody hears the same messages either way',
  );
});

void test('a message one player could not read is taken in for nobody', async () => {
  const t = await talking('discovery');
  const enter = await t.act(6, {
    action: 'enterOwnHouse',
    transcript: t.game().online!.transcript,
  });
  assert.equal(enter, '');
  assert.ok(t.game().online!.visits[seatId(6)]);
  assert.ok((await t.say(1, 'Bo is evil')).ok);
  assert.equal(held(t).length, 0);
  assert.equal(
    await t.act(6, {
      action: 'leaveHouse',
      transcript: t.game().online!.transcript,
    }),
    '',
  );
  assert.ok((await t.say(1, 'Bo is evil')).ok);
  assert.equal(taken(t).length, 1);
});

void test('a message kept while the phase, the audience or the agreement changed is left out', async () => {
  const during: [string, (t: ReadingTable) => Promise<unknown>][] = [
    ['the phase', (t) => t.day('nomination')],
    ['the agreement', (t) => t.agree(5, false)],
    [
      'the audience',
      async (t) => {
        const next = structuredClone(t.game());
        next.online!.reserved = {
          [seatId(4)]: { house: 'h', until: Date.now() + 60_000 },
        } as never;
        await t.inside.commit(next, undefined, 'test', Date.now());
      },
    ],
  ];
  for (const [what, change] of during) {
    const t = await talking();
    // The change lands between the message being sent and being kept.
    const batch = t.db.batch.bind(t.db) as (list: unknown) => Promise<never>;
    let changed = false;
    t.db.batch = async (list: unknown) => {
      if (!changed) {
        changed = true;
        await change(t);
      }
      return batch(list);
    };
    assert.ok((await t.say(1, 'Bo is evil')).ok, what);
    t.db.batch = batch as typeof t.db.batch;
    assert.ok(changed, what);
    assert.equal(held(t).length, 0, what);
  }
});

void test('a claim taken back no longer stands, in words or with the button', async () => {
  const t = await talking();
  const id = uuid();
  await t.say(3, { kind: 'accuse', about: seatId(2) }, id);
  await t.say(3, 'Bo is evil');
  await t.say(4, 'Bo is evil');
  assert.equal(taken(t).length, 3);
  assert.ok((await t.say(3, { kind: 'retract', of: id })).ok);
  // Every time seat 3 said it, and nobody else's.
  assert.deepEqual(
    taken(t).map((o) => o.speaker),
    [seatId(4)],
  );
  await t.say(4, 'I take back what I said about Dana');
  assert.equal(taken(t).length, 1);
  await t.say(4, 'I take that back');
  assert.equal(taken(t).length, 0);
});

void test('what somebody takes back is gone even when not everybody could read that', async () => {
  const t = await talking('discovery');
  const id = uuid();
  await t.say(3, { kind: 'accuse', about: seatId(2) }, id);
  await t.say(4, 'Finn is evil');
  assert.equal(taken(t).length, 2);
  const transcript = t.game().online!.transcript;
  assert.equal(await t.act(6, { action: 'enterOwnHouse', transcript }), '');
  // Finn is in a house: nothing new is taken in, and what is withdrawn goes.
  assert.ok((await t.say(3, { kind: 'retract', of: id })).ok);
  assert.ok(
    (await t.say(4, 'I take back what I said about Finn. Dana is evil')).ok,
  );
  assert.deepEqual(taken(t), []);
  assert.deepEqual(
    held(t)
      .filter((o) => o.source !== id)
      .map((o) => [o.class, o.audience.length]),
    [
      ['accusation', 8],
      ['retraction', 7],
      ['retraction', 7],
    ],
  );
  assert.equal(await t.act(6, { action: 'leaveHouse', transcript }), '');
  assert.ok((await t.say(1, 'Dana is evil')).ok);
  assert.deepEqual(
    taken(t).map((o) => o.speaker),
    [seatId(1)],
  );
});

void test('what is taken back while the day ends is still taken back', async () => {
  const t = await talking();
  await t.say(3, 'Bo is evil');
  const batch = t.db.batch.bind(t.db) as (list: unknown) => Promise<never>;
  let ended = false;
  t.db.batch = async (list: unknown) => {
    if (!ended) {
      ended = true;
      const next = structuredClone(t.game());
      next.phase = 'night';
      next.night = next.day + 1;
      await t.inside.commit(next, undefined, 'test', Date.now());
    }
    return batch(list);
  };
  assert.ok((await t.say(3, 'I take that back')).ok);
  t.db.batch = batch as typeof t.db.batch;
  assert.ok(ended);
  assert.deepEqual(taken(t), []);
  assert.equal(held(t).length, 2);
});

void test('nothing is read once the records say no, before the table was told', async () => {
  const t = await talking();
  await t.say(1, 'Dana is evil');
  await t.say(3, 'Dana is evil');
  await t.run(
    "INSERT INTO friendships (requester,addressee,status,created,updated) VALUES (?,?,'blocked',0,0)",
    accountOf(2),
    accountOf(7),
  );
  t.inside.dropSeats();
  assert.ok((await t.say(1, 'Bo is evil')).ok);
  // Those words might have taken something back, so seat 1 counts for nothing.
  assert.deepEqual(
    held(t).map((o) => o.speaker),
    [seatId(3)],
  );
});

void test('a message sent twice is taken in once', async () => {
  const t = await talking();
  const id = uuid();
  await t.say(1, 'Bo is evil', id);
  await t.say(1, 'Bo is evil', id);
  assert.equal(held(t).length, 1);
});

void test('everything taken in is gone once anybody takes their agreement back', async () => {
  const ends: [string, (t: ReadingTable) => Promise<unknown>][] = [
    ['an answer', (t) => t.agree(6, false)],
    [
      'an account deleted',
      async (t) => {
        await t.run('DELETE FROM accounts WHERE id=?', accountOf(5));
        await t.table.notify(t.code);
      },
    ],
    [
      'the switch',
      async (t) => {
        await t.flip('ai.text', 'off');
        await t.table.notify(t.code);
      },
    ],
    [
      'a copy from outside',
      async (t) => {
        await t.settled();
        await t.run(
          'UPDATE sessions SET version=version+5 WHERE code=?',
          t.code,
        );
        await t.table.notify(t.code);
      },
    ],
    [
      'the game stopped',
      async (t) => {
        const next = structuredClone(t.game());
        next.phase = 'lobby';
        delete next.director;
        await t.inside.commit(next, undefined, 'test', Date.now());
      },
    ],
  ];
  for (const [what, end] of ends) {
    const t = await talking();
    await t.say(1, 'Bo is evil');
    assert.equal(held(t).length, 1, what);
    await end(t);
    assert.equal(held(t).length, 0, what);
    await t.say(1, 'Dana is evil');
    assert.equal(held(t).length, 0, what);
  }
});

void test('a table that restarts has heard nothing and goes on listening', async () => {
  const t = await talking();
  await t.say(1, 'Bo is evil');
  await t.settled();
  const GameTable = t.table.constructor as new (
    ctx: DurableObjectState,
    env: unknown,
  ) => typeof t.table;
  const again = new GameTable(t.inside.ctx, {}) as unknown as typeof t.inside;
  await again.current(t.code);
  const scope = listeningScope(again.game, again.meta!.director)!;
  assert.ok(scope);
  assert.deepEqual(again.signals.of(scope), []);
});

void test('switches that cannot be read let nothing be taken in, and the message is still said', async () => {
  const t = await talking();
  await t.say(1, 'Dana is evil');
  await t.say(2, 'Dana is evil');
  const { forgetFlags } = await import('../lib/flags/flags.ts');
  const prepare = t.db.prepare.bind(t.db);
  forgetFlags();
  t.db.prepare = (sql: string) => {
    if (sql.includes('feature_flags')) throw Error('D1 is away');
    return prepare(sql);
  };
  const ack = await t.say(1, 'Bo is evil');
  t.db.prepare = prepare;
  assert.ok(ack.ok);
  // It might have taken something back: seat 1's earlier words go as well.
  assert.deepEqual(
    held(t).map((o) => o.speaker),
    [seatId(2)],
  );
});
