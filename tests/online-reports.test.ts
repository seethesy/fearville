// Reports from an Online Play table: what counts as evidence of one house
// message, which Village Square message a seat may report, what a report
// keeps, how a repeat is answered, and what account deletion removes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  conductEvidence,
  fileOnlineReport,
  houseEvidence,
  recapSquareEvidence,
  REPORT_GONE,
  REPORT_OWN,
  REPORT_REFUSED,
  reportFields,
  squareEvidence,
} from '../lib/game/online/reports.ts';
import { newProofKey, proveDelivery } from '../lib/game/online/proof.ts';
import { keepSquareText } from '../lib/game/online/square-store.ts';
import { TEXT_LIMIT, type TextDelivery } from '../lib/game/online/text.ts';
import { houseChannel } from '../lib/game/online.ts';
import { deleteAccountData } from '../lib/accounts/deletion.ts';
import { execute } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import {
  newGame,
  newOnline,
  newPlayer,
  type Actor,
  type Game,
} from '../lib/game/types.ts';
import {
  CONDUCT_REPORT_NOTE,
  HOUSE_REPORT_WARNING,
  houseWords,
  reportableSeats,
} from '../components/online/status.ts';

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const host: Actor = { id: 'host', host: true };
const seat = (id: string): Actor => ({ id, host: false });
const CODE = 'RPT001';
const FIELDS = reportFields({ reason: 'harassment', note: ' a note ' });

/** An Online Play table in Discovery with five players. */
function table(): Game {
  const g = newGame(CODE, 'Storyteller');
  g.online = newOnline();
  g.gameStartedAt = 1;
  g.night = g.day = 1;
  g.players = ['ada', 'ben', 'cy', 'dee', 'eli'].map((id, i) => ({
    ...newPlayer(id[0].toUpperCase() + id.slice(1), i + 1),
    id,
    role: 'watchman',
    shown: 'watchman',
  }));
  g.phase = 'discovery';
  return g;
}

/** A house with Ada (its owner) and the given guests inside, each on a connection. */
function house(g: Game, guests: string[]) {
  const online = g.online!;
  online.houses.push({ id: 'h1', owner: 'ada', locked: true, created: 1 });
  for (const id of ['ada', ...guests])
    online.visits[id] = {
      id: `visit-${id}`,
      house: 'h1',
      session: `s-${id}`,
      since: 1,
    };
}

/** The copy of a house message the table delivers to one reader. */
async function copy(
  key: string,
  g: Game,
  reader: string,
  message: { id: string; from: string; text: string; at: number },
): Promise<TextDelivery> {
  const base = {
    transcript: g.online!.transcript,
    channel: houseChannel('h1'),
    seq: message.at,
    ...message,
    visit: `visit-${reader}`,
  };
  return {
    type: 'text',
    channel: base.channel,
    transcript: base.transcript,
    message: {
      id: message.id,
      seq: message.at,
      from: message.from,
      text: message.text,
      at: message.at,
      visit: base.visit,
      proof: await proveDelivery(key, base, reader),
    },
  };
}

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
  /** An open table, with seats linked to accounts. */
  const session = (g: Game, linked: Record<string, string> = {}) => {
    sqlite
      .prepare(
        'INSERT INTO sessions(code,state,version,created) VALUES (?,?,0,1)',
      )
      .run(g.code, JSON.stringify(g));
    for (const [player, id] of Object.entries(linked))
      sqlite
        .prepare(
          'INSERT INTO account_seats(id,account,code,player,host) VALUES (?,?,?,?,?)',
        )
        .run(
          `${g.code}:${player}`,
          id,
          g.code,
          player,
          Number(player === 'host'),
        );
  };
  type Row = Record<string, string | number | null>;
  const reports = () =>
    sqlite
      .prepare('SELECT * FROM player_reports ORDER BY created,id')
      .all() as Row[];
  let said = 0;
  const say = async (
    g: Game,
    from: string,
    text: string,
    options: { account?: string | null; transcript?: string } = {},
  ) =>
    (
      await keepSquareText(db, {
        transcript: options.transcript ?? g.online!.transcript,
        id: ID(++said),
        code: g.code,
        seat: from,
        account: options.account ?? null,
        text,
        at: 1000 + said,
      })
    ).message;
  return { sqlite, db, account, session, reports, say };
}

