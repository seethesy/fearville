// Private text inside Discovery houses against a local Worker, over real
// table sockets: what each reader holds through entries, exits, a new owner
// and a lost connection; late packets, blocks, mutes, forged requests,
// stale retries, another tab, an undo and the end of Discovery; two houses
// talking at once; the proof on every delivered copy; and that no view,
// frame, D1 row, table storage file, recap or log line holds a word of it.
import test from 'node:test';
import { steps } from './cases.ts';
import type { ActionAnswer, Command, Frame, Json } from './api.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { newGame, newOnline, newPlayer } from '../lib/game/types.ts';
import {
  hearsText,
  mergeText,
  type TextDelivery,
} from '../lib/game/online/text.ts';
import { housePane } from '../components/online/status.ts';
import type { Saying } from './online-table.ts';
import {
  startOnlineWorker,
  type Client,
  type OnlineView,
} from './online-harness.ts';

// Every house message of this suite carries this word; every Village Square
// message carries the other. Nothing else does, so a search finds a leak.
const SECRET = 'hx7Qzv';
const PUBLIC = 'sq9Kpw';
const byName = (a: string, b: string) => String(a).localeCompare(String(b));

// The table objects keep their storage in files, to be searched, and what
// the Worker logs is collected.
const storage = fs.mkdtempSync(path.join(os.tmpdir(), 'house-text-'));
let logs = '';
const t = await startOnlineWorker('house-text-test', {
  durableObjectsPersist: storage,
  handleRuntimeStdio(stdout, stderr) {
    stdout.on('data', (chunk) => (logs += chunk));
    stderr.on('data', (chunk) => (logs += chunk));
  },
});

