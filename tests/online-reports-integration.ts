// Reports at an Online Play table against a local Worker, over real table
// sockets and the report route: one house message out of three kept for
// moderators and nothing beside it; forged, tampered, replayed and
// borrowed copies; a report racing an exit; the Village Square with blocks
// and guests; conduct reports without content; who reads the queue; and
// what account deletion and a moderator's removal take away. Every D1
// table, view, frame, table storage file and log line is searched.
import test from 'node:test';
import { steps } from './cases.ts';
import type { Frame, Json } from './api.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { startOnlineWorker, type Client } from './online-harness.ts';
import type { Row } from './local-d1.ts';
import { discoveryGame, objectsHold, tableTools } from './online-table.ts';

// Every house message of this suite carries this word; every Village Square
// message carries the other. Nothing else does, so a search finds a copy.
const SECRET = 'rp4Hxz';
const PUBLIC = 'sq2Rnv';
const house = (text: string) => `${SECRET} ${text}`;
const square = (text: string) => `${PUBLIC} ${text}`;
const MODERATOR = 'moderator@example.invalid';
const REFUSED = 'That message cannot be reported.';
const GONE = 'That message is no longer available.';

const storage = fs.mkdtempSync(path.join(os.tmpdir(), 'online-reports-'));
let logs = '';
const t = await startOnlineWorker('online-reports-test', {
  durableObjectsPersist: storage,
  bindings: { ADMIN_EMAIL_ALLOWLIST: MODERATOR },
  handleRuntimeStdio(stdout, stderr) {
    stdout.on('data', (chunk) => (logs += chunk));
    stderr.on('data', (chunk) => (logs += chunk));
  },
});
const x = tableTools(t);

/** A report as a seat (`token`) or an account (`account`). */
type Who = { token?: string; account?: string };
const report = (who: Who, body: Record<string, unknown>) =>
  t.call('/api/reports', { ...who, body });
const rows = async (where = '1=1', ...values: unknown[]): Promise<Row[]> =>
  (
    await t.db
      .prepare(
        `SELECT * FROM player_reports WHERE ${where} ORDER BY created,id`,
      )
      .bind(...values)
      .all<Row>()
  ).results;
/** A report that must be kept. */
async function reported(who: Who, body: Record<string, unknown>) {
  const r = await report(who, { reason: 'harassment', ...body });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
}
/** An error body without its per-request `requestId`, which every error carries. */
function errorBody(data: Json) {
  const { requestId, ...rest } = data;
  assert.match(requestId, /^[0-9a-f-]{36}$/);
  return rest;
}
/** A house report that must fail the one way every such failure does. */
async function refused(token: string, frame: unknown, extra = {}) {
  const r = await report(
    { token },
    { kind: 'house', frame, reason: 'harassment', ...extra },
  );
  assert.equal(r.status, 400, JSON.stringify(r.data));
  assert.deepEqual(errorBody(r.data), { error: REFUSED });
}