void test('a delivered house message is evidence for its reader alone, and only as it was delivered', async () => {
  const g = table();
  house(g, ['ben', 'cy']);
  const key = newProofKey();
  const said = { id: ID(1), from: 'ada', text: 'the middle one', at: 5000 };
  const bens = await copy(key, g, 'ben', said);
  const evidence = await houseEvidence(g, seat('ben'), bens, key);
  assert.deepEqual(evidence, {
    kind: 'house',
    code: CODE,
    transcript: g.online!.transcript,
    reporter: 'ben',
    target: 'ada',
    targetName: 'Ada',
    message: {
      id: ID(1),
      at: 5000,
      text: 'the middle one',
      visit: 'visit-ben',
    },
  });
  const refused = (actor: Actor, frame: unknown, with_ = key, game = g) =>
    assert.rejects(houseEvidence(game, actor, frame, with_), {
      message: REPORT_REFUSED,
    });
  // Another seat's copy: Cy was inside and got the same words, but this
  // copy was made for Ben.
  await refused(seat('cy'), bens);
  await refused(host, bens);
  // Every field the proof covers, changed one at a time.
  for (const change of [
    { text: 'the middle one!' },
    { text: 'The middle one' },
    { from: 'cy' },
    { id: ID(2) },
    { at: 5001 },
    { seq: 5001 },
    { visit: 'visit-cy' },
    { proof: 'ab'.repeat(32) },
    { proof: undefined },
  ])
    await refused(seat('ben'), {
      ...bens,
      message: { ...bens.message, ...change },
    });
  await refused(seat('ben'), { ...bens, channel: houseChannel('h2') });
  await refused(seat('ben'), { ...bens, transcript: ID(9) });
  // A forged sender: Cy's proof for Cy's copy, with Ben named as its author.
  const cys = await copy(key, g, 'cy', said);
  await refused(seat('cy'), {
    ...cys,
    message: { ...cys.message, from: 'ben' },
  });
  // The sender's own answer carries no proof, and nobody reports themselves:
  // not even with a copy that names them as its reader.
  const { visit: _visit, proof: _proof, ...answer } = bens.message;
  await refused(seat('ada'), { ...bens, message: answer });
  await refused(seat('ada'), await copy(key, g, 'ada', said));
  // Made up, empty, or signed by another table.
  await refused(seat('ben'), undefined);
  await refused(seat('ben'), { type: 'text', message: {} });
  await refused(seat('ben'), bens, newProofKey());
  await refused(seat('ben'), bens, null as unknown as string);
  // An outsider: an observer, a player who left, a table in person.
  await refused({ ...seat('ben'), observer: true }, bens);
  const left = structuredClone(g);
  left.players.find((p) => p.id === 'ben')!.departed = true;
  await refused(seat('ben'), bens, key, left);
  const inPerson = structuredClone(g);
  delete inPerson.online;
  await refused(seat('ben'), bens, key, inPerson);
  // A copy from an earlier game at the same table, whose key still signs.
  const next = structuredClone(g);
  next.online = newOnline();
  await refused(seat('ben'), bens, key, next);
});

void test('the proof names the visit, so a report chosen before leaving still counts after the visit, the house and Discovery are gone', async () => {
  const g = table();
  house(g, ['ben']);
  const key = newProofKey();
  const bens = await copy(key, g, 'ben', {
    id: ID(1),
    from: 'ada',
    text: 'said before Ben left',
    at: 5000,
  });
  // Ben leaves the house.
  delete g.online!.visits.ben;
  assert.equal(
    (await houseEvidence(g, seat('ben'), bens, key)).message?.visit,
    'visit-ben',
  );
  // Ben enters again: another visit. The earlier copy is still his copy.
  g.online!.visits.ben = {
    id: 'visit-2',
    house: 'h1',
    session: 's2',
    since: 9,
  };
  assert.equal(
    (await houseEvidence(g, seat('ben'), bens, key)).message?.visit,
    'visit-ben',
  );
  // The house closes and Discovery ends; night falls.
  g.online!.houses = [];
  g.online!.visits = {};
  g.phase = 'night';
  assert.equal((await houseEvidence(g, seat('ben'), bens, key)).target, 'ada');
});

