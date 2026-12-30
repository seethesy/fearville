// Village Square text against a local Worker: who may post and who hears
// it, retries, forged requests, blocks and mutes, a seat in a house, the
// night, history pages, a table's games kept apart, the transcript beside a
// finished game's recap, account deletion, and play going on when the
// Square's storage fails.
import test from 'node:test';
import { steps } from './cases.ts';
import type { Command, Frame, GameView, Json } from './api.ts';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { newGame, newOnline, newPlayer } from '../lib/game/types.ts';
import { TEXT_SEND_LIMIT } from '../lib/game/online/text.ts';
import { startOnlineWorker, type Client } from './online-harness.ts';
import { dealRoles, startPicks } from './start-picks.ts';

const SQUARE = 'square';
const t = await startOnlineWorker('square-test');

type Account = Awaited<ReturnType<typeof t.account>>;

/** Say something over a connection; resolves with the table's answer. */
async function say(
  client: Client,
  transcript: string,
  text: string,
  options: { id?: string; channel?: string; extra?: object } = {},
) {
  const id = options.id ?? randomUUID();
  // A retry repeats an id: only an answer that arrives after this send counts.
  const sentAt = client.frames.length;
  client.socket.send(
    JSON.stringify({
      type: 'text',
      id,
      channel: options.channel ?? SQUARE,
      transcript,
      text,
      ...options.extra,
    }),
  );
  return client.next(
    (f, i) => i >= sentAt && f.type === 'textAck' && f.id === id,
    'text answer',
  );
}
/** The deliveries of one message a connection holds. */
const heard = (client: Client, id: string) =>
  client.frames.filter((f) => f.type === 'text' && f.message.id === id);
/** Wait until a connection hears a message. */
const hears = (client: Client, id: string) =>
  client.next((f) => f.type === 'text' && f.message.id === id, 'delivery');
/** One page of history over HTTP, as a seat. */
const history = (token: string, transcript: string, query = '') =>
  t.call(`/api/table/square?transcript=${transcript}${query}`, { token });
/** Every page of a transcript, oldest first. */
async function wholeHistory(token: string, transcript: string) {
  const items: Json[] = [];
  let before = '';
  for (let pages = 0; pages < 50; pages++) {
    const page = await history(token, transcript, before);
    assert.equal(page.status, 200, JSON.stringify(page.data));
    items.unshift(...page.data.items);
    if (page.data.before === null) return items;
    before = '&before=' + page.data.before;
  }
  throw Error('History never ended.');
}
const stored = async (transcript: string) =>
  (
    await t.db
      .prepare(
        'SELECT id,seat,account,text FROM square_messages WHERE transcript=? ORDER BY seq',
      )
      .bind(transcript)
      .all()
  ).results;
const link = (code: string, player: string, account: string, hosting = 0) =>
  t.db
    .prepare(
      'INSERT INTO account_seats(id,account,code,player,host) VALUES (?,?,?,?,?)',
    )
    .bind(`${code}:${player}`, account, code, player, hosting)
    .run();

/** A running Online Play game of five: Cy is dead, Eli is the Monster. */
function running(code: string, phase: GameView['phase']) {
  const game = newGame(code, 'Storyteller');
  game.online = newOnline();
  game.script = 'horrors';
  game.gameStartedAt = 1;
  game.night = game.day = 1;
  game.players = ['Ada', 'Ben', 'Cy', 'Dee', 'Eli'].map((name, i) => ({
    ...newPlayer(name, i + 1),
    id: name.toLowerCase(),
    role: i === 4 ? 'monster' : 'watchman',
    shown: i === 4 ? 'monster' : 'watchman',
  }));
  game.players[2].alive = game.players[2].publicAlive = false;
  game.phase = phase;
  return game;
}