/** A connection, and what it said. */
type Talker = Client & {
  said: (Required<Omit<Saying, 'id' | 'visit'>> & {
    visit?: string;
    message: Frame['message'];
  })[];
};
/** Every connection the suite opened, for the checks over all of them. */
const connections: Talker[] = [];
async function connect(code: string, token: string) {
  const client = (await t.connect(code, token)) as Talker;
  assert.equal(client.status, 101, JSON.stringify(client.data));
  // What this connection said and was answered, as its screen holds it.
  client.said = [];
  connections.push(client);
  return client;
}
/** Wait until the newest view a connection holds satisfies `predicate`. */
async function when(
  client: Talker,
  predicate: (
    online: OnlineView['online'],
    view: OnlineView,
  ) => boolean | undefined,
  what: string,
) {
  const deadline = Date.now() + 30_000;
  for (;;) {
    const view = client.latest();
    if (view && predicate(view.online, view)) return view;
    if (Date.now() > deadline) throw Error(`No view arrived where ${what}.`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
/** An action that must succeed. */
async function ok(client: Talker, command: Command) {
  const ack = await client.act(command);
  assert.equal(ack.ok, true, `${command.action}: ${ack.error}`);
  return ack;
}
/** The connection is inside a house, on a visit of its own. */
const inside = (client: Talker, house?: string) =>
  when(
    client,
    (o) =>
      o?.visit?.session === client.session &&
      (!house || o.visit.house === house),
    'the connection is inside',
  );
async function enter(client: Talker, house: string) {
  await ok(client, { action: 'enterHouse', house });
  return (await inside(client, house)).online.visit;
}
async function leave(client: Talker) {
  await ok(client, { action: 'leaveHouse' });
  await when(client, (o) => !o.visit && !o.reservation, 'back in the Square');
}
/**
 * A round trip on a connection. Whatever the table sent it before this
 * call has arrived when it resolves, so "nothing arrived" can be asserted.
 */
async function settled(...clients: Talker[]) {
  await Promise.all(
    clients.map(async (client) => {
      const id = randomUUID();
      client.socket.send(JSON.stringify({ type: 'ping', id }));
      await client.next((f) => f.type === 'pong' && f.id === id, 'pong');
    }),
  );
}
/**
 * Say something on a connection: in the house its view shows, on the visit
 * its view shows, unless `options` say otherwise. Resolves with the answer.
 */
async function say(
  client: Talker,
  text: string,
  options: Saying & { extra?: object } = {},
) {
  const online = client.latest().online;
  const visit = 'visit' in options ? options.visit : online.visit?.id;
  const channel = options.channel ?? 'house:' + (online.visit?.house ?? 'none');
  const transcript = options.transcript ?? online.transcript;
  const id = options.id ?? randomUUID();
  // A retry repeats an id: only an answer that arrives after this send counts.
  const from = client.frames.length;
  client.socket.send(
    JSON.stringify({
      type: 'text',
      id,
      channel,
      transcript,
      text,
      ...(visit ? { visit } : {}),
      ...options.extra,
    }),
  );
  const ack = await client.next(
    (f, i) => i >= from && f.type === 'textAck' && f.id === id,
    'text answer',
  );
  if (ack.ok)
    client.said.push({ channel, transcript, visit, message: ack.message });
  return ack;
}
const house = (text: string) => `${SECRET} ${text}`;
/** A send that must be refused, for a reason like `pattern`. */
async function unsaid(
  client: Talker,
  text: string,
  options: Saying,
  pattern: RegExp,
) {
  const ack = await say(client, house(text), options);
  assert.equal(ack.ok, false, `"${text}" was accepted`);
  assert.match(ack.error, pattern);
  // A refusal never repeats the words.
  assert.equal(JSON.stringify(ack).includes(SECRET), false);
  return ack;
}
/** The copies of one message a connection got. */
const heard = (client: Talker, id: string) =>
  client.frames.filter((f) => f.type === 'text' && f.message.id === id);
/** Wait until a connection gets a copy of a message. */
const hears = (client: Talker, id: string) =>
  client.next((f) => f.type === 'text' && f.message.id === id, 'delivery');
/**
 * What a connection's screen shows of its house, by the screen's own rules:
 * null when it shows no house conversation, else the words held under the
 * key of the visit it has open, in order.
 */
function reads(client: Talker) {
  const view = client.latest();
  const pane =
    view.online && housePane(view.online, view.me, client.session, false);
  if (!pane) return null;
  const open = {
    channel: 'house:' + pane.house,
    transcript: view.online.transcript,
    visit: pane.visit,
  };
  const held = mergeText(
    client.frames
      .filter((f) => f.type === 'text' && hearsText(f as TextDelivery, open))
      .map((f) => f.message),
    client.said
      .filter(
        (s) =>
          s.channel === open.channel &&
          s.transcript === open.transcript &&
          s.visit === open.visit,
      )
      .map((s) => s.message),
  );
  return held.map((m) => m.text.replace(SECRET + ' ', ''));
}
/** The tables of D1 that hold a word, by name. */
async function d1Holding(word: string) {
  const tables = (
    await t.db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
      )
      .all<{ name: string }>()
  ).results;
  const found: string[] = [];
  for (const { name } of tables) {
    const rows = (await t.db.prepare(`SELECT * FROM "${String(name)}"`).all())
      .results;
    if (JSON.stringify(rows).includes(word)) found.push(name);
  }
  return found.sort(byName);
}
/** Whether any table object's storage file holds a word. */
function objectsHold(word: string) {
  return fs
    .readdirSync(storage, { recursive: true, encoding: 'utf8' })
    .map((file) => path.join(storage, file))
    .filter((file) => fs.statSync(file).isFile())
    .some((file) => fs.readFileSync(file).includes(word));
}

void test('Text in houses', async (context) => {
  const step = steps(context);
  try {
    // ---- The table --------------------------------------------------------
    const game = newGame('731001', 'Storyteller');
    game.online = newOnline();
    game.script = 'horrors';
    game.gameStartedAt = 1;
    game.night = game.day = 1;
    game.players = Array.from({ length: 10 }, (_, i) => ({
      ...newPlayer(`Player ${i + 1}`, i + 1),
      id: `p${i + 1}`,
      role: i === 9 ? 'monster' : 'watchman',
      shown: i === 9 ? 'monster' : 'watchman',
    }));
    game.phase = 'discovery';
    game.remaining = 900;
    game.deadline = Date.now() + 900_000;
    const T = game.online.transcript;
    const tokens = await t.seed(game);
    const seats = ['host', ...game.players.map((p) => p.id)];

    // Player 5's account has blocked Player 1's; Player 6's account is muted.
    const accounts: Record<string, string> = {};
    for (const seat of ['p1', 'p5', 'p6']) {
      accounts[seat] = (await t.account(seat)).id;
      await t.db
        .prepare(
          'INSERT INTO account_seats(id,account,code,player,host) VALUES (?,?,?,?,0)',
        )
        .bind(`${game.code}:${seat}`, accounts[seat], game.code, seat)
        .run();
    }
    await t.db
      .prepare(
        "INSERT INTO friendships(requester,addressee,status,created,updated) VALUES (?,?,'blocked',0,0)",
      )
      .bind(accounts.p5, accounts.p1)
      .run();
    await t.db
      .prepare('UPDATE accounts SET muted_until=? WHERE id=?')
      .bind(Date.now() + 3_600_000, accounts.p6)
      .run();

    const s: Record<string, Talker> = {};
    for (const seat of seats) s[seat] = await connect(game.code, tokens[seat]);
    // Player 1 has a second tab open the whole time.
    const tab = await connect(game.code, tokens.p1);
    const hostAct = async (command: Command) => {
      const r = await t.act(tokens.host, {
        ...command,
        version: (await t.view(tokens.host)).version,
      });
      assert.equal(r.status, 200, JSON.stringify(r.data));
      return r.data.game;
    };
    /** One page of a conversation's history over HTTP, as a seat. */
    const history = (token: string, query: string) =>
      t.call(`/api/table/square?transcript=${T}${query}`, { token });

    const { H1, firstVisit, startVersion, m1, m2 } = await step(
      'readers get what is said during their own visit',
      async () => {
        // ---- Three readers ------------------------------------------------------
        // Player 1 opens a house and unlocks it; Player 2 walks in.
        await ok(s.p1, { action: 'enterOwnHouse' });
        const H1 = (await inside(s.p1)).online.visit!.house;
        await ok(s.p1, { action: 'lockHouse', locked: false });
        const firstVisit = { p2: (await enter(s.p2, H1))!.id };
        assert.deepEqual(reads(s.p1), []);
        assert.deepEqual(reads(s.p2), []);
        const startVersion = (await t.view(tokens.host)).version;

        const m1 = await say(s.p1, house('one'));
        assert.equal(m1.ok, true, JSON.stringify(m1));
        assert.equal(m1.message.from, 'p1');
        // The sender's answer is the message itself; a reader's copy names the
        // reader's own visit and carries the table's proof of that delivery.
        assert.deepEqual(Object.keys(m1.message).sort(), [
          'at',
          'from',
          'id',
          'seq',
          'text',
        ]);
        const copy1 = await hears(s.p2, m1.message.id);
        assert.deepEqual(copy1, {
          type: 'text',
          channel: 'house:' + H1,
          transcript: T,
          message: {
            ...m1.message,
            visit: firstVisit.p2,
            proof: copy1.message.proof,
          },
        });
        assert.match(copy1.message.proof!, /^[a-f0-9]{64}$/);
        assert.ok(Math.abs(m1.message.at - Date.now()) < 60_000);
        // The connection that sent it gets the answer, not a copy.
        assert.equal(heard(s.p1, m1.message.id).length, 0);
        const m2 = await say(s.p2, house('two'));
        await hears(s.p1, m2.message.id);
        assert.ok(m2.message.seq > m1.message.seq);
        assert.deepEqual(reads(s.p1), ['one', 'two']);
        assert.deepEqual(reads(s.p2), ['one', 'two']);
        return { H1, firstVisit, startVersion, m1, m2 };
      },
    );

    const m3 = await step('a player who joins later starts blank', async () => {
      // Player 3 joins blank and reads what is said from then on.
      await enter(s.p3, H1);
      assert.deepEqual(reads(s.p3), []);
      const m3 = await say(s.p3, house('three'));
      await Promise.all([
        hears(s.p1, m3.message.id),
        hears(s.p2, m3.message.id),
      ]);
      assert.deepEqual(reads(s.p1), ['one', 'two', 'three']);
      assert.deepEqual(reads(s.p2), ['one', 'two', 'three']);
      assert.deepEqual(reads(s.p3), ['three']);
      return m3;
    });

    const { m4, secondVisit, m5 } = await step(
      'a player who returns starts blank on another visit',
      async () => {
        // Player 2 leaves; the two who stay read message four.
        await leave(s.p2);
        assert.equal(reads(s.p2), null);
        const m4 = await say(s.p1, house('four'));
        await hears(s.p3, m4.message.id);
        assert.deepEqual(reads(s.p1), ['one', 'two', 'three', 'four']);
        assert.deepEqual(reads(s.p3), ['three', 'four']);

        // Player 2 returns blank, to another visit.
        const secondVisit = { p2: (await enter(s.p2, H1))!.id };
        assert.notEqual(secondVisit.p2, firstVisit.p2);
        assert.deepEqual(reads(s.p2), []);
        const m5 = await say(s.p2, house('five'));
        await Promise.all([
          hears(s.p1, m5.message.id),
          hears(s.p3, m5.message.id),
        ]);
        assert.deepEqual(reads(s.p1), ['one', 'two', 'three', 'four', 'five']);
        assert.deepEqual(reads(s.p3), ['three', 'four', 'five']);
        assert.deepEqual(reads(s.p2), ['five']);
        return { m4, secondVisit, m5 };
      },
    );

    await step(
      "each copy is delivered once, with its reader's own proof",
      async () => {
        // On the wire: the latecomer never got one or two, the one who was away
        // never got four, and nothing came twice.
        await settled(s.p1, s.p2, s.p3);
        for (const m of [m1, m2])
          assert.equal(heard(s.p3, m.message.id).length, 0);
        assert.equal(heard(s.p2, m4.message.id).length, 0);
        for (const [client, messages] of [
          [s.p1, [m2, m3, m5]],
          [s.p2, [m1, m3]],
          [s.p3, [m4, m5]],
        ] as const)
          for (const m of messages)
            assert.equal(heard(client, m.message.id).length, 1);

        // The proof: each reader's copy names that reader's own visit and
        // carries its own proof. What a proof admits is checked where it is
        // used, in the reports suite.
        const copy5 = heard(s.p3, m5.message.id)[0];
        assert.equal(copy5.message.visit, s.p3.latest().online.visit!.id);
        assert.match(copy5.message.proof!, /^[a-f0-9]{64}$/);
        const other5 = heard(s.p1, m5.message.id)[0];
        assert.equal(other5.message.visit, s.p1.latest().online.visit!.id);
        assert.notEqual(other5.message.proof, copy5.message.proof);
        // The sender's own answer carries no proof.
        assert.equal(m5.message.proof, undefined);
      },
    );

    const kept = await step(
      'the house passes to another player when its owner leaves',
      async () => {
        // The owner leaves. The house passes to Player 3 and nobody's visit ends:
        // the readers who stayed keep what they read.
        const kept = {
          p2: s.p2.latest().online.visit!.id,
          p3: s.p3.latest().online.visit!.id,
        };
        await leave(s.p1);
        await when(
          s.p2,
          (o) =>
            o.directory!.houses.some((h) => h.id === H1 && h.owner.id === 'p3'),
          'the house passed to Player 3',
        );
        await when(
          s.p3,
          (o) => o.directory!.houses[0].owner.id === 'p3',
          'owner',
        );
        assert.equal(s.p2.latest().online.visit!.id, kept.p2);
        assert.equal(s.p3.latest().online.visit!.id, kept.p3);
        assert.equal(reads(s.p1), null);
        assert.deepEqual(reads(s.p3), ['three', 'four', 'five']);
        assert.deepEqual(reads(s.p2), ['five']);
        const m6 = await say(s.p2, house('six'));
        await hears(s.p3, m6.message.id);
        assert.deepEqual(reads(s.p3), ['three', 'four', 'five', 'six']);
        assert.deepEqual(reads(s.p2), ['five', 'six']);
        await settled(s.p1);
        assert.equal(heard(s.p1, m6.message.id).length, 0);
        return kept;
      },
    );

    await step('the Storyteller reads only from inside', async () => {
      // The Storyteller was outside all along and got nothing. They enter
      // through the door like anyone, and start blank.
      await settled(s.host);
      assert.equal(s.host.frames.filter((f) => f.type === 'text').length, 0);
      await enter(s.host, H1);
      assert.deepEqual(reads(s.host), []);
      const m7 = await say(s.host, house('seven'));
      assert.equal(m7.message.from, 'host');
      await Promise.all([
        hears(s.p2, m7.message.id),
        hears(s.p3, m7.message.id),
      ]);
      const m8 = await say(s.p3, house('eight'));
      await hears(s.host, m8.message.id);
      assert.deepEqual(reads(s.host), ['seven', 'eight']);
      assert.deepEqual(reads(s.p2), ['five', 'six', 'seven', 'eight']);
      // The earlier owner comes back as a guest, blank.
      await enter(s.p1, H1);
      assert.deepEqual(reads(s.p1), []);
    });

    const m9 = await step(
      "talking does not change the table's version",
      async () => {
        // Nothing that was said moved the table's version: text is no action.
        // (Only the moves since did.)
        const afterMoves = (await t.view(tokens.host)).version;
        const m9 = await say(s.p1, house('nine'));
        await hears(s.p3, m9.message.id);
        assert.equal((await t.view(tokens.host)).version, afterMoves);
        assert.ok(afterMoves > startVersion);
        return m9;
      },
    );

    await step(
      'a message naming another visit or house is refused',
      async () => {
        // ---- Late packets and moves during a send -------------------------------
        // A frame written in an earlier visit, or naming no visit or another
        // seat's, is refused and reaches nobody.
        for (const visit of [firstVisit.p2, undefined, kept.p3, randomUUID()])
          await unsaid(s.p2, 'late', { visit }, /earlier visit/);
        // Naming the house from outside it, or a house that does not exist.
        for (const client of [s.p4, s.p9, tab])
          await unsaid(
            client,
            'from outside',
            { channel: 'house:' + H1, visit: kept.p2 },
            /cannot speak/,
          );
        await unsaid(
          s.p3,
          'nowhere',
          { channel: 'house:none' },
          /cannot speak/,
        );
        await unsaid(
          s.p3,
          'earlier game',
          { transcript: randomUUID() },
          /earlier game/,
        );
      },
    );

    await step('a claimed author, reader or proof is ignored', async () => {
      // A frame may claim an author, a reader or a proof: none of it is used.
      const spoofed = await say(s.p2, house('only Player 2'), {
        extra: {
          from: 'host',
          seat: 'p3',
          to: 'p4',
          proof: 'ff',
          at: 1,
          seq: 1,
        },
      });
      assert.equal(spoofed.message.from, 'p2');
      assert.equal((await hears(s.p3, spoofed.message.id)).message.from, 'p2');
    });

    await step('moving while others talk never leaks a message', async () => {
      // A seat leaves at the moment it sends, and enters at the moment others
      // send, in either order on the wire. Either a message went to those
      // inside when it was said, or it was refused; a copy is only ever made
      // for the reader's visit of then.
      const outcomes = { said: 0, refused: 0, heard: 0, missed: 0 };
      for (let round = 0; round < 8; round++) {
        const visit = await enter(s.p4, H1);
        const sending = () => say(s.p4, house(`racing out ${round}`));
        const leaving = () => s.p4.act({ action: 'leaveHouse' });
        const [racing, left] =
          round % 2
            ? (await Promise.all([leaving(), sending()])).reverse()
            : await Promise.all([sending(), leaving()]);
        assert.equal(left.ok, true, left.error);
        if (racing.ok) await hears(s.p3, racing.message.id);
        else assert.match(racing.error, /cannot speak|earlier visit/);
        outcomes[racing.ok ? 'said' : 'refused']++;
        await when(s.p4, (o) => !o.visit, 'Player 4 is out');
        const saying = () => say(s.p3, house(`racing in ${round}`));
        const entering = () => s.p4.act({ action: 'enterHouse', house: H1 });
        const [arriving, entered] =
          round % 2
            ? (await Promise.all([entering(), saying()])).reverse()
            : await Promise.all([saying(), entering()]);
        assert.equal(arriving.ok, true, JSON.stringify(arriving));
        assert.equal(entered.ok, true, entered.error);
        const again = (await inside(s.p4, H1)).online.visit;
        assert.notEqual(again!.id, visit!.id);
        await settled(s.p4);
        const copies = heard(s.p4, arriving.message.id);
        assert.ok(copies.length <= 1);
        for (const copy of copies) assert.equal(copy.message.visit, again!.id);
        outcomes[copies.length ? 'heard' : 'missed']++;
        await leave(s.p4);
      }
      // Both orders happened, so both outcomes were seen.
      assert.ok(
        outcomes.said > 0 && outcomes.refused > 0,
        JSON.stringify(outcomes),
      );
      assert.ok(
        outcomes.heard > 0 && outcomes.missed > 0,
        JSON.stringify(outcomes),
      );
      await settled(s.p4);
    });

    await step("a blocked player's messages are left out", async () => {
      // ---- Blocks and mutes ----------------------------------------------------
      // Player 5 blocked Player 1: nothing Player 1 says reaches Player 5, and
      // Player 1 is answered as usual.
      await enter(s.p5, H1);
      await enter(s.p6, H1);
      const blocked = await say(s.p1, house('from the blocked author'));
      assert.equal(blocked.ok, true, JSON.stringify(blocked));
      await hears(s.p6, blocked.message.id);
      const fromBlocker = await say(s.p5, house('from the one who blocked'));
      await hears(s.p1, fromBlocker.message.id);
      await settled(s.p5);
      assert.equal(heard(s.p5, blocked.message.id).length, 0);
      assert.deepEqual(reads(s.p5), ['from the one who blocked']);
    });

    await step('a muted account reads and cannot write', async () => {
      // A muted account reads the house and says nothing.
      const muted = await unsaid(s.p6, 'muted', {}, /cannot speak/);
      assert.equal(muted.muted, true);
      assert.deepEqual(reads(s.p6), [
        'from the blocked author',
        'from the one who blocked',
      ]);
    });

    await step("no request reads a house's text", async () => {
      // ---- Forged history requests ----------------------------------------------
      // No request reads a house: not its owner's, an occupant's, the
      // Storyteller's, a former occupant's, another tab's or an outsider's.
      for (const seat of ['p3', 'p2', 'host', 'p1', 'p4', 'p9'])
        for (const query of [
          `&channel=house:${H1}`,
          `&channel=house:${H1}&before=1`,
          `&channel=house:${H1}&before=${m9.message.seq + 1}`,
        ]) {
          const read = await history(tokens[seat], query);
          assert.equal(read.status, 400, `${seat} ${query}`);
          assert.match(read.data.error, /nothing to read/);
          assert.equal(JSON.stringify(read.data).includes(SECRET), false);
        }
      assert.equal((await history('', `&channel=house:${H1}`)).status, 401);
      assert.equal(
        (await history('forged', `&channel=house:${H1}`)).status,
        401,
      );
      // Inside a house the Village Square is shut too.
      assert.equal((await history(tokens.p3, '')).status, 400);
      // Text never arrives as an action either.
      const asAction = await s.p3.act({
        action: 'text',
        channel: 'house:' + H1,
        text: house('as an action'),
        version: s.p3.latest().version,
      });
      assert.equal(asAction.ok, false);
      assert.equal(JSON.stringify(asAction).includes(SECRET), false);
    });

    const marks = await step('a retried message is sent once', async () => {
      // ---- Retries ---------------------------------------------------------------
      // Player 3 has been inside since message three. Its retry of that id is
      // answered again and passed on to nobody: not to those who read it then,
      // and not to those who came in later.
      const marks = Object.fromEntries(
        ['p1', 'p2', 'p5', 'p6', 'host'].map((seat) => [
          seat,
          s[seat].frames.length,
        ]),
      );
      const retried = await say(s.p3, house('three'), { id: m3.message.id });
      assert.equal(retried.ok, true, JSON.stringify(retried));
      assert.deepEqual(retried.message, m3.message);
      return marks;
    });

    await step('a message id from another visit is refused', async () => {
      // An id another occupant's visit has sent is refused.
      await unsaid(
        s.p2,
        'not mine',
        { id: m3.message.id },
        /could not be sent/,
      );
      // An id from a visit that ended: named with that visit it is refused;
      // named with the current one it is a message of now, with the words it
      // carries now. Nothing said before comes back either way.
      await unsaid(
        s.p2,
        'two',
        { id: m2.message.id, visit: firstVisit.p2 },
        /earlier visit/,
      );
      const anew = await say(s.p2, house('said again now'), {
        id: m2.message.id,
      });
      assert.equal(anew.ok, true, JSON.stringify(anew));
      assert.equal(anew.message.text, house('said again now'));
      assert.ok(anew.message.seq > m9.message.seq);
      await hears(s.p3, anew.message.id);
      await settled(s.p1, s.p2, s.p5, s.p6, s.host);
      for (const [seat, mark] of Object.entries(marks)) {
        const since = JSON.stringify(s[seat].frames.slice(mark));
        for (const earlier of ['one', 'two', 'three', 'four'])
          assert.equal(since.includes(house(earlier) + '"'), false, seat);
      }
    });

    await step(
      'direct messages and announcements work from inside a house',
      async () => {
        // ---- A direct message and an announcement from inside a house ---------------
        // The game's own conversations work as at any table, and stay apart.
        const whisper = await s.p2.act({
          action: 'chat',
          to: 'host',
          text: 'A private word for the Storyteller',
        });
        assert.equal(whisper.ok, true, JSON.stringify(whisper));
        await hostAct({ action: 'chat', to: 'all', text: 'Five minutes left' });
        await when(
          s.p3,
          (_, view) =>
            view.messages.some((m) => m.text === 'Five minutes left'),
          'the announcement reaches a seat in a house',
        );
        assert.ok(
          (await t.view(tokens.host)).messages.some((m) =>
            /private word/.test(m.text),
          ),
        );
        assert.ok(
          !(await t.view(tokens.p3)).messages.some((m) =>
            /private word/.test(m.text),
          ),
        );
      },
    );

    await step('a lost connection returns to its house blank', async () => {
      // ---- A lost connection --------------------------------------------------------
      // Player 2's socket closes. The visit ends at once; what is said while
      // the place is held reaches no connection of that seat.
      const lost = s.p2.session;
      const before = s.p2.frames.length;
      s.p2.close();
      await when(
        s.p3,
        (o) =>
          o.directory!.houses[0].occupants.find((x) => x.id === 'p2')
            ?.connected === false,
        'Player 2 is shown disconnected',
      );
      const away = await say(s.p3, house('while Player 2 is away'));
      await hears(s.p1, away.message.id);
      // A new connection sees the held place and no conversation.
      const p2 = await connect(game.code, tokens.p2);
      assert.equal(p2.latest().online.reservation!.session, lost);
      assert.equal(reads(p2), null);
      const held = await say(s.p3, house('while the place is held'));
      await hears(s.p1, held.message.id);
      // A send from the new connection names a visit that is over.
      await unsaid(
        p2,
        'queued before the drop',
        { channel: 'house:' + H1, visit: secondVisit.p2 },
        /cannot speak/,
      );
      // It returns to the house: another visit, blank.
      await ok(p2, { action: 'returnToHouse', was: lost });
      const third = (await inside(p2, H1)).online.visit!.id;
      assert.notEqual(third, secondVisit.p2);
      assert.deepEqual(reads(p2), []);
      await unsaid(
        p2,
        'queued before the drop',
        { visit: secondVisit.p2 },
        /earlier visit/,
      );
      const afterReturn = await say(s.p3, house('after the return'));
      await hears(p2, afterReturn.message.id);
      assert.deepEqual(reads(p2), ['after the return']);
      // The new connection never got a word from before it was inside, and
      // the closed one got nothing after it closed.
      await settled(p2);
      assert.deepEqual(
        p2.frames.filter((f) => f.type === 'text').map((f) => f.message.id),
        [afterReturn.message.id],
      );
      assert.equal(
        JSON.stringify(s.p2.frames.slice(before)).includes(SECRET),
        false,
      );
      s.p2 = p2;
    });

    await step('another tab of an occupant gets nothing', async () => {
      // ---- Another tab ------------------------------------------------------------
      // Player 1's other tab was connected throughout. It is not in the house:
      // it got no text, shows no conversation and cannot speak there.
      await settled(tab);
      assert.equal(tab.frames.filter((f) => f.type === 'text').length, 0);
      assert.equal(tab.latest().online.visit!.session, s.p1.session);
      assert.equal(reads(tab), null);
      await unsaid(tab, 'other tab', {}, /cannot speak/);
      assert.equal(JSON.stringify(tab.frames).includes(SECRET), false);
    });

    const H2 = await step(
      'two houses and the Village Square do not mix',
      async () => {
        // ---- Two houses at once, and the Village Square --------------------------------
        await ok(s.p7, { action: 'enterOwnHouse' });
        const H2 = (await inside(s.p7)).online.visit!.house;
        await ok(s.p7, { action: 'lockHouse', locked: false });
        await enter(s.p8, H2);
        const groups = { one: ['p3', 'p2', 'host', 'p1'], two: ['p7', 'p8'] };
        const quiet = (await t.view(tokens.host)).version;
        const beforeBurst = Object.fromEntries(
          ['p9', 'p10', 'p4'].map((seat) => [seat, s[seat].frames.length]),
        );
        const [burst, square] = await Promise.all([
          Promise.all(
            [...groups.one, ...groups.two].flatMap((seat) =>
              Array.from({ length: 4 }, (_, n) =>
                say(s[seat], house(`burst ${seat} ${n}`)),
              ),
            ),
          ),
          // Meanwhile the Village Square talks.
          Promise.all(
            ['p9', 'p10', 'p4'].map((seat) =>
              say(s[seat], `${PUBLIC} from ${seat}`, { channel: 'square' }),
            ),
          ),
        ]);
        assert.ok(burst.every((ack) => ack.ok));
        assert.ok(square.every((ack) => ack.ok));
        assert.equal((await t.view(tokens.host)).version, quiet);
        await settled(...Object.values(s), tab);
        const burstOf = (seat: string) =>
          burst
            .filter((ack) => ack.message.from === seat)
            .map((a) => a.message.id);
        const inBurst = new Set(burst.map((ack) => ack.message.id));
        for (const [name, members] of Object.entries(groups))
          for (const reader of [
            ...members,
            ...(name === 'one' ? ['p5', 'p6'] : []),
          ]) {
            // Each reader hears its own house's other speakers, once each, in
            // the table's order, and nothing of the other house.
            const expected = members
              .filter(
                (author) =>
                  author !== reader && !(reader === 'p5' && author === 'p1'),
              )
              .flatMap(burstOf)
              .sort(byName);
            const got = s[reader].frames.filter(
              (f) => f.type === 'text' && inBurst.has(f.message.id),
            );
            assert.deepEqual(
              got.map((f) => f.message.id).sort(byName),
              expected,
              reader,
            );
            const seqs = got.map((f) => f.message.seq);
            assert.deepEqual(
              seqs,
              [...seqs].sort((a, b) => a - b),
              `${reader} heard its house in order`,
            );
            assert.ok(new Set(seqs).size === seqs.length);
            assert.ok(
              got.every(
                (f) => f.channel === 'house:' + (name === 'one' ? H1 : H2),
              ),
            );
            // A seat in a house gets nothing of the Village Square.
            assert.equal(
              JSON.stringify(s[reader].frames).includes(PUBLIC),
              false,
            );
          }
        // The Village Square heard itself and not a word of either house.
        for (const seat of ['p9', 'p10', 'p4']) {
          const since = s[seat].frames.slice(beforeBurst[seat]);
          assert.equal(
            since.filter((f) => f.type === 'text' && f.channel === 'square')
              .length,
            2,
            seat,
          );
          assert.equal(
            since.some((f) => f.type === 'text' && f.channel !== 'square'),
            false,
          );
        }
        return H2;
      },
    );
    async function nothingKept(when: string) {
      for (const seat of seats) {
        const view = await t.view(tokens[seat]);
        assert.equal(JSON.stringify(view).includes(SECRET), false, when);
      }
      assert.deepEqual(await d1Holding(SECRET), [], when);
      assert.equal(objectsHold(SECRET), false, when);
      assert.equal(logs.includes(SECRET), false, when);
      // Every connection: text only ever came as a `text` frame or the
      // sender's own answer, never in a view or the answer to an action.
      for (const client of connections)
        for (const frame of client.frames)
          if (frame.type !== 'text' && !(frame.type === 'textAck' && frame.ok))
            assert.equal(JSON.stringify(frame).includes(SECRET), false, when);
    }

    await step('nothing is kept after the last reader leaves', async () => {
      // ---- After the last reader leaves ------------------------------------------------
      // The second house empties and closes. Nothing of what was said in any
      // house is anywhere: no seat's view, no frame of a connection that was
      // never inside, no row of D1, no file of the table's own storage.
      await leave(s.p8);
      await leave(s.p7);
      await when(
        s.p9,
        (o) => !o.directory!.houses.some((h) => h.id === H2),
        'the second house closed',
      );
      await nothingKept('after the last reader left');
      for (const never of [s.p9, s.p10, tab])
        assert.equal(JSON.stringify(never.frames).includes(SECRET), false);
      // The searches find what is kept: the Village Square's text is in its
      // own table and nowhere else, and the table's storage holds the game.
      assert.deepEqual(await d1Holding(PUBLIC), ['square_messages']);
      assert.equal(objectsHold(game.code), true);
      assert.equal(objectsHold('proof_key'), true);
      assert.equal(objectsHold(PUBLIC), false);
      // What the house messages left in D1: nothing at all.
      const rows = await t.db
        .prepare('SELECT text FROM square_messages WHERE transcript=?')
        .bind(T)
        .all();
      assert.equal(rows.results.length, 3);
    });

    const open = await step(
      'the end of Discovery closes every house and drops what was on its way',
      async () => {
        // ---- Discovery ends ---------------------------------------------------------------
        // Player 1 has a message on its way at the moment the Storyteller ends
        // Discovery. Either it reached the house before the end or it was
        // refused; it is never said anywhere else.
        const open = Object.fromEntries(
          ['p1', 'p2', 'p3', 'p5', 'p6', 'host'].map((seat) => [
            seat,
            s[seat].latest().online.visit!.id,
          ]),
        );
        const marksAtEnd = new Map(
          connections.map((c) => [c, c.frames.length]),
        );
        const [draft] = await Promise.all([
          say(s.p1, house('a draft at the end')),
          hostAct({ action: 'advance' }),
        ]);
        if (!draft.ok) assert.match(draft.error, /cannot speak|earlier visit/);
        // Every connection is pushed a view without houses, and shows no house
        // conversation: what it read, and any draft, went with the visit.
        for (const seat of seats) {
          await when(
            s[seat],
            (o, view) =>
              view.phase === 'discussion' &&
              o.directory === undefined &&
              o.visit === null &&
              o.place === 'square',
            `Discovery ended for ${seat}`,
          );
          assert.equal(reads(s[seat]), null);
        }
        assert.equal(reads(tab), null);
        // What was written in a house stays unsaid afterwards, whatever it names.
        for (const seat of ['p1', 'p3', 'host'])
          for (const channel of ['house:' + H1, 'house:' + H2])
            await unsaid(
              s[seat],
              'after the end',
              { channel, visit: open[seat] },
              /cannot speak/,
            );
        await settled(...Object.values(s), tab);
        for (const [client, mark] of marksAtEnd) {
          const since = client.frames.slice(mark);
          // After the end nobody got a house message...
          for (const frame of since)
            if (frame.type === 'text' && frame.message.id !== draft.message?.id)
              assert.equal(frame.channel, 'square');
          // ...and the Village Square never carried one.
          assert.equal(
            since.some(
              (f) =>
                f.type === 'text' &&
                f.channel === 'square' &&
                f.message.text.includes(SECRET),
            ),
            false,
          );
        }
        // The draft, if it went out, went only to those inside the house then.
        if (draft.ok)
          for (const client of connections)
            for (const copy of heard(client, draft.message.id)) {
              assert.equal(copy.channel, 'house:' + H1);
              assert.ok(Object.values(open).includes(copy.message.visit!));
            }
        await nothingKept('after Discovery ended');
        // The end of Discovery left a rewind snapshot, which was searched too.
        const snapshots = await t.db
          .prepare('SELECT COUNT(*) AS n FROM session_snapshots WHERE code=?')
          .bind(game.code)
          .first<{ n: number }>();
        assert.ok(snapshots!.n > 0);
        return open;
      },
    );

    await step(
      'a seat back from a house catches up on the Village Square',
      async () => {
        // The Village Square works for a seat that returns from a house: it
        // catches up on what was said while it was inside, then hears and speaks.
        const caughtUp = await history(tokens.p1, '');
        assert.equal(caughtUp.status, 200, JSON.stringify(caughtUp.data));
        assert.deepEqual(
          caughtUp.data.items.map((m: Json) => m.text).sort(),
          ['p10', 'p4', 'p9'].map((seat) => `${PUBLIC} from ${seat}`),
        );
        const welcome = await say(s.p9, `${PUBLIC} welcome back`, {
          channel: 'square',
        });
        await Promise.all(
          ['p1', 'p3', 'host', 'p7'].map((seat) =>
            hears(s[seat], welcome.message.id),
          ),
        );
        // Player 1's other tab hears the Square again like any connection.
        await hears(tab, welcome.message.id);
        const back = await say(s.p1, `${PUBLIC} back in the Square`, {
          channel: 'square',
        });
        assert.equal(back.ok, true, JSON.stringify(back));
        assert.equal(back.message.visit, undefined);
        const publicCopy = await hears(s.p9, back.message.id);
        assert.deepEqual(Object.keys(publicCopy.message).sort(), [
          'at',
          'from',
          'id',
          'seq',
          'text',
        ]);
      },
    );

    await step(
      'undoing the end of Discovery brings no words back',
      async () => {
        // ---- An undo -----------------------------------------------------------------------
        // The Storyteller undoes the end of Discovery. The phase returns; no
        // house, visit or word does.
        await hostAct({ action: 'undo' });
        for (const seat of seats)
          await when(
            s[seat],
            (o, view) =>
              view.phase === 'discovery' &&
              o.directory?.houses.length === 0 &&
              o.visit === null,
            `Discovery is back for ${seat}, with no house`,
          );
        const undoMarks = new Map(connections.map((c) => [c, c.frames.length]));
        // The old house is gone for every request.
        await unsaid(
          s.p3,
          'to the old house',
          { channel: 'house:' + H1, visit: open.p3 },
          /cannot speak/,
        );
        assert.equal(
          (await history(tokens.p3, `&channel=house:${H1}`)).status,
          400,
        );
        // A new house starts blank for its owner and for a guest, and an id
        // from before the undo brings nothing back.
        await ok(s.p3, { action: 'enterOwnHouse' });
        const H3 = (await inside(s.p3)).online.visit!.house;
        assert.notEqual(H3, H1);
        await ok(s.p3, { action: 'lockHouse', locked: false });
        await enter(s.p2, H3);
        assert.deepEqual(reads(s.p3), []);
        assert.deepEqual(reads(s.p2), []);
        await unsaid(
          s.p3,
          'three',
          { id: m3.message.id, visit: open.p3 },
          /earlier visit/,
        );
        const fresh = await say(s.p3, house('after the undo'), {
          id: m3.message.id,
        });
        assert.equal(fresh.message.text, house('after the undo'));
        await hears(s.p2, fresh.message.id);
        assert.deepEqual(reads(s.p2), ['after the undo']);
        assert.deepEqual(reads(s.p3), ['after the undo']);
        await settled(...Object.values(s), tab);
        for (const [client, mark] of undoMarks) {
          const since = JSON.stringify(client.frames.slice(mark)).replaceAll(
            house('after the undo'),
            '',
          );
          assert.equal(since.includes(SECRET), false);
        }
        await nothingKept('after the undo');
      },
    );

    await step('every copy belongs to the visit it was made for', async () => {
      // ---- Every copy, on every connection -------------------------------------------------
      // Each house message a connection ever got was made for a visit that
      // connection itself had, in that visit's house.
      for (const client of connections) {
        const visits = new Map();
        for (const frame of client.frames) {
          const online =
            frame.type === 'view'
              ? frame.data.online
              : frame.type === 'ack'
                ? (frame.data as Partial<ActionAnswer>)?.game?.online
                : null;
          if (online?.visit?.session === client.session)
            visits.set(online.visit.id, online.visit.house);
        }
        for (const frame of client.frames) {
          if (frame.type !== 'text' || frame.channel === 'square') continue;
          assert.equal(frame.transcript, T);
          assert.equal(
            'house:' + visits.get(frame.message.visit),
            frame.channel,
          );
          assert.notEqual(frame.message.from, client.latest().me);
        }
      }
    });

    await step('the recap and the logs hold no house message', async () => {
      // ---- The recap ------------------------------------------------------------------------
      // The game ends: its recap, the stored table and the recorded game hold
      // the Village Square's transcript id and not a word from a house.
      const ended = await hostAct({ action: 'end', winner: 'good' });
      const recap = ended.recaps.at(-1);
      assert.equal(recap!.square, T);
      assert.equal(JSON.stringify(ended).includes(SECRET), false);
      await nothingKept('after the game ended');
      // The logs were collected: a failing write of the Village Square is in
      // them, and no house message ever was.
      await t.db
        .prepare('ALTER TABLE square_messages RENAME TO square_messages_away')
        .run();
      const failed = await say(s.p9, `${PUBLIC} into the void`, {
        channel: 'square',
      });
      assert.equal(failed.status, 503);
      await t.db
        .prepare('ALTER TABLE square_messages_away RENAME TO square_messages')
        .run();
      const logged = Date.now() + 10_000;
      while (!logs.includes('database_error') && Date.now() < logged)
        await new Promise((resolve) => setTimeout(resolve, 20));
      assert.match(logs, /database_error/);
      assert.equal(logs.includes(SECRET), false);
      assert.equal(logs.includes(PUBLIC), false);
    });

    await step(
      "the Medium's channel works at night and houses do not",
      async () => {
        // ---- The Medium's night channel at an Online Play table --------------------------------
        const night = newGame('731002', 'Storyteller');
        night.online = newOnline();
        night.script = 'horrors';
        night.gameStartedAt = 1;
        night.day = 1;
        night.night = 2;
        night.players = ['Ada', 'Ben', 'Cy', 'Dee', 'Eli'].map((name, i) => ({
          ...newPlayer(name, i + 1),
          id: name.toLowerCase(),
          role: i === 4 ? 'monster' : 'watchman',
          shown: i === 4 ? 'monster' : 'watchman',
        }));
        night.phase = 'night';
        night.hms = {
          visits: [],
          nightStartDead: [],
          deathQueue: [],
          dawnChanges: [],
          stargazer: {},
          astrologist: {},
          questions: {},
          channel: { id: 'c1', a: 'ada', b: 'ben', night: 2 },
        };
        const nTokens = await t.seed(night);
        const n: Record<string, Talker> = {};
        for (const seat of ['ada', 'ben', 'cy'])
          n[seat] = await connect(night.code, nTokens[seat]);
        const through = await n.ada.act({
          action: 'chat',
          to: 'channel',
          text: 'A word through the channel',
        });
        assert.equal(through.ok, true, JSON.stringify(through));
        await when(
          n.ben,
          (_, view) =>
            view.messages.some((m) => /through the channel/.test(m.text)),
          'the channel reaches its other player',
        );
        assert.ok(
          !(await t.view(nTokens.cy)).messages.some((m) =>
            /through the channel/.test(m.text),
          ),
        );
        // Nobody speaks in a house or the Square at night.
        const atNight = await say(n.ada, house('at night'), {
          channel: 'house:' + H1,
          visit: open.p1,
        });
        assert.equal(atNight.ok, false);
      },
    );
  } finally {
    await t.stop();
    fs.rmSync(storage, { recursive: true, force: true });
  }
});