void test('a house message of exactly 1,000 characters is evidence; one character more never is', async () => {
  const g = table();
  house(g, ['ben']);
  const key = newProofKey();
  const longest = 'x'.repeat(TEXT_LIMIT);
  const full = await copy(key, g, 'ben', {
    id: ID(1),
    from: 'ada',
    text: longest,
    at: 5000,
  });
  assert.equal(
    (await houseEvidence(g, seat('ben'), full, key)).message?.text,
    longest,
  );
  // Even with a proof the table's own key made, a longer text is refused.
  const over = await copy(key, g, 'ben', {
    id: ID(2),
    from: 'ada',
    text: longest + 'x',
    at: 5001,
  });
  await assert.rejects(houseEvidence(g, seat('ben'), over, key), {
    message: REPORT_REFUSED,
  });
});

void test('a seat reports one Village Square message it can read: not its own, not a blocked author’s, not from a house, not another game’s', async () => {
  const { db, session, say } = fixture();
  const g = table();
  session(g);
  const T = g.online!.transcript;
  const first = await say(g, 'ada', 'before');
  const middle = await say(g, 'ada', 'the reported one');
  const last = await say(g, 'ada', 'after');
  const bens = await say(g, 'ben', 'Ben’s own');
  const request = (id: string) => ({ transcript: T, messageId: id });
  const evidence = await squareEvidence(db, g, seat('ben'), request(middle.id));
  assert.deepEqual(evidence, {
    kind: 'square',
    code: CODE,
    transcript: T,
    reporter: 'ben',
    target: 'ada',
    targetName: 'Ada',
    targetAccount: null,
    message: { id: middle.id, at: middle.at, text: 'the reported one' },
  });
  // Only that row: nothing of the messages around it is in the evidence.
  const kept = JSON.stringify(evidence);
  for (const other of [first, last])
    assert.equal(kept.includes(other.text), false);
  // The Storyteller reports too, and is named as the Storyteller when reported.
  assert.equal(
    (await squareEvidence(db, g, host, request(middle.id))).reporter,
    'host',
  );
  const hosts = await say(g, 'host', 'from the Storyteller');
  assert.equal(
    (await squareEvidence(db, g, seat('ben'), request(hosts.id))).targetName,
    'Storyteller (Storyteller)',
  );
  await assert.rejects(squareEvidence(db, g, seat('ben'), request(bens.id)), {
    message: REPORT_OWN,
  });
  // A message this reader never got answers like one that does not exist.
  const blocks = [{ viewer: 'ben', player: 'ada' }];
  await assert.rejects(
    squareEvidence(db, g, seat('ben'), request(middle.id), { blocks }),
    { message: REPORT_GONE },
  );
  // The block is one way: Ada still reports Ben.
  assert.equal(
    (await squareEvidence(db, g, seat('ada'), request(bens.id), { blocks }))
      .target,
    'ben',
  );
  for (const id of [ID(999), 'not an id', undefined, 7])
    await assert.rejects(
      squareEvidence(db, g, seat('ben'), {
        transcript: T,
        messageId: id,
      }),
      { message: REPORT_GONE },
    );
  // Another game's transcript, by its own id, even though the row exists.
  const other = await say(g, 'ada', 'another game', { transcript: ID(77) });
  await assert.rejects(squareEvidence(db, g, seat('ben'), request(other.id)), {
    message: REPORT_GONE,
  });
  await assert.rejects(
    squareEvidence(db, g, seat('ben'), {
      transcript: ID(77),
      messageId: other.id,
    }),
    /earlier game/,
  );
  // Inside a house the Square is shut, so nothing there can be reported;
  // at night the day's text is readable and reportable.
  house(g, ['ben']);
  await assert.rejects(
    squareEvidence(db, g, seat('ben'), request(middle.id)),
    /nothing to read/,
  );
  g.online!.houses = [];
  g.online!.visits = {};
  g.phase = 'night';
  assert.equal(
    (await squareEvidence(db, g, seat('ben'), request(middle.id))).target,
    'ada',
  );
  // An observer and a player who left read nothing and report nothing.
  await assert.rejects(
    squareEvidence(
      db,
      g,
      { ...seat('ben'), observer: true },
      request(middle.id),
    ),
    /nothing to read/,
  );
});