void test('The Village Square', async (context) => {
  const step = steps(context);
  try {
    const [S, A, B] = [
      await t.account('Storyteller'),
      await t.account('Ada'),
      await t.account('Ben'),
    ];

    // ---- A day in the Square -------------------------------------------
    const game = running('610001', 'discussion');
    const T = game.online!.transcript;
    const tokens = await t.seed(game);
    // Ada and Ben play signed in; Cy, Dee and Eli are guests.
    await link(game.code, 'host', S.id, 1);
    await link(game.code, 'ada', A.id);
    await link(game.code, 'ben', B.id);
    const sockets: Record<string, Client> = {};
    for (const id of ['host', 'ada', 'ben', 'cy', 'dee', 'eli'])
      sockets[id] = await t.connect(game.code, tokens[id]);
    const cyOtherTab = await t.connect(game.code, tokens.cy);
    const startVersion = (await t.view(tokens.host)).version;

    const fromHost = await step(
      'the dead, guests and the Storyteller all post and hear',
      async () => {
        // A dead player posts, and everyone in the Square hears it: the
        // Storyteller, the living, the guests and the sender's other tab.
        const dead = await say(sockets.cy, T, 'A word from the dead');
        assert.equal(dead.ok, true, JSON.stringify(dead));
        assert.equal(dead.message.from, 'cy');
        assert.equal(dead.message.text, 'A word from the dead');
        assert.ok(Number.isSafeInteger(dead.message.seq));
        for (const client of [
          sockets.host,
          sockets.ada,
          sockets.ben,
          sockets.dee,
          cyOtherTab,
        ])
          assert.deepEqual(await hears(client, dead.message.id), {
            type: 'text',
            channel: SQUARE,
            transcript: T,
            message: dead.message,
          });
        // The connection that sent it gets the answer, not a second copy.
        assert.equal(heard(sockets.cy, dead.message.id).length, 0);
        // A living guest and the Storyteller post too.
        const guest = await say(sockets.dee, T, 'A guest speaks');
        assert.equal(guest.ok, true, JSON.stringify(guest));
        assert.equal(guest.message.from, 'dee');
        assert.ok(guest.message.seq > dead.message.seq);
        const fromHost = await say(sockets.host, T, 'The Storyteller speaks');
        assert.equal(fromHost.message.from, 'host');
        return fromHost;
      },
    );

    await step('the sender is the signed-in seat', async () => {
      // The sender is the authenticated seat, whatever the frame claims.
      const spoofed = await say(sockets.ada, T, 'I am only Ada', {
        extra: { from: 'host', seat: 'ben', account: S.id, seq: 1, at: 1 },
      });
      assert.equal(spoofed.ok, true, JSON.stringify(spoofed));
      assert.equal(spoofed.message.from, 'ada');
      assert.ok(spoofed.message.seq > fromHost.message.seq);
      assert.ok(Math.abs(spoofed.message.at - Date.now()) < 60_000);
      const rows = await stored(T);
      assert.deepEqual(
        rows.map((r) => [r.seat, r.account]),
        [
          ['cy', null],
          ['dee', null],
          ['host', S.id],
          ['ada', A.id],
        ],
      );
    });

    await step(
      'a table that goes in person closes every conversation, and online again finds the Square as it was',
      async () => {
        const visit = running('610009', 'discovery');
        visit.deadline = Date.now() + 600_000;
        visit.remaining = 600;
        visit.players[2].alive = visit.players[2].publicAlive = true;
        const V = visit.online!.transcript;
        const v = await t.seed(visit);
        const seat: Record<string, Client> = {};
        for (const id of ['host', 'ada', 'ben', 'cy'])
          seat[id] = await t.connect(visit.code, v[id]);
        const ok = async (id: string, command: Command) => {
          const ack = await seat[id].act(command);
          assert.equal(ack.ok, true, JSON.stringify(ack));
        };
        assert.equal((await say(seat.cy, V, 'Before the switch')).ok, true);
        await ok('ada', { action: 'enterOwnHouse' });
        const inside = await seat.ada.viewWhere(
          (view) => view.online?.place === 'house',
          'in the house',
        );
        const house = 'house:' + inside.online!.visit!.house;
        await ok('ada', { action: 'lockHouse', locked: false });
        await ok('ben', {
          action: 'enterHouse',
          house: inside.online!.visit!.house,
        });
        await seat.ben.viewWhere(
          (view) => view.online?.place === 'house',
          'in the same house',
        );
        const before = await t.view(v.host);

        // Nobody but the Storyteller switches a table.
        const refused = await seat.ada.act({
          action: 'setOnline',
          online: false,
        });
        assert.equal(refused.ok, false);
        assert.match(refused.error, /Only the Storyteller can do that/);

        // In person: every page follows by itself, and nothing can be said.
        await ok('host', { action: 'setOnline', online: false });
        for (const id of ['host', 'ada', 'ben', 'cy'])
          await seat[id].viewWhere((view) => view.online === null, 'in person');
        for (const [id, channel] of [
          ['ada', house],
          ['ben', house],
          ['cy', SQUARE],
        ]) {
          const unsaid = await say(seat[id], V, 'After the switch', {
            channel,
          });
          assert.equal(unsaid.ok, false, `${id} spoke`);
        }
        assert.equal((await history(v.cy, V)).status, 400);
        const played = (view: GameView) => [
          view.phase,
          view.day,
          view.night,
          view.deadline,
          view.messages,
        ];
        assert.deepEqual(played(await t.view(v.host)), played(before));

        // Online again: the same Square with everything said in it, and no
        // house left.
        await ok('host', { action: 'setOnline', online: true });
        for (const id of ['ada', 'ben', 'cy'])
          await seat[id].viewWhere(
            (view) =>
              view.online?.transcript === V &&
              view.online.place === 'square' &&
              view.online.directory?.houses.length === 0,
            'the Square again',
          );
        assert.equal((await say(seat.ada, V, 'Back online')).ok, true);
        assert.deepEqual(
          (await wholeHistory(v.ben, V)).map((m) => m.text),
          ['Before the switch', 'Back online'],
        );
        for (const client of Object.values(seat)) client.close();
      },
    );

    await step('text is never a command', async () => {
      // Text is never a command: words that look like one change nothing.
      for (const text of ['{"action":"advance"}', '/end good', 'vote yes'])
        assert.equal((await say(sockets.host, T, text)).ok, true);
      const unchanged = await t.view(tokens.host);
      assert.equal(unchanged.phase, 'discussion');
      // Nothing said in the Square moved the table's version.
      assert.equal(unchanged.version, startVersion);
    });

    await step(
      'a message sent again after a reconnect is kept once',
      async () => {
        // A retry after a reconnect is the same message: one copy, one delivery.
        const retryId = randomUUID();
        const once = await say(sockets.ben, T, 'Said once', { id: retryId });
        assert.equal(once.ok, true, JSON.stringify(once));
        sockets.ben.close();
        sockets.ben = await t.connect(game.code, tokens.ben);
        const again = await say(sockets.ben, T, 'Said once', { id: retryId });
        assert.equal(again.ok, true, JSON.stringify(again));
        assert.deepEqual(again.message, once.message);
        // The same id with other words, or from another seat, fails.
        const altered = await say(sockets.ben, T, 'Said twice', {
          id: retryId,
        });
        assert.equal(altered.ok, false);
        assert.match(altered.error, /already sent with other words/);
        const stolen = await say(sockets.ada, T, 'Said once', { id: retryId });
        assert.equal(stolen.ok, false);
        assert.match(stolen.error, /already sent with other words/);
        const marker = await say(sockets.host, T, 'After the retry');
        await hears(sockets.dee, marker.message.id);
        assert.equal(heard(sockets.dee, retryId).length, 1);
        assert.equal(
          (await wholeHistory(tokens.dee, T)).filter((m) => m.id === retryId)
            .length,
          1,
        );
      },
    );

    await step(
      "a message with no words, too many or another game's name is refused",
      async () => {
        // Requests that name another game, another conversation, no words or
        // too many are refused, and so is a malformed frame.
        for (const [options, text, pattern] of [
          [{}, '   ', /Write a message/],
          [{}, 'x'.repeat(1001), /under 1000 characters/],
          [{ channel: 'house:none' }, 'Hello', /cannot speak there/],
          [{ channel: 'all' }, 'Hello', /cannot speak there/],
          [{ channel: 'host' }, 'Hello', /cannot speak there/],
        ] as const) {
          const refused = await say(sockets.ada, T, text, options);
          assert.equal(refused.ok, false, JSON.stringify(refused));
          assert.match(refused.error, pattern);
        }
        const stale = await say(
          sockets.ada,
          randomUUID(),
          'From an earlier game',
        );
        assert.equal(stale.ok, false);
        assert.match(stale.error, /belongs to an earlier game/);
        const malformed = await t.connect(game.code, tokens.dee);
        malformed.socket.send(
          JSON.stringify({
            type: 'text',
            id: 'not-an-id',
            channel: SQUARE,
            text: 'x',
          }),
        );
        await new Promise((resolve) =>
          malformed.socket.addEventListener('close', resolve),
        );
      },
    );

    const speakers = await step(
      'simultaneous posts are all kept in order',
      async () => {
        // Simultaneous posts from every seat: all kept, each seat's own lines in
        // the order it sent them, every listener hearing them in the kept order.
        const speakers = ['host', 'ada', 'ben', 'cy', 'dee'];
        const burst = await Promise.all(
          speakers.flatMap((id) =>
            Array.from({ length: 12 }, (_, n) =>
              say(sockets[id], T, `burst ${id} ${n}`),
            ),
          ),
        );
        assert.ok(burst.every((ack) => ack.ok));
        for (const id of speakers) {
          const client = sockets[id];
          // Deliveries arrive in the kept order: wait for the last one due here.
          const due = burst
            .filter((ack) => ack.message.from !== id)
            .reduce((a, b) => (a.message.seq > b.message.seq ? a : b));
          await hears(client, due.message.id);
          const seqs = client.frames
            .filter((f) => f.type === 'text')
            .map((f) => f.message.seq);
          assert.deepEqual(
            seqs,
            [...seqs].sort((a, b) => a - b),
            `${id} heard the Square in order`,
          );
          // Its own lines came back as answers, the others' as deliveries.
          const others = burst.filter((ack) => ack.message.from !== id);
          for (const ack of others)
            assert.equal(heard(client, ack.message.id).length, 1);
        }
        return speakers;
      },
    );

    await step('the history pages hold every message once', async () => {
      // Paging back beyond what arrived live loses nothing: the pages hold
      // every kept message once, in the kept order.
      const kept = await stored(T);
      assert.ok(kept.length > 60);
      const firstPage = await history(tokens.cy, T);
      assert.equal(firstPage.status, 200, JSON.stringify(firstPage.data));
      assert.equal(firstPage.data.items.length, 50);
      assert.equal(typeof firstPage.data.before, 'number');
      assert.deepEqual(
        { send: firstPage.data.send, muted: firstPage.data.muted },
        { send: true, muted: false },
      );
      const all = await wholeHistory(tokens.cy, T);
      assert.deepEqual(
        all.map((m) => m.id),
        kept.map((r) => r.id),
      );
      for (const id of speakers)
        assert.deepEqual(
          all
            .filter((m) => m.text.startsWith('burst') && m.from === id)
            .map((m) => m.text),
          Array.from({ length: 12 }, (_, n) => `burst ${id} ${n}`),
        );
    });

    await step('private messages and Square text stay apart', async () => {
      // The game's own conversations stay where they were: a private message
      // never enters the Square, and Square text never enters the game.
      const whisper = await sockets.ada.act({
        action: 'chat',
        to: 'host',
        text: 'A private word for the Storyteller',
      });
      assert.equal(whisper.ok, true, JSON.stringify(whisper));
      assert.ok(
        !(await wholeHistory(tokens.ben, T)).some((m) =>
          /private word/.test(m.text),
        ),
      );
      const hostView = await t.view(tokens.host);
      assert.ok(hostView.messages.some((m) => /private word/.test(m.text)));
      for (const view of [hostView, await t.view(tokens.ben)]) {
        assert.ok(!JSON.stringify(view).includes('A word from the dead'));
        assert.ok(!JSON.stringify(view).includes('burst ada 3'));
      }
      // Nothing of it is written with the game in D1 either.
      await t.view(tokens.host);
      const leaked = await t.db
        .prepare(
          "SELECT (SELECT COUNT(*) FROM sessions WHERE state LIKE '%word from the dead%') + (SELECT COUNT(*) FROM session_parts WHERE state LIKE '%word from the dead%') + (SELECT COUNT(*) FROM session_snapshots WHERE state LIKE '%word from the dead%') AS n",
        )
        .first<{ n: number }>();
      assert.equal(leaked!.n, 0);
    });

    await step('a forged history request is refused', async () => {
      // Forged history requests: no credential, a made-up one, another game's
      // transcript, another conversation, a bad page, and other tables' seats.
      assert.equal((await history('', T)).status, 401);
      assert.equal((await history('forged', T)).status, 401);
      const earlier = await history(tokens.ada, randomUUID());
      assert.equal(earlier.status, 400);
      assert.match(earlier.data.error, /belongs to an earlier game/);
      assert.equal((await history(tokens.ada, '')).status, 400);
      const houseRead = await history(tokens.ada, T, '&channel=house:none');
      assert.equal(houseRead.status, 400);
      assert.match(houseRead.data.error, /nothing to read/);
      for (const page of ['abc', '0', '-1', '1%20OR%201=1'])
        assert.equal(
          (await history(tokens.ada, T, '&before=' + page)).status,
          400,
        );
    });

    await step('a table played in person has no Village Square', async () => {
      // A table played in person has no Square to post to or read.
      const plain = running('610002', 'discussion');
      delete plain.online;
      const plainTokens = await t.seed(plain);
      const inPerson = await t.connect(plain.code, plainTokens.ada);
      const off = await say(inPerson, T, 'Anyone here?');
      assert.equal(off.ok, false);
      assert.match(off.error, /Online Play is off at this table/);
      const offRead = await history(plainTokens.ada, T);
      assert.equal(offRead.status, 400);
      assert.match(offRead.data.error, /Online Play is off at this table/);
      // The in-person table still plays.
      assert.equal(
        (await inPerson.act({ action: 'chat', to: 'host', text: 'Hello' })).ok,
        true,
      );
    });

    await step("a blocked player's text is left out", async () => {
      // Blocks: Ada blocks Ben's account. His text stops reaching her live and
      // is gone from her history, old and new, without thinning her pages.
      await t.ok('/api/social', {
        account: A.credential,
        body: { action: 'blockSeat', code: game.code, player: 'ben' },
      });
      const blocked = await say(sockets.ben, T, 'Ben, after the block');
      assert.equal(blocked.ok, true, JSON.stringify(blocked));
      await hears(sockets.dee, blocked.message.id);
      const afterBlock = await say(sockets.host, T, 'After the block');
      await hears(sockets.ada, afterBlock.message.id);
      assert.equal(heard(sockets.ada, blocked.message.id).length, 0);
      const adaReads = await wholeHistory(tokens.ada, T);
      assert.ok(adaReads.length > 50);
      assert.ok(adaReads.every((m) => m.from !== 'ben'));
      assert.equal(
        adaReads.length,
        (await stored(T)).filter((r) => r.seat !== 'ben').length,
      );
      const adaPage = await history(tokens.ada, T);
      assert.equal(adaPage.data.items.length, 50);
      // Ben still hears Ada, and everyone else still hears Ben.
      const fromAda = await say(sockets.ada, T, 'Ada, after the block');
      await hears(sockets.ben, fromAda.message.id);
      assert.ok(
        (await wholeHistory(tokens.dee, T)).some((m) => m.from === 'ben'),
      );
    });

    await step('a muted account reads and cannot post', async () => {
      // A muted account reads and hears but cannot post.
      await t.db
        .prepare('UPDATE accounts SET muted_until=? WHERE id=?')
        .bind(Date.now() + 3600000, B.id)
        .run();
      // An HTTP read makes the table look at its seats again.
      await t.view(tokens.host);
      const mutedSay = await say(sockets.ben, T, 'Ben, muted');
      assert.equal(mutedSay.ok, false);
      assert.equal(mutedSay.muted, true);
      assert.match(mutedSay.error, /cannot speak there/);
      const mutedRead = await history(tokens.ben, T);
      assert.equal(mutedRead.status, 200);
      assert.deepEqual(
        { send: mutedRead.data.send, muted: mutedRead.data.muted },
        { send: false, muted: true },
      );
      const toMuted = await say(sockets.dee, T, 'Dee, to a muted Ben');
      await hears(sockets.ben, toMuted.message.id);
      assert.ok(!(await stored(T)).some((r) => r.text === 'Ben, muted'));
      await t.db
        .prepare('UPDATE accounts SET muted_until=NULL WHERE id=?')
        .bind(B.id)
        .run();
      await t.view(tokens.host);
      assert.equal((await say(sockets.ben, T, 'Ben, unmuted')).ok, true);
    });

    await step('a removed player neither posts nor reads', async () => {
      // A removed player's seat is revoked: nothing more is posted or read.
      const removed = await t.call('/api/session', {
        token: tokens.host,
        body: { action: 'remove', player: 'eli' },
      });
      assert.equal(removed.status, 200, JSON.stringify(removed.data));
      try {
        sockets.eli.socket.send(
          JSON.stringify({
            type: 'text',
            id: randomUUID(),
            channel: SQUARE,
            transcript: T,
            text: 'Eli, after leaving',
          }),
        );
      } catch {
        /* the socket is already closed */
      }
      assert.equal((await history(tokens.eli, T)).status, 401);
      const afterRemoval = await say(sockets.host, T, 'After the removal');
      await hears(sockets.dee, afterRemoval.message.id);
      assert.ok(!(await stored(T)).some((r) => r.seat === 'eli'));
      assert.equal(heard(sockets.eli, afterRemoval.message.id).length, 0);
    });

    const { D, dTokens, d } = await step(
      'a player in a house catches up when they are back',
      async () => {
        // ---- A seat in a house ----------------------------------------------
        // Dee is in a house on her connection: the Square is shut for her, with
        // no delivery, posting or history, until Discovery ends.
        const discovery = running('610003', 'discovery');
        const D = discovery.online!.transcript;
        const dTokens = await t.seed(discovery);
        const d: Record<string, Client> = {};
        for (const id of ['host', 'ada', 'dee'])
          d[id] = await t.connect(discovery.code, dTokens[id]);
        const before = await say(d.ada, D, 'Before the house');
        await hears(d.dee, before.message.id);
        // Put Dee in a house the way an outside change to the table arrives.
        await t.view(dTokens.host);
        const row = await t.db
          .prepare('SELECT state,version FROM sessions WHERE code=?')
          .bind(discovery.code)
          .first<{ state: string; version: number }>();
        const core = JSON.parse(row!.state);
        core.online.houses = [
          { id: 'h1', owner: 'dee', locked: false, created: 1 },
        ];
        core.online.visits = {
          dee: { id: 'v1', house: 'h1', session: d.dee.session, since: 1 },
        };
        await t.db
          .prepare('UPDATE sessions SET state=?,version=version+1 WHERE code=?')
          .bind(JSON.stringify(core), discovery.code)
          .run();
        assert.equal((await t.view(dTokens.dee)).online!.place, 'house');
        await d.dee.viewWhere((v) => v.online?.place === 'house', 'house view');
        const missed: Frame[] = [];
        for (const text of ['While away 1', 'While away 2', 'While away 3'])
          missed.push(await say(d.ada, D, text));
        assert.ok(missed.every((ack) => ack.ok));
        await hears(d.host, missed[2].message.id);
        const fromHouse = await say(d.dee, D, 'Shouting from the house');
        assert.equal(fromHouse.ok, false);
        assert.match(fromHouse.error, /cannot speak there/);
        const houseHistory = await history(dTokens.dee, D);
        assert.equal(houseHistory.status, 400);
        assert.match(houseHistory.data.error, /nothing to read/);
        assert.ok(!JSON.stringify(houseHistory.data).includes('While away'));
        // The Storyteller ends Discovery: Dee is back in the Square.
        const advanced = await t.act(dTokens.host, {
          action: 'advance',
          version: (await t.view(dTokens.host)).version,
        });
        assert.equal(advanced.status, 200, JSON.stringify(advanced.data));
        await d.dee.viewWhere(
          (v) => v.online?.place === 'square',
          'square view',
        );
        // Nothing reached her connection while she was away...
        for (const ack of missed)
          assert.equal(heard(d.dee, ack.message.id).length, 0);
        // ...and she catches up on all of it, in order, then hears live again.
        const caughtUp = await history(dTokens.dee, D);
        assert.equal(caughtUp.status, 200, JSON.stringify(caughtUp.data));
        assert.deepEqual(
          caughtUp.data.items.map((m: Json) => m.text),
          ['Before the house', 'While away 1', 'While away 2', 'While away 3'],
        );
        const back = await say(d.ada, D, 'Welcome back');
        await hears(d.dee, back.message.id);
        assert.equal((await say(d.dee, D, 'Back in the Square')).ok, true);
        return { D, dTokens, d };
      },
    );

    await step('the Village Square is read-only at night', async () => {
      // ---- Night: read-only -----------------------------------------------
      const night = running('610004', 'discussion');
      const N = night.online!.transcript;
      const nTokens = await t.seed(night);
      const n: Record<string, Client> = {};
      for (const id of ['host', 'ada', 'ben'])
        n[id] = await t.connect(night.code, nTokens[id]);
      assert.equal((await say(n.ada, N, 'Said by day')).ok, true);
      // The night arrives the way an outside change to the table does.
      await t.view(nTokens.host);
      const dayRow = await t.db
        .prepare('SELECT state FROM sessions WHERE code=?')
        .bind(night.code)
        .first<{ state: string }>();
      await t.db
        .prepare('UPDATE sessions SET state=?,version=version+1 WHERE code=?')
        .bind(
          JSON.stringify({
            ...JSON.parse(dayRow!.state),
            phase: 'night',
            night: 2,
          }),
          night.code,
        )
        .run();
      const nightView = await t.view(nTokens.ada);
      assert.equal(nightView.phase, 'night');
      assert.deepEqual(nightView.online!.square, {
        send: false,
        history: true,
      });
      await n.ada.viewWhere((v) => v.phase === 'night', 'night view');
      for (const id of ['host', 'ada', 'ben']) {
        const quiet = await say(n[id], N, 'Whispering at night');
        assert.equal(quiet.ok, false, id);
        assert.match(quiet.error, /cannot speak there/);
      }
      const nightRead = await history(nTokens.ben, N);
      assert.equal(nightRead.status, 200, JSON.stringify(nightRead.data));
      assert.deepEqual(
        nightRead.data.items.map((m: Json) => m.text),
        ['Said by day'],
      );
      assert.equal(nightRead.data.send, false);
      assert.deepEqual(
        (await stored(N)).map((r) => r.text),
        ['Said by day'],
      );
    });

    await step('play goes on when the Square cannot be saved', async () => {
      // ---- Play goes on when the Square's storage fails ---------------------
      await t.db
        .prepare('ALTER TABLE square_messages RENAME TO square_messages_away')
        .run();
      const failed = await say(d.ada, D, 'Into the void');
      assert.equal(failed.ok, false);
      assert.equal(failed.status, 503);
      assert.ok(!JSON.stringify(failed).includes('Into the void'));
      assert.equal((await history(dTokens.ada, D)).status, 503);
      // The same connection still plays: a private message, then a phase change.
      const stillPlays = await d.ada.act({
        action: 'chat',
        to: 'host',
        text: 'The game goes on',
      });
      assert.equal(stillPlays.ok, true, JSON.stringify(stillPlays));
      const moved = await d.host.act({
        action: 'advance',
        version: (await t.view(dTokens.host)).version,
      });
      assert.equal(moved.ok, true, JSON.stringify(moved));
      await t.db
        .prepare('ALTER TABLE square_messages_away RENAME TO square_messages')
        .run();
      assert.equal((await say(d.ada, D, 'The Square is back')).ok, true);
    });

    // ---- One table, two games, and the recap after the lobby closes -------
    const table = await t.ok('/api/session', {
      account: S.credential,
      body: { action: 'create', name: 'Storyteller', online: true },
    });
    const join = (name: string, account?: Account) =>
      t.ok('/api/session', {
        ...(account ? { account: account.credential } : {}),
        body: { action: 'join', name, code: table.code },
      });
    // Ada and Ben play signed in; three guests fill the table.
    const seats = {
      ada: await join('Ada', A),
      ben: await join('Ben', B),
      cy: await join('Cy'),
      dee: await join('Dee'),
      eli: await join('Eli'),
    };
    let seatNumber = 0;
    for (const member of Object.values(seats))
      await t.ok('/api/game', {
        token: member.token,
        body: { action: 'claimSeat', seat: ++seatNumber },
      });
    let state!: GameView;
    async function act(command: Command, token = table.token) {
      state = await t.view(token);
      const r = await t.act(token, { ...command, version: state.version });
      assert.equal(r.status, 200, JSON.stringify(r.data));
      state = r.data.game;
      return state;
    }
    const live = {
      host: await t.connect(table.code, table.token),
      ada: await t.connect(table.code, seats.ada.token),
      ben: await t.connect(table.code, seats.ben.token),
      cy: await t.connect(table.code, seats.cy.token),
    };

    const { lobby1, game1 } = await step(
      "the first game's text is one transcript from lobby to end",
      async () => {
        const lobby1 = (await t.view(table.token)).online!.transcript;

        // Game one: the lobby, the night, the game's end.
        assert.equal(
          (await say(live.cy, lobby1, 'G1 lobby, from a guest')).ok,
          true,
        );
        assert.equal(
          (await say(live.ada, lobby1, 'G1 lobby, from Ada')).ok,
          true,
        );
        await dealRoles(await t.view(table.token), act);
        await act({ action: 'start', ...startPicks(state) });
        assert.equal(state.phase, 'night');
        // The game kept the lobby's transcript, and the first night is silent.
        assert.equal(state.online!.transcript, lobby1);
        await live.ada.viewWhere((v) => v.phase === 'night', 'first night');
        const firstNight = await say(live.ada, lobby1, 'G1 at night');
        assert.equal(firstNight.ok, false);
        await act({ action: 'end', winner: 'good' });
        const game1 = state.recaps.at(-1)!.id;
        assert.equal(state.recaps.at(-1)!.square, lobby1);
        await live.ben.viewWhere((v) => v.phase === 'ended', 'game end');
        assert.equal(
          (await say(live.ben, lobby1, 'G1 after the end')).ok,
          true,
        );
        assert.equal((await say(live.host, lobby1, 'G1 thanks')).ok, true);
        // Everything from lobby to end is one transcript, read in order.
        assert.deepEqual(
          (await wholeHistory(seats.cy.token, lobby1)).map((m) => m.text),
          [
            'G1 lobby, from a guest',
            'G1 lobby, from Ada',
            'G1 after the end',
            'G1 thanks',
          ],
        );
        return { lobby1, game1 };
      },
    );

    const lobby2 = await step(
      'a new lobby starts a new transcript',
      async () => {
        // Back to the lobby: a new transcript; the old one takes nothing more.
        await act({ action: 'returnLobby', recap: game1 });
        const lobby2 = state.online!.transcript;
        assert.notEqual(lobby2, lobby1);
        await live.ada.viewWhere(
          (v) => v.online?.transcript === lobby2,
          'the next lobby',
        );
        const late = await say(live.ada, lobby1, 'Late for game one');
        assert.equal(late.ok, false);
        assert.match(late.error, /belongs to an earlier game/);
        const lateRead = await history(seats.ada.token, lobby1);
        assert.equal(lateRead.status, 400);
        assert.match(lateRead.data.error, /belongs to an earlier game/);
        assert.deepEqual(await wholeHistory(seats.ada.token, lobby2), []);

        // Game two under the same code keeps its own text.
        assert.equal((await say(live.ada, lobby2, 'G2 lobby')).ok, true);
        return lobby2;
      },
    );

    const { game2, lobby3 } = await step(
      'the second game keeps its own text',
      async () => {
        await dealRoles(await t.view(table.token), act);
        await act({ action: 'start', ...startPicks(state) });
        // It ends in person: its recap names the Square all the same, and a
        // switch back to online opens that Square again.
        await act({ action: 'setOnline', online: false });
        await act({ action: 'end', winner: 'evil' });
        const game2 = state.recaps.at(-1)!.id;
        assert.notEqual(game2, game1);
        assert.equal(state.online, null);
        assert.equal(state.recaps.at(-1)!.square, lobby2);
        await act({ action: 'setOnline', online: true });
        await live.cy.viewWhere(
          (v) => v.phase === 'ended' && v.online?.transcript === lobby2,
          'second game end',
        );
        assert.equal((await say(live.cy, lobby2, 'G2 after the end')).ok, true);
        await act({ action: 'returnLobby', recap: game2 });
        const lobby3 = state.online!.transcript;
        await live.ben.viewWhere(
          (v) => v.online?.transcript === lobby3,
          'the third lobby',
        );
        assert.equal(
          (await say(live.ben, lobby3, 'G3 lobby, never played')).ok,
          true,
        );
        return { game2, lobby3 };
      },
    );

    // While the table is open, each finished game's transcript is read with
    // its recap by the accounts that played, and never mixes with another's.
    const recapSquare = (account: Account | null, id: string, query = '') =>
      t.call(`/api/social/recap/square?id=${encodeURIComponent(id)}${query}`, {
        account: account?.credential,
      });
    const G1 = [
      'G1 lobby, from a guest',
      'G1 lobby, from Ada',
      'G1 after the end',
      'G1 thanks',
    ];
    const G2 = ['G2 lobby', 'G2 after the end'];
    const texts = (r: { data: Json }) => r.data.items.map((m: Json) => m.text);
    assert.deepEqual(texts(await recapSquare(B, game1)), G1);
    assert.deepEqual(texts(await recapSquare(B, game2)), G2);

    await step("closing the lobby ends every seat's reading", async () => {
      // The Storyteller closes the lobby.
      const closed = await t.call('/api/session', {
        token: table.token,
        body: { action: 'deleteLobby' },
      });
      assert.equal(closed.status, 200, JSON.stringify(closed.data));
      // Guests lose everything with their seat; no seat reads anything now.
      for (const member of Object.values(seats))
        for (const transcript of [lobby1, lobby2, lobby3])
          assert.equal((await history(member.token, transcript)).status, 401);
      // The lobby that never became a game is gone; the two games' text stays.
      assert.deepEqual(await stored(lobby3), []);
      assert.equal((await stored(lobby1)).length, G1.length);
      assert.equal((await stored(lobby2)).length, G2.length);
    });

    await step(
      "a finished game's text is read beside its recap by its players",
      async () => {
        // Participants reopen the right game's transcript beside its recap.
        for (const account of [B, S]) {
          const one = await recapSquare(account, game1);
          assert.equal(one.status, 200, JSON.stringify(one.data));
          assert.deepEqual(texts(one), G1);
          assert.deepEqual(texts(await recapSquare(account, game2)), G2);
        }
        assert.equal(
          (await recapSquare(B, game1)).data.me,
          live.ben.latest().me,
        );
        assert.equal((await recapSquare(S, game1)).data.me, 'host');
        // The recap itself still opens as before.
        const recap = await t.call(
          '/api/social/recap?id=' + encodeURIComponent(game1),
          { account: A.credential },
        );
        assert.equal(recap.status, 200, JSON.stringify(recap.data));
        assert.equal(recap.data.recaps[0].square, lobby1);
        assert.ok(!JSON.stringify(recap.data).includes('G1 lobby'));
      },
    );

    await step('nobody else reads it', async () => {
      // Nobody else reads it: no account, a stranger, a made-up game, a bad page.
      const stranger = await t.account('Stranger');
      assert.equal((await recapSquare(null, game1)).status, 401);
      assert.equal((await recapSquare(stranger, game1)).status, 404);
      assert.equal((await recapSquare(A, 'no-such-game')).status, 404);
      assert.equal((await recapSquare(A, game1, '&before=abc')).status, 400);
      // Ada blocked Ben's account at another table: after play his lines stay
      // out of what she reads, and hers stay in what he reads.
      assert.deepEqual(
        texts(await recapSquare(A, game1)),
        G1.filter((text) => text !== 'G1 after the end'),
      );
      assert.deepEqual(texts(await recapSquare(A, game2)), G2);
    });

    await step('a recap without a transcript still opens', async () => {
      // A recap saved without a transcript still opens, with no Square text.
      await t.db
        .prepare(
          "INSERT INTO games(id,code,host_account,host_name,winner,reason,players,days,nights,started,ended,recap) VALUES ('OLD001:1','OLD001',?,'Storyteller','good','',5,1,1,1,2,?)",
        )
        .bind(
          S.id,
          JSON.stringify({
            id: 'OLD001:1',
            ended: 2,
            winner: 'good',
            script: 'horrors',
            players: [],
            decisions: [],
          }),
        )
        .run();
      const old = await t.call('/api/social/recap?id=OLD001%3A1', {
        account: S.credential,
      });
      assert.equal(old.status, 200, JSON.stringify(old.data));
      const oldSquare = await recapSquare(S, 'OLD001:1');
      assert.equal(oldSquare.status, 200);
      assert.deepEqual(oldSquare.data, { items: [], before: null, me: 'host' });
    });

    await step(
      "deleting an account removes its words and leaves the others'",
      async () => {
        // ---- Account deletion --------------------------------------------------
        // Ada deletes her account: her lines leave every transcript, the others'
        // stay, and the table she still sits at goes on.
        const adaLines = (await t.db
          .prepare('SELECT COUNT(*) AS n FROM square_messages WHERE account=?')
          .bind(A.id)
          .first<{ n: number }>())!.n;
        assert.ok(adaLines > 0);
        const total = (await t.db
          .prepare('SELECT COUNT(*) AS n FROM square_messages')
          .first<{ n: number }>())!.n;
        const fromAdaSeats = (await t.db
          .prepare(
            "SELECT COUNT(*) AS n FROM square_messages WHERE seat='ada' AND transcript=?",
          )
          .bind(T)
          .first<{ n: number }>())!.n;
        assert.ok(fromAdaSeats > 0);
        const deleted = await t.call('/api/accounts', {
          account: A.credential,
          body: { action: 'delete', confirm: 'DELETE' },
        });
        assert.equal(deleted.status, 200, JSON.stringify(deleted.data));
        const remaining = (await t.db
          .prepare('SELECT COUNT(*) AS n FROM square_messages')
          .first<{ n: number }>())!.n;
        assert.equal(remaining, total - adaLines);
        assert.equal(
          (await stored(T)).filter((r) => r.seat === 'ada').length,
          0,
        );
        assert.ok((await stored(T)).length > 50);
        assert.deepEqual(
          texts(await recapSquare(B, game1)),
          G1.filter((text) => text !== 'G1 lobby, from Ada'),
        );
        assert.deepEqual(texts(await recapSquare(B, game2)), [
          'G2 after the end',
        ]);
        // The open table still talks.
        const goesOn = await say(sockets.dee, T, 'Still here');
        assert.equal(goesOn.ok, true, JSON.stringify(goesOn));
        await hears(sockets.host, goesOn.message.id);
      },
    );

    await step("a flood is refused for that seat's text alone", async () => {
      // A seat's text has a limit of its own, apart from its actions. A flood
      // is refused for that seat alone, and the seat still plays. The count
      // starts again each minute, so the refusal comes within two limits.
      let flooded;
      for (let n = 0; n <= 2 * TEXT_SEND_LIMIT && !flooded; n++) {
        const ack = await say(sockets.dee, T, `flood ${n}`);
        if (!ack.ok) flooded = ack;
      }
      assert.equal(flooded?.status, 429, JSON.stringify(flooded));
      const others = await say(sockets.host, T, 'Not Dee');
      assert.equal(others.ok, true, JSON.stringify(others));
      const plays = await sockets.dee.act({
        action: 'chat',
        to: 'host',
        text: 'Dee still plays',
      });
      assert.equal(plays.ok, true, JSON.stringify(plays));
    });
  } finally {
    await t.stop();
  }
});