void test('Reports from Online Play', async (context) => {
  const step = steps(context);
  try {
    // ---- The table ----------------------------------------------------------
    const game = discoveryGame('741001', 8);
    const T = game.online!.transcript;
    const tokens = await t.seed(game);
    const seats = ['host', ...game.players.map((p) => p.id)];
    const seat = (id: string) => `${game.code}:${id}`;
    // Player 1 (the author) and Player 2 (the reporter) are signed in, as is
    // the Storyteller; Player 5's account has blocked Player 1's. The others
    // are guests.
    const accounts = {
      p1: await x.link(game.code, 'p1'),
      p2: await x.link(game.code, 'p2'),
      p5: await x.link(game.code, 'p5'),
      host: await x.link(game.code, 'host', true),
    };
    await t.db
      .prepare(
        "INSERT INTO friendships(requester,addressee,status,created,updated) VALUES (?,?,'blocked',0,0)",
      )
      .bind(accounts.p5.id, accounts.p1.id)
      .run();
    // A moderator: the only kind of account that reads the queue.
    const moderator = {
      id: 'moderator',
      credential: randomUUID() + randomUUID(),
    };
    await t.db
      .prepare(
        "INSERT INTO accounts(id,name,email,handle,created,role,google_email) VALUES (?,?,?,?,0,'admin',?)",
      )
      .bind(moderator.id, 'Moderator', MODERATOR, 'moderator', MODERATOR)
      .run();
    await t.db
      .prepare(
        "INSERT INTO account_sessions(hash,account,expires,provider,verified_email,issued) VALUES (?,?,?,'google',?,?)",
      )
      .bind(
        createHash('sha256').update(moderator.credential).digest('hex'),
        moderator.id,
        Date.now() + 3_600_000,
        MODERATOR,
        Date.now(),
      )
      .run();
    const queue = async (status = 'all') => {
      const r = await t.call('/api/admin?view=reports&status=' + status, {
        account: moderator.credential,
      });
      assert.equal(r.status, 200, JSON.stringify(r.data));
      return r.data.reports;
    };
    /** A moderator's command, confirmed when it asks to be. */
    async function moderate(command: string) {
      const send = (confirmation?: string) =>
        t.call('/api/admin', {
          account: moderator.credential,
          body: { command, ...(confirmation ? { confirmation } : {}) },
        });
      let r = await send();
      if (r.status === 200 && r.data.confirmation)
        r = await send(r.data.confirmation);
      assert.equal(r.status, 200, JSON.stringify(r.data));
      return r.data;
    }

    const s: Record<string, Client> = {};
    for (const id of seats) s[id] = await x.connect(game.code, tokens[id]);
    /** Frames that are not answers to this suite's own pings. */
    const frameCount = () =>
      x.connections.map(
        (c) => c.frames.filter((f) => f.type !== 'pong').length,
      );
    /** Nothing of a house is anywhere a player or the server could read it. */
    async function nothingForPlayers(when: string) {
      for (const id of seats)
        assert.equal(
          JSON.stringify(await t.view(tokens[id])).includes(SECRET),
          false,
          when,
        );
      assert.equal(objectsHold(storage, SECRET), false, when);
      assert.equal(logs.includes(SECRET), false, when);
      // On every connection, house text only ever came as a `text` frame to
      // someone inside or as the sender's own answer.
      for (const client of x.connections)
        for (const frame of client.frames)
          if (frame.type !== 'text' && !(frame.type === 'textAck' && frame.ok))
            assert.equal(JSON.stringify(frame).includes(SECRET), false, when);
    }

    const { H1, visits, m2, copies, middle, outside } = await step(
      'players talk in a house and nothing is kept',
      async () => {
        // ---- Three messages in a house -------------------------------------------
        // Player 1 opens a house; Players 2, 3 and 5 walk in. Player 5 blocked
        // Player 1, so nothing Player 1 says reaches them.
        const H1 = await x.open(s.p1);
        const visits: Record<string, Awaited<ReturnType<typeof x.enter>>> = {};
        for (const id of ['p2', 'p3', 'p5'])
          visits[id] = await x.enter(s[id], H1);
        const m1 = await x.said(s.p1, house('first'));
        const m2 = await x.said(s.p1, house('middle'));
        const m3 = await x.said(s.p1, house('last'));
        const copies: Record<string, Frame[]> = {};
        for (const id of ['p2', 'p3'])
          copies[id] = await Promise.all(
            [m1, m2, m3].map((m) => x.hears(s[id], m.id)),
          );
        await x.settled(s.p5);
        for (const m of [m1, m2, m3])
          assert.equal(x.heard(s.p5, m.id).length, 0);
        const [, middle] = copies.p2;
        assert.equal(middle.message.text, house('middle'));
        assert.equal(middle.message.visit, visits.p2!.id);
        // The Village Square goes on beside it.
        const outside = await x.said(s.p4, square('during Discovery'), {
          channel: 'square',
        });

        // Nobody has reported anything: nothing is kept. A report that is
        // cancelled sends no request, so it leaves the same nothing.
        assert.deepEqual(await rows(), []);
        assert.deepEqual(await x.d1Holding(SECRET), []);
        // An ordinary exit keeps nothing either.
        await x.leave(s.p3);
        assert.deepEqual(await rows(), []);
        assert.deepEqual(await x.d1Holding(SECRET), []);
        return { H1, visits, m2, copies, middle, outside };
      },
    );

    await step('a conduct report holds no words', async () => {
      // ---- A conduct report: no words, no recording --------------------------
      // It needs nothing but a seat at the table: no message, no microphone.
      assert.deepEqual(
        await reported(
          { token: tokens.p3 },
          {
            kind: 'conduct',
            player: 'p1',
            note: 'Kept shouting over everyone.',
          },
        ),
        { already: false },
      );
      const [conduct] = await rows();
      assert.equal(conduct.kind, 'conduct');
      assert.equal(conduct.content, '');
      assert.equal(conduct.message_id, null);
      assert.equal(conduct.reporter_seat, seat('p3'));
      assert.equal(conduct.reporter_account, null);
      assert.equal(conduct.target_seat, seat('p1'));
      assert.equal(conduct.target_account, accounts.p1.id);
      assert.equal(conduct.transcript, T);
      assert.deepEqual(await x.d1Holding(SECRET), []);
      for (const [player, reason, pattern] of [
        ['p3', 'harassment', /yourself/],
        ['nobody', 'harassment', /Choose who/],
        [undefined, 'harassment', /Choose who/],
        ['p1', 'because', /reason/],
      ] as const) {
        const r = await report(
          { token: tokens.p3 },
          { kind: 'conduct', player, reason },
        );
        assert.equal(r.status, 400, JSON.stringify(r.data));
        assert.match(r.data.error, pattern);
      }
      // No seat, no report.
      assert.equal(
        (await report({}, { kind: 'conduct', player: 'p1', reason: 'spam' }))
          .status,
        401,
      );
      assert.equal(
        (
          await report(
            { account: accounts.p2.credential },
            { kind: 'conduct', player: 'p1', reason: 'spam' },
          )
        ).status,
        401,
      );
    });

    await step('a copy that proves nothing is refused', async () => {
      // ---- Copies that prove nothing ---------------------------------------------
      // A changed word, author, id, time, order, visit, proof, house or game.
      for (const change of [
        { text: house('middle!') },
        { from: 'p3' },
        { id: randomUUID() },
        { at: middle.message.at + 1 },
        { seq: middle.message.seq + 1 },
        { visit: visits.p3!.id },
        { proof: copies.p3[1].message.proof },
        { proof: 'ab'.repeat(32) },
        { proof: undefined },
      ])
        await refused(tokens.p2, {
          ...middle,
          message: { ...middle.message, ...change },
        });
      await refused(tokens.p2, { ...middle, channel: 'house:' + randomUUID() });
      await refused(tokens.p2, { ...middle, transcript: randomUUID() });
      // Another seat's copy, from someone who was inside (Player 3), someone
      // who was inside and got nothing (Player 5), someone who never was
      // (Player 4) and the Storyteller.
      for (const id of ['p3', 'p5', 'p4', 'host'])
        await refused(tokens[id], middle);
      // A forged sender: Player 3's own copy, naming Player 2 as the author.
      await refused(tokens.p3, {
        ...copies.p3[1],
        message: { ...copies.p3[1].message, from: 'p2' },
      });
      // The author's own answer has no proof, and no borrowed copy makes the
      // author a reader of their own message.
      await refused(tokens.p1, {
        type: 'text',
        channel: 'house:' + H1,
        transcript: T,
        message: m2,
      });
      await refused(tokens.p1, middle);
      // Made up from nothing, and no frame at all.
      await refused(tokens.p2, {
        type: 'text',
        channel: 'house:' + H1,
        transcript: T,
        message: {
          id: randomUUID(),
          seq: Date.now(),
          from: 'p1',
          text: house('never said'),
          at: Date.now(),
          visit: visits.p2!.id,
          proof: 'cd'.repeat(32),
        },
      });
      await refused(tokens.p2, undefined);
      await refused(tokens.p2, 'a frame');
      // The reporter is the seat the credential belongs to. A request cannot
      // name another: Player 4 naming Player 2 is still Player 4.
      await refused(tokens.p4, middle, {
        reporter: 'p2',
        seat: 'p2',
        reader: 'p2',
        reporterSeat: seat('p2'),
      });
      // A copy another table delivered, to a seat with the same id there.
      const elsewhere = discoveryGame('741002', 5);
      const other = await t.seed(elsewhere);
      const e: Record<string, Client> = {};
      for (const id of ['p1', 'p2'])
        e[id] = await x.connect(elsewhere.code, other[id]);
      const H9 = await x.open(e.p1);
      await x.enter(e.p2, H9);
      const there = await x.said(e.p1, house('at another table'));
      const theirs = await x.hears(e.p2, there.id);
      await refused(tokens.p2, theirs);
      await refused(tokens.p2, { ...theirs, transcript: T });
      await refused(other.p2, middle);
      // Nothing of any of it was kept, and no refusal was logged with words.
      assert.equal((await rows()).length, 1);
      assert.deepEqual(await x.d1Holding(SECRET), []);
      assert.equal(logs.includes(SECRET), false);
    });

    await step(
      'a seat inside a house reports nothing from the Village Square',
      async () => {
        // A seat inside a house reads no Village Square, so it reports nothing
        // from it.
        const shut = await report(
          { token: tokens.p2 },
          {
            kind: 'square',
            transcript: T,
            messageId: outside.id,
            reason: 'spam',
          },
        );
        assert.equal(shut.status, 400);
        assert.match(shut.data.error, /nothing to read/);
      },
    );

    const { evidence, evidenceID } = await step(
      'one reported message is kept with who said it and who read it',
      async () => {
        // ---- The middle message is reported ------------------------------------------
        const before = frameCount();
        assert.deepEqual(
          await reported(
            { token: tokens.p2 },
            { kind: 'house', frame: middle, note: 'This one.' },
          ),
          { already: false },
        );
        // A repeat, also with another reason and note, keeps nothing new.
        for (const again of [{}, { reason: 'spam', note: 'Again.' }])
          assert.deepEqual(
            await reported(
              { token: tokens.p2 },
              { kind: 'house', frame: middle, ...again },
            ),
            { already: true },
          );
        const [evidence, ...more] = await rows("kind='house'");
        assert.deepEqual(more, []);
        const { id: evidenceID, created, ...kept } = evidence;
        assert.ok(Math.abs(created - Date.now()) < 60_000);
        assert.deepEqual(kept, {
          kind: 'house',
          reason: 'harassment',
          note: 'This one.',
          reporter_account: accounts.p2.id,
          reporter_seat: seat('p2'),
          target_account: accounts.p1.id,
          target_seat: seat('p1'),
          target_name: 'Player 1',
          code: game.code,
          game: null,
          transcript: T,
          message_id: m2.id,
          message_at: m2.at,
          visit: visits.p2!.id,
          content: house('middle'),
          status: 'open',
          resolved_by: null,
          resolved_at: null,
          resolution: null,
        });
        // One table holds one house message, and it is that one.
        assert.deepEqual(await x.d1Holding(SECRET), ['player_reports']);
        assert.deepEqual(await x.d1Holding(house('first')), []);
        assert.deepEqual(await x.d1Holding(house('last')), []);
        // Nobody at the table was told: no connection got a frame for any of it.
        await x.settled(...Object.values(s));
        assert.deepEqual(frameCount(), before);
        await nothingForPlayers('after the report');
        return { evidence, evidenceID };
      },
    );

    await step(
      'the evidence outlives the house and reaches no player',
      async () => {
        // ---- The house closes --------------------------------------------------------
        // The next change of who is inside, then everyone leaves: the house is
        // gone, and the one reported message is all that is left of it.
        await x.enter(s.p6, H1);
        await x.leave(s.p6);
        for (const id of ['p2', 'p5', 'p1']) await x.leave(s[id]);
        await x.when(s.p4, (o) => o.directory!.houses.length === 0, 'no house');
        assert.deepEqual(await rows("kind='house'"), [evidence]);
        assert.deepEqual(await x.d1Holding(SECRET), ['player_reports']);
        assert.deepEqual(await x.d1Holding(house('first')), []);
        assert.deepEqual(await x.d1Holding(house('last')), []);
        await nothingForPlayers('after the house closed');
        // Those who were never inside never got a word of it.
        await x.settled(...Object.values(s));
        for (const id of ['p4', 'p5', 'p6', 'p7', 'p8', 'host'])
          assert.equal(
            JSON.stringify(s[id].frames).includes(SECRET),
            false,
            id,
          );
      },
    );

    await step('only a moderator reads the queue', async () => {
      // ---- Who reads the queue ---------------------------------------------------------
      // Not a player, not the reporter, not the author, not the Storyteller,
      // by seat or by account, and nobody without a credential.
      for (const who of [
        { token: tokens.p2 },
        { token: tokens.p1 },
        { token: tokens.host },
        { account: accounts.p2.credential },
        { account: accounts.host.credential },
        { token: tokens.host, account: accounts.host.credential },
        {},
      ]) {
        const r = await t.call('/api/admin?view=reports&status=all', who);
        assert.equal(r.status, 403, JSON.stringify(who));
        assert.equal(JSON.stringify(r.data).includes(SECRET), false);
      }
      // A moderator reads the one message with who said it and who reported it.
      const listed = await queue('open');
      assert.equal(listed.length, 2);
      const item = listed.find((r: Json) => r.id === evidenceID);
      assert.equal(item.content, house('middle'));
      assert.equal(item.target_name, 'Player 1');
      assert.equal(JSON.stringify(listed).includes(house('first')), false);
      assert.equal(JSON.stringify(listed).includes(house('last')), false);
    });

    const H2 = await step(
      'a report sent while leaving the house is kept',
      async () => {
        // ---- A report racing the exit -------------------------------------------------------
        // Player 2 chooses a message and leaves the house at the same moment, in
        // either order on the wire: the report is kept each time. The table
        // checks the copy it delivered, which names the visit, and does not ask
        // whether that visit is still open.
        const H2 = await x.open(s.p1);
        const raced = [];
        for (let round = 0; round < 6; round++) {
          const visit = await x.enter(s.p2, H2);
          const said = await x.said(s.p1, house(`racing ${round}`));
          const copy = await x.hears(s.p2, said.id);
          const reporting = () =>
            reported({ token: tokens.p2 }, { kind: 'house', frame: copy });
          const leaving = () => s.p2.act({ action: 'leaveHouse' });
          const [answer, left] =
            round % 2
              ? (await Promise.all([leaving(), reporting()])).reverse()
              : await Promise.all([reporting(), leaving()]);
          assert.equal(left.ok, true, left.error);
          assert.deepEqual(answer, { already: false });
          await x.when(s.p2, (o) => !o.visit, 'Player 2 is out');
          raced.push({ id: said.id, visit: visit!.id });
        }
        for (const { id, visit } of raced) {
          const [row] = await rows('message_id=?', id);
          assert.equal(row.visit, visit);
          assert.equal(row.reporter_seat, seat('p2'));
        }
        return H2;
      },
    );

    const old = await step(
      "a copy from an earlier visit is still its reader's",
      async () => {
        // A copy from a visit that has ended is still that reader's copy: Player
        // 2, inside again on another visit, reports what the earlier visit got,
        // and the report records the earlier visit.
        const earlier = await x.enter(s.p2, H2);
        const old = await x.said(s.p1, house('from the earlier visit'));
        const oldCopy = await x.hears(s.p2, old.id);
        await x.leave(s.p2);
        const later = await x.enter(s.p2, H2);
        assert.notEqual(later!.id, earlier!.id);
        assert.deepEqual(
          await reported(
            { token: tokens.p2 },
            { kind: 'house', frame: oldCopy },
          ),
          { already: false },
        );
        assert.equal(
          (await rows('message_id=?', old.id))[0].visit,
          earlier!.id,
        );
        // It cannot be passed off as a message of the visit that is open now.
        await refused(tokens.p2, {
          ...oldCopy,
          message: { ...oldCopy.message, visit: later!.id },
        });
        return old;
      },
    );

    const full = await step('the longest message is kept whole', async () => {
      // ---- The longest message ------------------------------------------------------------
      const longest = house('').padEnd(1000, 'm');
      assert.equal(longest.length, 1000);
      const full = await x.said(s.p1, longest);
      const fullCopy = await x.hears(s.p2, full.id);
      assert.deepEqual(
        await reported(
          { token: tokens.p2 },
          { kind: 'house', frame: fullCopy },
        ),
        { already: false },
      );
      assert.equal((await rows('message_id=?', full.id))[0].content, longest);
      // One character more is never said, so no copy of it exists to report.
      const over = await x.say(s.p1, longest + 'm');
      assert.equal(over.ok, false);
      await refused(tokens.p2, {
        ...fullCopy,
        message: { ...fullCopy.message, text: longest + 'm' },
      });
      return full;
    });

    await step(
      'reports made before Discovery ended stay, and later ones are accepted',
      async () => {
        // ---- Discovery ends --------------------------------------------------------------------
        const houseReports = await rows("kind='house'");
        assert.equal(houseReports.length, 9);
        await x.hostAct(tokens.host, { action: 'advance' });
        for (const id of seats)
          await x.when(
            s[id],
            (o, view) => view.phase === 'discussion' && o.place === 'square',
            `Discovery ended for ${id}`,
          );
        assert.deepEqual(await rows("kind='house'"), houseReports);
        assert.deepEqual(await x.d1Holding(SECRET), ['player_reports']);
        await nothingForPlayers('after Discovery ended');
        // A reader who chose a message before Discovery ended still reports it.
        assert.deepEqual(
          await reported(
            { token: tokens.p3 },
            {
              kind: 'house',
              frame: copies.p3[1],
              note: 'Player 3 read it too.',
            },
          ),
          { already: false },
        );
        assert.equal((await rows('message_id=?', m2.id)).length, 2);
      },
    );
    const squareReport = (who: Who, messageId: string, extra = {}) =>
      report(who, {
        kind: 'square',
        transcript: T,
        messageId,
        reason: 'hate',
        ...extra,
      });

    const { two, guests, hosts, publicRow } = await step(
      'a Village Square message is reported by its id',
      async () => {
        // ---- The Village Square ---------------------------------------------------------------
        const one = await x.said(s.p1, square('one'), { channel: 'square' });
        const two = await x.said(s.p1, square('two'), { channel: 'square' });
        const three = await x.said(s.p1, square('three'), {
          channel: 'square',
        });
        const guests = await x.said(s.p4, square('from a guest'), {
          channel: 'square',
        });
        const hosts = await x.said(s.host, square('from the Storyteller'), {
          channel: 'square',
        });
        const public1 = await squareReport({ token: tokens.p2 }, two.id);
        assert.deepEqual(public1.data, { already: false });
        assert.deepEqual(
          (await squareReport({ token: tokens.p2 }, two.id)).data,
          {
            already: true,
          },
        );
        const [publicRow] = await rows("kind='square'");
        assert.equal(publicRow.content, square('two'));
        assert.equal(publicRow.message_id, two.id);
        assert.equal(publicRow.message_at, two.at);
        assert.equal(publicRow.visit, null);
        assert.equal(publicRow.target_seat, seat('p1'));
        assert.equal(publicRow.target_account, accounts.p1.id);
        assert.equal(publicRow.reporter_seat, seat('p2'));
        // Nothing beside it: the messages before and after stay where they were.
        assert.deepEqual(await x.d1Holding(square('one')), ['square_messages']);
        assert.deepEqual(await x.d1Holding(square('three')), [
          'square_messages',
        ]);
        assert.ok(one.seq < two.seq && two.seq < three.seq);
        return { two, guests, hosts, publicRow };
      },
    );

    await step(
      'a message its reporter wrote or never got is refused',
      async () => {
        // Its author cannot report it.
        const own = await squareReport({ token: tokens.p1 }, two.id);
        assert.equal(own.status, 400);
        assert.match(own.data.error, /your own message/);
        // Player 5 blocked Player 1: their pages leave Player 1 out, and a
        // message they never got cannot be reported, like one that never was.
        const page = await t.call(`/api/table/square?transcript=${T}`, {
          token: tokens.p5,
        });
        assert.equal(page.status, 200, JSON.stringify(page.data));
        assert.deepEqual(
          page.data.items.map((m: Json) => m.from),
          ['p4', 'p4', 'host'],
        );
        for (const [who, id] of [
          [tokens.p5, two.id],
          [tokens.p2, randomUUID()],
          [tokens.p2, 'not an id'],
        ]) {
          const r = await squareReport({ token: who }, id);
          assert.equal(r.status, 400);
          assert.deepEqual(errorBody(r.data), { error: GONE });
        }
        // Another game's transcript.
        const stale = await squareReport({ token: tokens.p2 }, two.id, {
          transcript: randomUUID(),
        });
        assert.equal(stale.status, 400);
        assert.match(stale.data.error, /earlier game/);
      },
    );

    await step('guests and the Storyteller can be reported', async () => {
      // A guest reports; a guest and the Storyteller are reported.
      assert.deepEqual(
        (await squareReport({ token: tokens.p3 }, two.id, { reporter: 'p2' }))
          .data,
        { already: false },
      );
      const byGuest = (
        await rows("kind='square' AND reporter_seat=?", seat('p3'))
      )[0];
      assert.equal(byGuest.reporter_account, null);
      assert.deepEqual(
        (await squareReport({ token: tokens.p2 }, guests.id)).data,
        {
          already: false,
        },
      );
      const ofGuest = (await rows('message_id=?', guests.id))[0];
      assert.equal(ofGuest.target_account, null);
      assert.equal(ofGuest.target_seat, seat('p4'));
      assert.equal(ofGuest.target_name, 'Player 4');
      assert.deepEqual(
        (await squareReport({ token: tokens.p2 }, hosts.id)).data,
        {
          already: false,
        },
      );
      const ofHost = (await rows('message_id=?', hosts.id))[0];
      assert.equal(ofHost.target_seat, seat('host'));
      assert.equal(ofHost.target_account, accounts.host.id);
      assert.equal(ofHost.target_name, 'Storyteller (Storyteller)');
      // A guest who is reported for conduct: the seat and the name are kept.
      await reported({ token: tokens.p2 }, { kind: 'conduct', player: 'p4' });
      const guestConduct = (
        await rows("kind='conduct' AND target_seat=?", seat('p4'))
      )[0];
      assert.equal(guestConduct.target_account, null);
      assert.equal(guestConduct.target_name, 'Player 4');
      assert.equal(guestConduct.content, '');
    });

    const finished = await step(
      'a message of a finished game is reported from its recap',
      async () => {
        // ---- A finished game -----------------------------------------------------------------
        // An account that took part reports one message of that game's Village
        // Square from its recap; nobody else does.
        const played = {
          r1: await t.account('Reader'),
          r2: await t.account('Writer'),
          stranger: await t.account('Stranger'),
        };
        const DONE = randomUUID();
        await t.db
          .prepare(
            "INSERT INTO games(id,code,host_account,host_name,winner,reason,players,days,nights,started,ended,recap) VALUES ('DONE01:1','DONE01',NULL,'Storyteller','good','',5,1,1,1,2,?)",
          )
          .bind(JSON.stringify({ id: 'DONE01:1', players: [], square: DONE }))
          .run();
        for (const [player, account] of [
          ['r1', played.r1.id],
          ['r2', played.r2.id],
        ])
          await t.db
            .prepare(
              "INSERT INTO game_players(game,player,account,name,role,team,won,alive) VALUES ('DONE01:1',?,?,?,'Villager','good',1,1)",
            )
            .bind(player, account, player)
            .run();
        const finished = randomUUID();
        await t.db
          .prepare(
            "INSERT INTO square_messages(transcript,id,code,seat,account,text,at) VALUES (?,?,'DONE01','r2',?,?,5)",
          )
          .bind(DONE, finished, played.r2.id, square('in a finished game'))
          .run();
        const recapReport = (who: Who) =>
          report(who, {
            kind: 'square',
            game: 'DONE01:1',
            messageId: finished,
            reason: 'spam',
          });
        assert.deepEqual(
          (await recapReport({ account: played.r1.credential })).data,
          {
            already: false,
          },
        );
        assert.deepEqual(
          (await recapReport({ account: played.r1.credential })).data,
          {
            already: true,
          },
        );
        const recapRow = (await rows('message_id=?', finished))[0];
        assert.equal(recapRow.reporter_account, played.r1.id);
        assert.equal(recapRow.reporter_seat, 'DONE01:r1');
        assert.equal(recapRow.target_account, played.r2.id);
        assert.equal(recapRow.content, square('in a finished game'));
        const notMine = await recapReport({
          account: played.stranger.credential,
        });
        assert.equal(notMine.status, 400);
        assert.deepEqual(errorBody(notMine.data), { error: GONE });
        assert.match(
          (await recapReport({ account: played.r2.credential })).data.error,
          /your own message/,
        );
        assert.equal((await recapReport({})).status, 401);
        // A seat credential of another table is no permission for that game.
        assert.equal((await recapReport({ token: tokens.p2 })).status, 401);
        return finished;
      },
    );

    await step(
      'a report that cannot be saved is refused and logs no words',
      async () => {
        // ---- A failing write ----------------------------------------------------------------
        // The queue cannot take a report: the reporter is told to try again,
        // and the log names the fault without the words.
        await t.db
          .prepare('ALTER TABLE player_reports RENAME TO player_reports_away')
          .run();
        const failed = await report(
          { token: tokens.p3 },
          { kind: 'house', frame: copies.p3[0], reason: 'spam' },
        );
        assert.equal(failed.status, 503);
        assert.equal(JSON.stringify(failed.data).includes(SECRET), false);
        await t.db
          .prepare('ALTER TABLE player_reports_away RENAME TO player_reports')
          .run();
        const logged = Date.now() + 10_000;
        while (!logs.includes('database_error') && Date.now() < logged)
          await new Promise((resolve) => setTimeout(resolve, 20));
        assert.match(logs, /database_error/);
        assert.equal(logs.includes(SECRET), false);
        assert.equal(logs.includes(PUBLIC), false);
        assert.deepEqual(await x.d1Holding(house('first')), []);
      },
    );

    await step(
      'removing content empties the report and leaves no digest of a house message',
      async () => {
        // ---- A moderator removes content ------------------------------------------------------
        // Removing a reported Village Square message takes it out of the Square
        // and out of the report; the messages around it stay.
        await moderate(`report ${String(publicRow.id)} remove`);
        assert.equal((await rows('id=?', publicRow.id))[0].content, '');
        assert.equal((await rows('id=?', publicRow.id))[0].status, 'actioned');
        const after = await t.call(`/api/table/square?transcript=${T}`, {
          token: tokens.p2,
        });
        assert.deepEqual(
          after.data.items.map((m: Json) => m.text),
          [
            'during Discovery',
            'one',
            'three',
            'from a guest',
            'from the Storyteller',
          ].map(square),
        );
        // Removing a reported house message empties the report: no other copy
        // ever existed.
        await moderate(`report ${String(evidenceID)} remove`);
        assert.equal((await rows('id=?', evidenceID))[0].content, '');
        // The audit of that decision holds no digest of the house message; for
        // the Village Square message, which the Square itself kept, it holds one.
        const audited = async (report: string) =>
          (
            await t.db
              .prepare(
                "SELECT before_value FROM admin_audit WHERE result='success' AND before_value LIKE ?",
              )
              .bind(`%${String(report)}%`)
              .all<{ before_value: string }>()
          ).results.map((row) => JSON.parse(row.before_value));
        const houseAudit = await audited(evidenceID);
        assert.equal(houseAudit.length, 1);
        assert.equal(houseAudit[0].kind, 'house');
        assert.equal('contentDigest' in houseAudit[0], false);
        const squareAudit = await audited(publicRow.id);
        assert.equal(squareAudit.length, 1);
        assert.match(squareAudit[0].contentDigest, /^[a-f0-9]{64}$/);
        // Player 3's report of the same message is its own item and still open.
        const second = (await rows("message_id=? AND status='open'", m2.id))[0];
        assert.equal(second.content, house('middle'));
        assert.equal(second.reporter_seat, seat('p3'));
      },
    );

    await step(
      'deleting an account clears its name from the reports',
      async () => {
        // ---- Accounts are deleted --------------------------------------------------------------
        const deleteAccount = async (account: { credential: string }) => {
          const r = await t.call('/api/accounts', {
            account: account.credential,
            body: { action: 'delete', confirm: 'DELETE' },
          });
          assert.equal(r.status, 200, JSON.stringify(r.data));
        };
        // The reporter's account: who reported and their note go, the evidence
        // stays for the moderators.
        const mine = await rows('reporter_seat=?', seat('p2'));
        assert.ok(mine.length > 8);
        await deleteAccount(accounts.p2);
        assert.deepEqual(await rows('reporter_seat=?', seat('p2')), []);
        assert.deepEqual(await rows('reporter_account=?', accounts.p2.id), []);
        for (const was of mine) {
          const [now] = await rows('id=?', was.id);
          assert.equal(now.reporter_account, null);
          assert.equal(now.reporter_seat, null);
          assert.equal(now.note, '');
          assert.equal(now.content, was.content);
          assert.equal(now.target_seat, was.target_seat);
        }
        assert.equal(
          (await rows('message_id=?', full.id))[0].content.length,
          1000,
        );
        // The author's account: every report about them loses the words, the
        // seat and the name. No table holds a word from that house any more.
        await deleteAccount(accounts.p1);
        const about = await rows(
          'message_id IN (?,?,?)',
          m2.id,
          old.id,
          full.id,
        );
        assert.equal(about.length, 4);
        for (const row of about) {
          assert.equal(row.content, '');
          assert.equal(row.note, '');
          assert.equal(row.target_account, null);
          assert.equal(row.target_seat, null);
          assert.equal(row.target_name, 'Former player');
        }
        assert.deepEqual(await x.d1Holding(SECRET), []);
        assert.deepEqual(await x.d1Holding(square('one')), []);
        // Reports about other seats are untouched.
        assert.equal(
          (await rows('message_id=?', guests.id))[0].content,
          square('from a guest'),
        );
        assert.equal(
          (await rows('message_id=?', finished))[0].content,
          square('in a finished game'),
        );
        assert.equal(logs.includes(SECRET), false);
        assert.equal(objectsHold(storage, SECRET), false);
      },
    );
  } finally {
    await t.stop();
    fs.rmSync(storage, { recursive: true, force: true });
  }
});