void test('a report keeps the one message, both seats, the time, the table and game, the reason and the note, and a repeat keeps nothing new', async () => {
  const { db, account, session, reports } = fixture();
  const g = table();
  for (const id of ['acc-ada', 'acc-ben']) account(id);
  session(g, { ada: 'acc-ada', ben: 'acc-ben' });
  house(g, ['ben', 'cy']);
  const key = newProofKey();
  const texts = ['first in the house', 'the middle one', 'last in the house'];
  const copies = await Promise.all(
    texts.map((text, i) =>
      copy(key, g, 'ben', { id: ID(i + 1), from: 'ada', text, at: 5000 + i }),
    ),
  );
  const evidence = await houseEvidence(g, seat('ben'), copies[1], key);
  assert.deepEqual(await fileOnlineReport(db, evidence, FIELDS, 9000), {
    already: false,
  });
  const [row] = reports();
  const { id: _id, ...kept } = row;
  assert.deepEqual(kept, {
    kind: 'house',
    reason: 'harassment',
    note: 'a note',
    reporter_account: 'acc-ben',
    reporter_seat: `${CODE}:ben`,
    target_account: 'acc-ada',
    target_seat: `${CODE}:ada`,
    target_name: 'Ada',
    code: CODE,
    game: null,
    transcript: g.online!.transcript,
    message_id: ID(2),
    message_at: 5001,
    visit: 'visit-ben',
    content: 'the middle one',
    status: 'open',
    created: 9000,
    resolved_by: null,
    resolved_at: null,
    resolution: null,
  });
  // The messages before and after it are in no row.
  const all = JSON.stringify(reports());
  assert.equal(all.includes(texts[0]), false);
  assert.equal(all.includes(texts[2]), false);
  // The same reporter and message again, also with another reason and note.
  assert.deepEqual(
    await fileOnlineReport(
      db,
      evidence,
      reportFields({ reason: 'spam', note: 'again' }),
      9500,
    ),
    { already: true },
  );
  assert.equal(reports().length, 1);
  assert.equal(reports()[0].reason, 'harassment');
  // Another reader's report of the same message is its own report.
  const cys = await copy(key, g, 'cy', {
    id: ID(2),
    from: 'ada',
    text: texts[1],
    at: 5001,
  });
  assert.deepEqual(
    await fileOnlineReport(
      db,
      await houseEvidence(g, seat('cy'), cys, key),
      FIELDS,
      9600,
    ),
    { already: false },
  );
  assert.equal(reports().length, 2);
  // A guest reporter and a guest author: seats, and no account.
  const guest = reports()[1];
  assert.equal(guest.reporter_account, null);
  assert.equal(guest.reporter_seat, `${CODE}:cy`);
  // A message that reuses an id is another message: it was said at another time.
  const reused = await copy(key, g, 'ben', {
    id: ID(2),
    from: 'ada',
    text: 'other words under the same id',
    at: 7000,
  });
  assert.deepEqual(
    await fileOnlineReport(
      db,
      await houseEvidence(g, seat('ben'), reused, key),
      FIELDS,
      9700,
    ),
    { already: false },
  );
  assert.equal(reports().length, 3);
  // A reason is required, and a note has its limit; nothing is kept.
  assert.throws(() => reportFields({ reason: 'because' }), /Choose a reason/);
  assert.throws(
    () => reportFields({ reason: 'spam', note: 'n'.repeat(501) }),
    /under 500/,
  );
  assert.equal(reportFields({ reason: 'spam' }).note, '');
});

void test('a conduct report names a seat and keeps no words, message or recording', async () => {
  const { db, session, reports } = fixture();
  const g = table();
  session(g);
  const evidence = conductEvidence(g, seat('ben'), 'ada');
  assert.deepEqual(evidence, {
    kind: 'conduct',
    code: CODE,
    transcript: g.online!.transcript,
    reporter: 'ben',
    target: 'ada',
    targetName: 'Ada',
  });
  await fileOnlineReport(
    db,
    evidence,
    reportFields({ reason: 'harassment', note: 'Shouting over everyone.' }),
    9000,
  );
  const [row] = reports();
  assert.equal(row.kind, 'conduct');
  assert.equal(row.content, '');
  assert.equal(row.message_id, null);
  assert.equal(row.message_at, null);
  assert.equal(row.visit, null);
  assert.equal(row.note, 'Shouting over everyone.');
  // Conduct has no message to tell two reports apart: each one is kept.
  await fileOnlineReport(db, evidence, FIELDS, 9100);
  assert.equal(reports().length, 2);
  // The Storyteller can be reported, and can report; a player who left can
  // still be named.
  assert.equal(
    conductEvidence(g, seat('ben'), 'host').targetName,
    'Storyteller (Storyteller)',
  );
  assert.equal(conductEvidence(g, host, 'ben').reporter, 'host');
  g.players.find((p) => p.id === 'eli')!.departed = true;
  assert.equal(conductEvidence(g, seat('ben'), 'eli').target, 'eli');
  assert.throws(() => conductEvidence(g, seat('ben'), 'ben'), /yourself/);
  assert.throws(() => conductEvidence(g, seat('ben'), 'nobody'), /Choose who/);
  assert.throws(() => conductEvidence(g, seat('ben'), undefined), /Choose who/);
  assert.throws(() => conductEvidence(g, seat('eli'), 'ada'), /at this table/);
  assert.throws(
    () => conductEvidence(g, { ...seat('ben'), observer: true }, 'ada'),
    /at this table/,
  );
  const inPerson = structuredClone(g);
  delete inPerson.online;
  assert.throws(
    () => conductEvidence(inPerson, seat('ben'), 'ada'),
    /Online Play is off/,
  );
});

void test('after play, an account that took part reports one message of that game’s Square; nobody else does', async () => {
  const { sqlite, db, account, say, reports } = fixture();
  for (const id of ['acc-st', 'acc-ben', 'acc-cy', 'acc-out']) account(id);
  const g = table();
  const T = g.online!.transcript;
  sqlite
    .prepare(
      "INSERT INTO games(id,code,host_account,host_name,winner,reason,players,days,nights,started,ended,recap) VALUES ('G1',?,'acc-st','Storyteller','good','',5,1,1,1,2,?)",
    )
    .run(CODE, JSON.stringify({ id: 'G1', players: [], square: T }));
  for (const [player, linked] of [
    ['ada', null],
    ['ben', 'acc-ben'],
    ['cy', 'acc-cy'],
  ] as const)
    sqlite
      .prepare(
        "INSERT INTO game_players(game,player,account,name,role,team,won,alive) VALUES ('G1',?,?,?,'Villager','good',1,1)",
      )
      .run(player, linked, player[0].toUpperCase() + player.slice(1));
  const adas = await say(g, 'ada', 'a guest said this');
  const cys = await say(g, 'cy', 'Cy said this', { account: 'acc-cy' });
  const hosts = await say(g, 'host', 'the Storyteller said this');
  const evidence = await recapSquareEvidence(db, 'acc-ben', 'G1', adas.id);
  assert.deepEqual(evidence, {
    kind: 'square',
    code: CODE,
    transcript: T,
    reporter: 'ben',
    reporterAccount: 'acc-ben',
    target: 'ada',
    targetName: 'Ada',
    targetAccount: null,
    message: { id: adas.id, at: adas.at, text: 'a guest said this' },
  });
  await fileOnlineReport(db, evidence, FIELDS, 9000);
  assert.equal(reports()[0].reporter_account, 'acc-ben');
  assert.equal(reports()[0].reporter_seat, `${CODE}:ben`);
  // The same seat reporting it again, now from the recap, is a repeat.
  assert.deepEqual(await fileOnlineReport(db, evidence, FIELDS, 9100), {
    already: true,
  });
  // The Storyteller's account reports as the Storyteller's seat, and the
  // author's account is the one the message or the game's seat names.
  const byHost = await recapSquareEvidence(db, 'acc-st', 'G1', cys.id);
  assert.equal(byHost.reporter, 'host');
  assert.equal(byHost.targetAccount, 'acc-cy');
  const ofHost = await recapSquareEvidence(db, 'acc-ben', 'G1', hosts.id);
  assert.equal(ofHost.targetAccount, 'acc-st');
  assert.equal(ofHost.targetName, 'Storyteller (Storyteller)');
  const gone = { message: REPORT_GONE };
  // An account that did not take part, an unknown game, an unknown message.
  await assert.rejects(recapSquareEvidence(db, 'acc-out', 'G1', adas.id), gone);
  await assert.rejects(recapSquareEvidence(db, 'acc-ben', 'G0', adas.id), gone);
  await assert.rejects(recapSquareEvidence(db, 'acc-ben', 'G1', ID(999)), gone);
  await assert.rejects(recapSquareEvidence(db, 'acc-ben', 7, adas.id), gone);
  await assert.rejects(recapSquareEvidence(db, 'acc-cy', 'G1', cys.id), {
    message: REPORT_OWN,
  });
  // A blocked author's message is not in the reader's transcript.
  sqlite
    .prepare(
      "INSERT INTO friendships(requester,addressee,status,created,updated) VALUES ('acc-ben','acc-cy','blocked',0,0)",
    )
    .run();
  await assert.rejects(recapSquareEvidence(db, 'acc-ben', 'G1', cys.id), gone);
});

void test('deleting the author’s account empties the reported words; deleting the reporter’s removes who reported and leaves the evidence', async () => {
  const { sqlite, db, account, session, reports } = fixture();
  for (const id of ['acc-ada', 'acc-ben', 'acc-dee']) account(id);
  const g = table();
  // Dee's seat is linked to an account only after she was reported.
  session(g, { ada: 'acc-ada', ben: 'acc-ben' });
  house(g, ['ben', 'cy', 'dee']);
  const key = newProofKey();
  const file = async (
    reporter: string,
    said: { id: string; from: string; text: string; at: number },
    now: number,
  ) =>
    fileOnlineReport(
      db,
      await houseEvidence(
        g,
        seat(reporter),
        await copy(key, g, reporter, said),
        key,
      ),
      FIELDS,
      now,
    );
  const adas = { id: ID(1), from: 'ada', text: 'Ada’s words', at: 5000 };
  const dees = { id: ID(2), from: 'dee', text: 'Dee’s words', at: 5001 };
  const cys = { id: ID(3), from: 'cy', text: 'Cy’s words', at: 5002 };
  await file('ben', adas, 9000); // signed-in reporter, signed-in author
  await file('cy', adas, 9001); // guest reporter
  await file('ben', dees, 9002); // author linked later
  await file('ben', cys, 9003); // guest author
  await fileOnlineReport(
    db,
    conductEvidence(g, seat('ben'), 'ada'),
    FIELDS,
    9004,
  );
  // An earlier table used the same code: its report about that table's
  // seat with Dee's id is not hers.
  sqlite
    .prepare(
      "INSERT INTO player_reports(id,kind,reason,target_seat,target_name,code,transcript,message_id,message_at,content,created) VALUES ('old','house','spam',?,'Someone',?,'old-game','m',1,'an earlier table',0)",
    )
    .run(`${CODE}:dee`, CODE);
  sqlite
    .prepare(
      "INSERT INTO account_seats(id,account,code,player,host) VALUES (?,'acc-dee',?,'dee',0)",
    )
    .run(`${CODE}:dee`, CODE);
  // And a report that table's seat with Ben's id made is not Ben's.
  sqlite
    .prepare(
      "INSERT INTO player_reports(id,kind,reason,note,reporter_seat,target_name,code,content,created) VALUES ('old-by','chat','spam','their note',?,'Someone',?,'x',-1)",
    )
    .run(`${CODE}:ben`, CODE);
  const by = (created: number) => reports().find((r) => r.created === created)!;

  // The author of a reported message deletes their account.
  await deleteAccountData(db, 'acc-ada');
  for (const created of [9000, 9001, 9004]) {
    const row = by(created);
    assert.equal(row.content, '');
    assert.equal(row.note, '');
    assert.equal(row.target_account, null);
    assert.equal(row.target_seat, null);
    assert.equal(row.target_name, 'Former player');
    assert.equal(row.status, 'open');
  }
  assert.equal(JSON.stringify(reports()).includes('Ada’s words'), false);
  // The reporters are untouched, and so is every other report.
  assert.equal(by(9000).reporter_account, 'acc-ben');
  assert.equal(by(9001).reporter_seat, `${CODE}:cy`);
  assert.equal(by(9002).content, 'Dee’s words');
  assert.equal(by(9003).content, 'Cy’s words');

  // An author whose seat was linked to an account after the report.
  await deleteAccountData(db, 'acc-dee');
  assert.equal(by(9002).content, '');
  assert.equal(by(9002).target_seat, null);
  assert.equal(by(9002).target_name, 'Former player');
  assert.equal(by(0).content, 'an earlier table');
  assert.equal(by(0).target_seat, `${CODE}:dee`);

  // The reporter deletes their account: who reported and the note go; the
  // one reported message stays for moderators.
  await deleteAccountData(db, 'acc-ben');
  const guestAuthor = by(9003);
  assert.equal(guestAuthor.reporter_account, null);
  assert.equal(guestAuthor.reporter_seat, null);
  assert.equal(guestAuthor.note, '');
  assert.equal(guestAuthor.content, 'Cy’s words');
  assert.equal(guestAuthor.target_seat, `${CODE}:cy`);
  assert.equal(guestAuthor.target_name, 'Cy');
  assert.equal(guestAuthor.message_at, 5002);
  assert.equal(by(-1).reporter_seat, `${CODE}:ben`);
  assert.equal(by(-1).note, 'their note');
  assert.equal(reports().length, 7);
});

void test('a report is not game state: no view, recap, log or later command carries it', async () => {
  const { db, session, reports } = fixture();
  const g = table();
  session(g);
  house(g, ['ben', 'cy']);
  const key = newProofKey();
  const SECRET = 'rq5Wzt';
  const bens = await copy(key, g, 'ben', {
    id: ID(1),
    from: 'ada',
    text: `${SECRET} reported`,
    at: 5000,
  });
  const before = JSON.stringify(g);
  await fileOnlineReport(
    db,
    await houseEvidence(g, seat('ben'), bens, key),
    FIELDS,
    9000,
  );
  await fileOnlineReport(
    db,
    conductEvidence(g, seat('ben'), 'cy'),
    FIELDS,
    9001,
  );
  // Reporting changed nothing in the game.
  assert.equal(JSON.stringify(g), before);
  assert.equal(reports().length, 2);
  // The next membership change and the end of Discovery leave the report,
  // and no seat's view ever holds its words or says that one exists.
  execute(
    g,
    seat('cy'),
    { action: 'leaveHouse', comms: { session: 's-cy' } },
    6000,
  );
  execute(g, host, { action: 'advance' }, 7000);
  assert.notEqual(g.phase, 'discovery');
  assert.deepEqual(g.online!.houses, []);
  for (const actor of [host, seat('ada'), seat('ben'), seat('cy')]) {
    const seen = JSON.stringify(view(g, actor, 0, 8000));
    assert.equal(seen.includes(SECRET), false);
    assert.equal(
      /report/i.test(JSON.stringify(view(g, actor, 0, 8000).online)),
      false,
    );
  }
  assert.equal(JSON.stringify(g).includes(SECRET), false);
  assert.equal(reports()[0].content, `${SECRET} reported`);
  assert.equal(reports()[0].status, 'open');
});

void test('the screen says before sending what a report keeps, and a house says so where its messages are written', () => {
  assert.match(
    houseWords('your house').audience,
    /Nothing is kept once you leave, unless someone reports a message: that one message is kept for moderators\./,
  );
  assert.match(HOUSE_REPORT_WARNING, /this one message/);
  assert.match(HOUSE_REPORT_WARNING, /nothing else said in the house is kept/);
  assert.match(CONDUCT_REPORT_NOTE, /Nothing is recorded/);
  // Whom a conduct report can be about: everyone else still at the table.
  const players = [
    { id: 'ada', name: 'Ada' },
    { id: 'ben', name: 'Ben' },
    { id: 'cy', name: 'Cy', departed: true },
  ];
  assert.deepEqual(
    reportableSeats({ me: 'ada', host: false, hostName: 'Sam', players }),
    [
      { value: 'host', label: 'Sam (Storyteller)' },
      { value: 'ben', label: 'Ben' },
    ],
  );
  assert.deepEqual(
    reportableSeats({ me: 'host', host: true, hostName: 'Sam', players }),
    [
      { value: 'ada', label: 'Ada' },
      { value: 'ben', label: 'Ben' },
    ],
  );
});
