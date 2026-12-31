// The Storyteller's controls over an Online Play table's conversations,
// against a local Worker with 20 players on real table sockets: several
// houses talking at once, the Storyteller's visible entry, a lost
// connection, an announcement to the whole table, forged and stale
// controls, a restricted player who moves, opens another tab and
// reconnects, voice with no service behind it, closing one house, the recall
// to the Village Square, the Storyteller's own reconnect, a vote, Night, dawn,
// and a recap, a database and a table storage that hold no word said in a
// house.
import test from 'node:test';
import { steps } from './cases.ts';
import type { Command, Frame, GameView, Json } from './api.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { announcements } from '../components/online/status.ts';
import {
  startOnlineWorker,
  type Client,
  type OnlineView,
} from './online-harness.ts';
import {
  discoveryGame,
  objectsHold,
  tableTools,
  type Saying,
} from './online-table.ts';
import { closeNightChoices } from './wait-for.ts';

// Every house message of this suite carries the first word, every Village
// Square message the second and every announcement the third. Nothing else
// does, so a search finds a leak.
const SECRET = 'hc4Wmq';
const PUBLIC = 'sq2Lrx';
const NOTICE = 'an8Tzk';

const storage = fs.mkdtempSync(path.join(os.tmpdir(), 'controls-'));
let logs = '';
const t = await startOnlineWorker('controls-test', {
  durableObjectsPersist: storage,
  handleRuntimeStdio(stdout, stderr) {
    stdout.on('data', (chunk) => (logs += chunk));
    stderr.on('data', (chunk) => (logs += chunk));
  },
});
type Online = OnlineView['online'];
const {
  connections,
  connect,
  when,
  ok,
  refused,
  inside,
  enter,
  leave,
  settled,
  say,
  said,
  heard,
  hears,
  d1Holding,
  link,
} = tableTools(t);

void test("The Storyteller's controls in Discovery", async (context) => {
  const step = steps(context);
  try {
    const game = discoveryGame('742001', 20, 900);
    const T = game.online!.transcript;
    const tokens = await t.seed(game);
    const players = game.players.map((p) => p.id);
    // Player 12 is signed in and has blocked the Storyteller's account.
    const blocker = await link(game.code, 'p12');
    await link(game.code, 'host', true);
    await t.ok('/api/social', {
      account: blocker.credential,
      body: { action: 'blockSeat', code: game.code, player: 'host' },
    });
    /** The connection each seat is on now. */
    const s: Record<string, Client> = {};
    for (const seat of ['host', ...players])
      s[seat] = await connect(game.code, tokens[seat]);
    /** Connections this suite closed: they hold what they had, no more. */
    const gone = new Set<Client>();
    function drop(client: Client) {
      gone.add(client);
      client.close();
    }
    /** The open connection of each seat, by seat. */
    const live = () =>
      Object.entries(s).filter(([, client]) => !gone.has(client));
    const everyone = () => live().map(([, client]) => client);
    /** Every connection now open holds a view like this. */
    const all = (
      predicate: (online: Online, view: OnlineView) => boolean | undefined,
      what: string,
    ) => Promise.all(everyone().map((client) => when(client, predicate, what)));
    const houseIn = (online: Online, id: string) =>
      online.directory?.houses.find((h) => h.id === id);
    const occupants = (online: Online, id: string) =>
      (houseIn(online, id)?.occupants ?? []).map((o) => o.id).sort();
    const inSquare = (online: Online) =>
      online.directory!.square.map((x) => x.id).sort();
    /** A control as the Storyteller's screen sends it: naming the game. */
    const control = (command: Command) => ({ transcript: T, ...command });
    /** The Storyteller's action over HTTP, at the table's current version. */
    async function hostAct(command: Command) {
      const r = await t.act(tokens.host, {
        ...command,
        version: (await t.view(tokens.host)).version,
      });
      assert.equal(
        r.status,
        200,
        `${command.action}: ${JSON.stringify(r.data)}`,
      );
      return r.data.game;
    }
    /** Everything the Village Square keeps for a seat, oldest first. */
    async function squareHistory(seat: string, transcript = T) {
      const items: Json[] = [];
      let before: string | undefined;
      do {
        const page: { items: Json[]; before?: string } = await t.ok(
          `/api/table/square?transcript=${transcript}${before ? '&before=' + before : ''}`,
          { token: tokens[seat] },
        );
        items.unshift(...page.items);
        before = page.before;
      } while (before);
      return items;
    }
    const house = (text: string) => `${SECRET} ${text}`;
    const square = (text: string) => `${PUBLIC} ${text}`;
    /** A message that must be refused. */
    async function unsaid(
      client: Client,
      text: string,
      options: Saying,
      pattern?: RegExp,
    ) {
      const ack = await say(client, text, options);
      assert.equal(ack.ok, false, `"${text}" was accepted`);
      if (pattern) assert.match(ack.error, pattern);
    }
    /** Invite players into the owner's house; each accepts on its connection. */
    async function invite(owner: string, guests: string[], id: string) {
      await ok(s[owner], { action: 'inviteToHouse', players: guests });
      for (const guest of guests) {
        const view = await when(
          s[guest],
          (o) => o.directory!.invitations.some((i) => i.house === id),
          `${guest} is invited`,
        );
        await ok(s[guest], {
          action: 'answerInvite',
          request: view.online.directory!.invitations.find(
            (i) => i.house === id,
          )!.id,
          accept: true,
        });
        await inside(s[guest], id);
      }
    }
    /** Open the seat's own house, locked unless `unlocked`. Returns its id. */
    async function openHouse(owner: string, unlocked = false) {
      await ok(s[owner], { action: 'enterOwnHouse' });
      const id = (await inside(s[owner])).online.visit!.house;
      if (unlocked) await ok(s[owner], { action: 'lockHouse', locked: false });
      return id;
    }

    const { A, B, C, D, groups, first } = await step(
      'five houses and the Village Square talk at once without mixing',
      async () => {
        // ---- Simultaneous groups -------------------------------------------------------
        // Five houses at once and the Village Square beside them.
        const A = await openHouse('p1');
        await invite('p1', ['p2', 'p3'], A);
        const B = await openHouse('p4');
        await ok(s.p5, { action: 'knockAtHouse', house: B });
        const knocked = await when(
          s.p4,
          (o) => o.directory!.knocks.length === 1,
          'the knock arrives',
        );
        await ok(s.p4, {
          action: 'answerKnock',
          request: knocked.online.directory!.knocks[0].id,
          accept: true,
        });
        await inside(s.p5, B);
        await invite('p4', ['p6'], B);
        const C = await openHouse('p7', true);
        await enter(s.p8, C);
        await enter(s.p9, C);
        const D = await openHouse('p10');
        await invite('p10', ['p11'], D);
        const E = await openHouse('p14', true);
        await enter(s.p15, E);
        const groups = {
          [A]: ['p1', 'p2', 'p3'],
          [B]: ['p4', 'p5', 'p6'],
          [C]: ['p7', 'p8', 'p9'],
          [D]: ['p10', 'p11'],
          [E]: ['p14', 'p15'],
        };
        const outside = [
          'host',
          'p12',
          'p13',
          'p16',
          'p17',
          'p18',
          'p19',
          'p20',
        ];
        await all(
          (o) =>
            Object.entries(groups).every(
              ([id, seats]) =>
                JSON.stringify(occupants(o, id)) ===
                JSON.stringify([...seats].sort()),
            ) &&
            JSON.stringify(inSquare(o)) === JSON.stringify([...outside].sort()),
          'five houses and the Square are as arranged',
        );
        // Every house talks at the same time, and so does the Square.
        const first: Record<string, Frame['message']> = {};
        await Promise.all([
          ...Object.entries(groups).map(async ([id, seats]) => {
            first[id] = await said(
              s[seats[0]],
              house(`${seats[0]} opens the talk`),
            );
          }),
          (async () => {
            first.square = await said(s.p16, square('good morning'), {
              channel: 'square',
            });
          })(),
        ]);
        for (const [id, seats] of Object.entries(groups))
          for (const seat of seats.slice(1)) await hears(s[seat], first[id].id);
        for (const seat of outside.filter((x) => x !== 'p16'))
          await hears(s[seat], first.square.id);
        await settled(...everyone());
        for (const [id, seats] of Object.entries(groups))
          for (const [seat, client] of live()) {
            // A house's words reach its people, once each, and nobody else.
            assert.equal(
              heard(client, first[id].id).length,
              Number(seats.slice(1).includes(seat)),
              `${seat} and house ${seats[0]}`,
            );
            // Nobody in a house hears the Square.
            assert.equal(
              heard(client, first.square.id).length,
              Number(outside.includes(seat) && seat !== 'p16'),
              `${seat} and the Square`,
            );
          }
        return { A, B, C, D, groups, first };
      },
    );

    const hostVisits = await step(
      'the Storyteller is seen entering and hears only from inside',
      async () => {
        // ---- The Storyteller's visible entry ---------------------------------------------
        // Through an open door and through a lock, listed for everyone from the
        // change that lets them in, and hearing only what is said after it.
        const hostVisits = new Set();
        hostVisits.add((await enter(s.host, C))!.id);
        await all(
          (o) => houseIn(o, C)!.occupants.some((x) => x.storyteller),
          'everyone sees the Storyteller in the open house',
        );
        const watched = await said(
          s.p8,
          house('with the Storyteller listening'),
        );
        await hears(s.host, watched.id);
        hostVisits.add((await enter(s.host, A))!.id);
        await all(
          (o) =>
            houseIn(o, A)!.occupants.some((x) => x.storyteller) &&
            !houseIn(o, C)!.occupants.some((x) => x.storyteller),
          'everyone sees the Storyteller behind the lock, and gone from the other',
        );
        const lockedTalk = await said(s.p2, house('the Storyteller walked in'));
        await hears(s.host, lockedTalk.id);
        await leave(s.host);
        const afterVisit = await said(s.p8, house('the Storyteller has left'));
        await hears(s.p7, afterVisit.id);
        await settled(s.host);
        assert.equal(heard(s.host, afterVisit.id).length, 0);
        assert.equal(heard(s.host, first[C].id).length, 0);
        return hostVisits;
      },
    );
    const notices = (view: OnlineView) =>
      announcements(view.messages).filter((n) => n.text.includes(NOTICE));
    /** Every open connection but the one that blocked the Storyteller. */
    const unblocked = () => everyone().filter((client) => client !== s.p12);

    await step(
      'an announcement reaches every connection but one that blocked them',
      async () => {
        // ---- An announcement -----------------------------------------------------------
        // To three locked houses, two open ones and the Square at once: a game
        // message from the Storyteller to everyone, outside every conversation.
        const before = s.host.frames.length;
        await ok(s.host, {
          action: 'chat',
          to: 'all',
          text: `${NOTICE} two minutes left`,
          messageId: randomUUID(),
        });
        await Promise.all(
          unblocked().map((client) =>
            when(
              client,
              (_, view) => notices(view).length === 1,
              'the announcement reaches every seat',
            ),
          ),
        );
        // An announcement does not pass a block: the player who blocked the
        // Storyteller's account gets none of that account's messages.
        await settled(s.p12);
        assert.equal(notices(s.p12.latest()).length, 0);
        assert.deepEqual(s.p12.latest().blockedChatSenders, ['host']);
        for (const client of unblocked()) {
          const [note] = notices(client.latest());
          assert.equal(note.text, `${NOTICE} two minutes left`);
          // It came as the Storyteller's message to all, in no conversation.
          const message = client
            .latest()
            .messages.find((m) => m.id === note.id);
          assert.deepEqual(
            [message!.from, message!.to, message!.kind],
            ['host', 'all', 'chat'],
          );
          assert.ok(
            !client.frames.some(
              (f) => f.type === 'text' && f.message.text.includes(NOTICE),
            ),
          );
        }
        assert.ok(
          !(await squareHistory('p16')).some((m) => m.text.includes(NOTICE)),
        );
        assert.equal(
          (await t.db
            .prepare(
              'SELECT COUNT(*) AS n FROM square_messages WHERE text LIKE ?',
            )
            .bind(`%${NOTICE}%`)
            .first())!.n,
          0,
        );
        // Nobody moved for it, and the houses talk on without the Storyteller.
        for (const [id, seats] of Object.entries(groups))
          assert.deepEqual(
            occupants(s.host.latest().online, id),
            [...seats].sort(),
          );
        const unheard = await said(s.p4, house('after the announcement'));
        await hears(s.p5, unheard.id);
        await settled(s.host);
        assert.ok(
          !s.host.frames
            .slice(before)
            .some((f) => f.type === 'text' && f.channel !== 'square'),
          'the announcement brought the Storyteller nothing from a house',
        );
      },
    );

    await step('a player cannot make an announcement', async () => {
      // A player cannot make one: their message "to all" reaches the
      // Storyteller alone, under their own name.
      await ok(s.p16, { action: 'chat', to: 'all', text: `${NOTICE} forged` });
      await when(
        s.host,
        (_, view) => view.messages.some((m) => m.text === `${NOTICE} forged`),
        'the Storyteller gets the player’s message',
      );
      await settled(...everyone());
      for (const [seat, client] of live()) {
        const got = client
          .latest()
          .messages.filter((m) => m.text === `${NOTICE} forged`);
        assert.equal(
          got.length,
          Number(seat === 'host' || seat === 'p16'),
          seat,
        );
        if (got.length)
          assert.deepEqual([got[0].from, got[0].to], ['p16', 'host']);
        assert.equal(notices(client.latest()).length, Number(seat !== 'p12'));
      }
    });

    const controls = await step(
      'a forged or stale control is refused',
      async () => {
        // ---- Forged and stale controls ---------------------------------------------------
        // A player in the Square, an owner inside their house and a guest, over
        // the socket and over HTTP, run no control. Nothing changes.
        const arranged = JSON.stringify(s.host.latest().online.directory);
        const controls = [
          { action: 'recallToSquare' },
          { action: 'reopenHouses' },
          { action: 'closeHouse', house: A },
          { action: 'restrictChat', player: 'p20' },
          { action: 'unrestrictChat', player: 'p20' },
          { action: 'muteVoice', player: 'p20' },
          { action: 'unmuteVoice', player: 'p20' },
          { action: 'muteEveryone' },
          { action: 'unmuteEveryone' },
        ];
        for (const seat of ['p16', 'p1', 'p2'])
          for (const command of controls) {
            await refused(s[seat], control(command), /Only the Storyteller/);
            const http = await t.act(tokens[seat], control(command));
            assert.equal(http.status, 400, JSON.stringify(http.data));
            assert.match(http.data.error, /Only the Storyteller/);
          }
        // The Storyteller's own control must name the game in progress.
        for (const command of controls)
          for (const transcript of [undefined, 'an-earlier-game'])
            await refused(
              s.host,
              { ...command, transcript },
              /belongs to an earlier game/,
            );
        await settled(...everyone());
        assert.equal(
          JSON.stringify(s.host.latest().online.directory),
          arranged,
        );
        assert.equal(s.host.latest().online.control!.restricted.length, 0);
        assert.deepEqual(s.host.latest().online.voice!.control!.muted, []);
        return controls;
      },
    );

    await step(
      'without a voice service the mutes work and nothing waits for voice',
      async () => {
        /** A request for a place in voice, as a client sends it. */
        async function askVoice(client: Client, channel: string) {
          const id = randomUUID();
          client.socket.send(
            JSON.stringify({ type: 'voice', id, transcript: T, channel }),
          );
          return client.next((f) => f.type === 'voice' && f.id === id, 'voice');
        }
        const asked = await Promise.all([
          ...['host', 'p16', 'p20'].map((seat) => askVoice(s[seat], 'square')),
          ...['p1', 'p2'].map((seat) => askVoice(s[seat], 'house:' + A)),
          askVoice(s.host, 'broadcast'),
        ]);
        for (const answer of asked) {
          assert.equal(answer.ok, false);
          assert.match(answer.error, /You can still write/);
          assert.equal('pass' in answer, false);
        }
        const speaks = (seat: string) => s[seat].latest().online.voice!.speak;
        await ok(s.host, control({ action: 'muteVoice', player: 'p3' }));
        await when(s.p3, (o) => o.voice?.speak === false, 'Player 3 is muted');
        await when(
          s.host,
          (o) => o.voice!.control!.muted.length === 1,
          'the Storyteller sees the mute',
        );
        await settled(...everyone());
        for (const [seat, client] of live()) {
          const { voice } = client.latest().online;
          assert.equal(voice!.speak, seat !== 'p3', seat);
          assert.equal('control' in voice!, seat === 'host', seat);
          assert.deepEqual(voice!.here, [], seat);
        }
        // A voice mute is no chat restriction: Player 3 still writes.
        const written = await said(s.p3, house('muted aloud, not in writing'));
        await hears(s.p1, written.id);
        await ok(s.host, control({ action: 'muteEveryone' }));
        await when(s.p20, (o) => o.voice?.speak === false, 'everyone is muted');
        assert.equal(speaks('host'), true);
        await ok(s.host, control({ action: 'unmuteEveryone' }));
        await when(s.p20, (o) => o.voice?.speak === true, 'everyone may speak');
        // The one alone stays muted, on a new connection too.
        drop(s.p3);
        s.p3 = await connect(game.code, tokens.p3);
        assert.equal(speaks('p3'), false);
        await ok(s.p3, {
          action: 'returnToHouse',
          was: s.p3.latest().online.reservation!.session,
        });
        await inside(s.p3, A);
        assert.equal(speaks('p3'), false);
      },
    );

    await step(
      'a restricted player reads and cannot write anywhere',
      async () => {
        // ---- A restricted player ---------------------------------------------------------
        // Player 2, inside a locked house, reads on and writes nowhere: not after
        // moving, in another tab or on a new connection.
        await ok(s.host, control({ action: 'restrictChat', player: 'p2' }));
        await when(s.p2, (o) => o.restricted, 'Player 2 is told');
        await when(
          s.host,
          (o) => o.control!.restricted.length === 1,
          'the Storyteller sees the restriction',
        );
        assert.deepEqual(s.host.latest().online.control!.restricted, [
          { id: 'p2', name: 'Player 2' },
        ]);
        await settled(...everyone());
        for (const [seat, client] of live()) {
          const online = client.latest().online;
          assert.equal(online.restricted, seat === 'p2', seat);
          assert.equal('control' in online, seat === 'host', seat);
        }
        await unsaid(
          s.p2,
          house('restricted in the house'),
          {},
          /cannot speak/,
        );
        const stillRead = await said(s.p1, house('Player 2 still reads'));
        await hears(s.p2, stillRead.id);
        // Moving: the Square, another house, a house of their own.
        await leave(s.p2);
        await unsaid(
          s.p2,
          square('restricted in the Square'),
          { channel: 'square' },
          /cannot speak/,
        );
        const publicRead = await said(
          s.p16,
          square('Player 2 reads the Square'),
          {
            channel: 'square',
          },
        );
        await hears(s.p2, publicRead.id);
        assert.ok(
          (await squareHistory('p2')).some((m) => m.id === publicRead.id),
          'a restricted seat still reads the history',
        );
        await enter(s.p2, C);
        await unsaid(
          s.p2,
          house('restricted in an open house'),
          {},
          /cannot speak/,
        );
        await openHouse('p2');
        await unsaid(
          s.p2,
          house('restricted in my own house'),
          {},
          /cannot speak/,
        );
        await leave(s.p2);
        // Another tab of the same seat, in the Square and in a house of its own.
        const tab = await connect(game.code, tokens.p2);
        assert.equal(tab.latest().online.restricted, true);
        await unsaid(
          tab,
          square('from another tab'),
          { channel: 'square' },
          /cannot speak/,
        );
        await enter(tab, C);
        await unsaid(
          tab,
          house('from another tab, in a house'),
          {},
          /cannot speak/,
        );
        // A new connection after both are gone: the place is held, then taken up.
        const lostTab = tab.session;
        drop(s.p2);
        drop(tab);
        await when(
          s.p7,
          (o) =>
            houseIn(o, C)!.occupants.find((x) => x.id === 'p2')?.connected ===
            false,
          'Player 2 is shown disconnected',
        );
        s.p2 = await connect(game.code, tokens.p2);
        assert.equal(s.p2.latest().online.restricted, true);
        await ok(s.p2, { action: 'returnToHouse', was: lostTab });
        await inside(s.p2, C);
        await unsaid(s.p2, house('after reconnecting'), {}, /cannot speak/);
        const heardAgain = await said(s.p7, house('Player 2 reads again'));
        await hears(s.p2, heardAgain.id);
        await leave(s.p2);
        await unsaid(
          s.p2,
          square('after reconnecting, in the Square'),
          { channel: 'square' },
          /cannot speak/,
        );
      },
    );

    await step(
      'a restricted player can still write to the Storyteller',
      async () => {
        // A word with the Storyteller is not ordinary chat: it still goes.
        await ok(s.p2, {
          action: 'chat',
          to: 'host',
          text: 'May I speak again?',
        });
        await when(
          s.host,
          (_, view) =>
            view.messages.some((m) => m.text === 'May I speak again?'),
          'the restricted player reaches the Storyteller',
        );
      },
    );

    await step(
      'lifting a restriction works at once, also for a player who blocked them',
      async () => {
        // Lifted, the player writes at once. Two more stay restricted for later.
        await ok(s.host, control({ action: 'unrestrictChat', player: 'p2' }));
        await when(s.p2, (o) => !o.restricted, 'the restriction is lifted');
        await said(s.p2, square('thank you'), { channel: 'square' });
        // A block between a player and the Storyteller changes no control: the
        // player who blocked the Storyteller is restricted and restored the same.
        await ok(s.host, control({ action: 'restrictChat', player: 'p12' }));
        await when(
          s.p12,
          (o) => o.restricted,
          'the blocking player is restricted',
        );
        await unsaid(
          s.p12,
          square('restricted all the same'),
          { channel: 'square' },
          /cannot speak/,
        );
        await ok(s.host, control({ action: 'unrestrictChat', player: 'p12' }));
        await when(s.p12, (o) => !o.restricted, 'and restored');
        await ok(s.host, control({ action: 'restrictChat', player: 'p19' }));
        await ok(s.host, control({ action: 'restrictChat', player: 'p20' }));
        await when(s.p20, (o) => o.restricted, 'Player 20 is restricted');
      },
    );

    const {
      oldInvitation,
      oldKnock,
      lostVisit,
      lastWords,
      closedVisit,
      phaseBefore,
    } = await step(
      'closing one house leaves the others as they were',
      async () => {
        // ---- A lost connection, then one house closed --------------------------------------
        // Player 10's locked house: Player 11 inside with a lost connection,
        // Player 12 invited and not answering, Player 13 knocking.
        await ok(s.p10, { action: 'inviteToHouse', players: ['p12'] });
        await ok(s.p13, { action: 'knockAtHouse', house: D });
        const waiting = await when(
          s.p12,
          (o) => o.directory!.invitations.some((i) => i.house === D),
          'Player 12 is invited',
        );
        const oldInvitation = waiting.online.directory!.invitations[0].id;
        const oldKnock = (
          await when(
            s.p10,
            (o) => o.directory!.knocks.length === 1,
            'the knock waits',
          )
        ).online.directory!.knocks[0].id;
        const lostVisit = s.p11.latest().online.visit;
        drop(s.p11);
        await when(
          s.p10,
          (o) =>
            houseIn(o, D)!.occupants.find((x) => x.id === 'p11')?.connected ===
            false,
          'Player 11 is shown disconnected',
        );
        const lastWords = await said(s.p10, house('to an empty room'));
        const others = (online: Online) =>
          JSON.stringify(online.directory!.houses.filter((h) => h.id !== D));
        const untouched = others(s.host.latest().online);
        const closedVisit = s.p10.latest().online.visit;
        const phaseBefore = await t.view(tokens.host);
        await ok(s.host, control({ action: 'closeHouse', house: D }));
        await all(
          (o) => !houseIn(o, D),
          'the closed house is gone from every directory',
        );
        // Its people are in the Square; every other house is as it was.
        const afterClosure = s.host.latest().online;
        assert.equal(others(afterClosure), untouched);
        for (const seat of ['p10', 'p11', 'p12', 'p13'])
          assert.ok(inSquare(afterClosure).includes(seat), seat);
        for (const [seat, client] of live())
          assert.equal(
            client.latest().online.directory!.closed?.id,
            seat === 'p10' ? 'p10' : undefined,
            `${seat} is told only if the house was theirs to be in`,
          );
        // The other groups talk on.
        const stillTalking = await said(s.p4, house('our house is still open'));
        await hears(s.p5, stillTalking.id);
        return {
          oldInvitation,
          oldKnock,
          lostVisit,
          lastWords,
          closedVisit,
          phaseBefore,
        };
      },
    );

    await step('nothing old opens a closed house again', async () => {
      // Nothing old opens it again: the invitation, the knock, the held place
      // on a new connection, the door, a message in the closed visit's name.
      await refused(
        s.p12,
        { action: 'answerInvite', request: oldInvitation, accept: true },
        /no longer open/,
      );
      await refused(
        s.p10,
        { action: 'answerKnock', request: oldKnock, accept: true },
        /Only the owner, inside the house/,
      );
      s.p11 = await connect(game.code, tokens.p11);
      assert.equal(s.p11.latest().online.reservation, undefined);
      assert.equal(s.p11.latest().online.directory!.closed?.id, 'p10');
      await refused(
        s.p11,
        { action: 'returnToHouse', was: lostVisit!.session },
        /no longer held/,
      );
      await refused(s.p11, { action: 'enterHouse', house: D }, /has closed/);
      await unsaid(
        s.p10,
        house('into the closed house'),
        { channel: 'house:' + D, visit: closedVisit!.id },
        /not in that conversation|cannot speak/,
      );
      await refused(
        s.host,
        control({ action: 'closeHouse', house: D }),
        /closed/,
      );
    });

    await step('its owner can open another', async () => {
      // The owner opens a house again as any player can: another one, blank.
      const D2 = await openHouse('p10');
      assert.notEqual(D2, D);
      assert.equal(s.p10.latest().online.directory!.closed, undefined);
      await invite('p10', ['p11'], D2);
      const fresh = await said(s.p10, house('in the new house'));
      await hears(s.p11, fresh.id);
      await settled(s.p11);
      assert.deepEqual(
        s.p11.frames
          .filter((f) => f.type === 'text' && f.channel === 'house:' + D2)
          .map((f) => f.message.id),
        [fresh.id],
        'the later house holds nothing from the closed one',
      );
      assert.equal(heard(s.p11, lastWords.id).length, 0);
    });

    const { staleInvitation, staleKnock, heldSession, oldVisits } = await step(
      'a recall brings everyone to the Village Square',
      async () => {
        // ---- The recall ------------------------------------------------------------------
        // With the Storyteller inside a house, an invitation and a knock waiting
        // and a place held for a lost connection.
        hostVisits.add((await enter(s.host, B))!.id);
        await ok(s.p1, { action: 'inviteToHouse', players: ['p16'] });
        await ok(s.p17, { action: 'knockAtHouse', house: B });
        const invited = await when(
          s.p16,
          (o) => o.directory!.invitations.some((i) => i.house === A),
          'Player 16 is invited',
        );
        const staleInvitation = invited.online.directory!.invitations[0].id;
        const staleKnock = (
          await when(
            s.p4,
            (o) => o.directory!.knocks.length === 1,
            'the knock waits',
          )
        ).online.directory!.knocks[0].id;
        const heldSession = s.p8.session;
        drop(s.p8);
        await when(
          s.p7,
          (o) =>
            houseIn(o, C)!.occupants.find((x) => x.id === 'p8')?.connected ===
            false,
          'Player 8 is shown disconnected',
        );
        // Every visit there is, the one of the lost connection included.
        const oldVisits = Object.fromEntries(
          Object.entries(s)
            .filter(([, client]) => client.latest().online.visit)
            .map(([seat, client]) => [seat, client.latest().online.visit]),
        );
        const lastSaid = await said(s.p1, house('just before the recall'));
        await hears(s.p3, lastSaid.id);
        const clock = await t.view(tokens.host);
        await ok(s.host, control({ action: 'recallToSquare' }));
        await all(
          (o) =>
            o.directory!.recalled === true && o.directory!.houses.length === 0,
          'every seat sees the recall',
        );
        // Everyone is in the Square, the Storyteller too; the phase and its
        // timer did not move.
        const recalled = await t.view(tokens.host);
        assert.equal(recalled.phase, 'discovery');
        assert.deepEqual(
          [recalled.phase, recalled.day, recalled.night, recalled.deadline],
          [clock.phase, clock.day, clock.night, clock.deadline],
        );
        assert.equal(phaseBefore.deadline, clock.deadline);
        for (const client of everyone()) {
          const online = client.latest().online;
          assert.equal(online.place, 'square');
          assert.equal(online.visit, null);
          assert.equal(online.reservation, undefined);
          assert.equal(inSquare(online).length, 21);
          assert.deepEqual(online.directory!.invitations, []);
          assert.deepEqual(online.directory!.knocks, []);
        }
        return { staleInvitation, staleKnock, heldSession, oldVisits };
      },
    );

    await step('no house opens during a recall', async () => {
      // While it lasts no house is opened, entered or returned to, no old
      // invitation or knock is answered, and no old visit speaks or hears.
      const RECALLED = /called everyone to the Village Square/;
      await refused(s.p1, { action: 'enterOwnHouse' }, RECALLED);
      await refused(s.p18, { action: 'enterOwnHouse' }, RECALLED);
      await refused(s.p9, { action: 'enterHouse', house: C }, RECALLED);
      await refused(s.host, { action: 'enterHouse', house: C }, RECALLED);
      await refused(
        s.p16,
        { action: 'answerInvite', request: staleInvitation, accept: true },
        RECALLED,
      );
      await refused(
        s.p4,
        { action: 'answerKnock', request: staleKnock, accept: true },
        RECALLED,
      );
      s.p8 = await connect(game.code, tokens.p8);
      assert.equal(s.p8.latest().online.reservation, undefined);
      await refused(
        s.p8,
        { action: 'returnToHouse', was: heldSession },
        RECALLED,
      );
      for (const [seat, visit] of Object.entries(oldVisits))
        await unsaid(
          s[seat],
          house(`${seat} into a house that is gone`),
          { channel: 'house:' + visit!.house, visit: visit!.id },
          /not in that conversation|cannot speak/,
        );
      // The Square is everyone's conversation again.
      const together = await said(s.p1, square('all here'), {
        channel: 'square',
      });
      for (const seat of ['host', 'p3', 'p8', 'p11', 'p15', 'p20'])
        await hears(s[seat], together.id);
    });

    const A2 = await step(
      'reopening the houses brings nothing back',
      async () => {
        // Opening the houses brings nothing back.
        await ok(s.host, control({ action: 'reopenHouses' }));
        await all((o) => !o.directory!.recalled, 'the houses are open again');
        await refused(
          s.p16,
          { action: 'answerInvite', request: staleInvitation, accept: true },
          /no longer open/,
        );
        await refused(
          s.p8,
          { action: 'returnToHouse', was: heldSession },
          /no longer held/,
        );
        await refused(s.p9, { action: 'enterHouse', house: C }, /has closed/);
        const A2 = await openHouse('p1', true);
        assert.notEqual(A2, A);
        await enter(s.p3, A2);
        const afterRecall = await said(
          s.p1,
          house('a new house after the recall'),
        );
        await hears(s.p3, afterRecall.id);
        await settled(s.p3);
        assert.deepEqual(
          s.p3.frames
            .filter((f) => f.type === 'text' && f.channel === 'house:' + A2)
            .map((f) => f.message.id),
          [afterRecall.id],
          'a house opened after the recall starts blank',
        );
        return A2;
      },
    );

    // ---- Nothing said in a house is anywhere else ---------------------------------------
    async function nothingKept(when_: string, transcript = T) {
      await settled(...everyone());
      // Seats whose conversation is the Village Square read all of it.
      for (const seat of ['host', 'p16', 'p20'])
        assert.ok(
          !(await squareHistory(seat, transcript)).some((m) =>
            m.text.includes(SECRET),
          ),
          `the Square holds no house text ${when_}`,
        );
      for (const client of connections)
        for (const frame of client.frames) {
          if (frame.type === 'view')
            assert.equal(
              JSON.stringify(frame).includes(SECRET),
              false,
              `no view holds house text ${when_}`,
            );
          // A house message reached a connection only on a visit of its own.
          if (frame.type === 'text' && frame.channel !== 'square')
            assert.ok(
              client.frames.some(
                (f) =>
                  f.type === 'view' &&
                  f.data.online?.visit?.id === frame.message.visit &&
                  f.data.online!.visit!.session === client.session,
              ),
              `a house message without a visit ${when_}`,
            );
        }
      assert.deepEqual(await d1Holding(SECRET), [], `D1 ${when_}`);
      assert.equal(
        objectsHold(storage, SECRET),
        false,
        `table storage ${when_}`,
      );
    }

    await step('nothing said in a house is kept', async () => {
      await nothingKept('after the closure and the recall');
      // The Storyteller heard houses only while listed inside them.
      for (const frame of s.host.frames)
        if (frame.type === 'text' && frame.channel !== 'square')
          assert.ok(hostVisits.has(frame.message.visit));
    });

    await step('a Storyteller who reconnects keeps the controls', async () => {
      // ---- The Storyteller's reconnect ------------------------------------------------------
      // A new connection has the controls and the list of restricted players;
      // HTTP, with no connection at all, does too.
      drop(s.host);
      s.host = await connect(game.code, tokens.host);
      assert.deepEqual(
        s.host
          .latest()
          .online.control!.restricted.map((p) => p.id)
          .sort(),
        ['p19', 'p20'],
      );
      await ok(s.host, control({ action: 'closeHouse', house: A2 }));
      await all((o) => !houseIn(o, A2), 'the new connection closed a house');
      const overHttp = await t.act(
        tokens.host,
        control({ action: 'recallToSquare' }),
      );
      assert.equal(overHttp.status, 200, JSON.stringify(overHttp.data));
      await all((o) => o.directory!.recalled === true, 'recalled over HTTP');
    });
    let state: GameView;

    await step(
      'restrictions last through the day and a restricted player votes',
      async () => {
        // ---- A vote, Night and dawn -------------------------------------------------------
        // Discovery ends with the recall still on: the next one opens freely.
        await hostAct({ action: 'advance' });
        await hostAct({ action: 'advance' });
        assert.equal((await t.view(tokens.host)).phase, 'nomination');
        for (const action of ['recallToSquare', 'reopenHouses', 'closeHouse'])
          await refused(
            s.host,
            control({ action, house: A2 }),
            /only during Discovery/,
          );
        // By day the restricted seats read the Square and write nothing in it.
        await when(s.p19, (o, view) => view.phase === 'nomination', 'the day');
        await unsaid(
          s.p19,
          square('restricted by day'),
          { channel: 'square' },
          /cannot speak/,
        );
        // A restricted player still votes.
        await ok(s.p16, { action: 'nominate', target: 'p17' });
        await hostAct({ action: 'advance' });
        await when(s.p19, (_, view) => view.phase === 'voting', 'voting opens');
        await ok(s.p19, { action: 'vote', yes: true });
        await ok(s.p20, { action: 'vote', yes: false });
        state = await hostAct({ action: 'advance' });
        while (state.phase !== 'dayReview')
          state = await hostAct({ action: 'advance' });
        state = await hostAct({ action: 'finishDay' });
        assert.equal(state.phase, 'night');
        await all(
          (_, view) => view.phase === 'night',
          'night falls for everyone',
        );
      },
    );

    await step('restrictions last through the night', async () => {
      // At night nobody speaks, the Storyteller still announces, and a
      // restricted player still makes their night choice.
      for (const seat of ['p1', 'p19', 'host'])
        await unsaid(s[seat], square('at night'), { channel: 'square' });
      await ok(s.host, {
        action: 'chat',
        to: 'all',
        text: `${NOTICE} the night is long`,
        messageId: randomUUID(),
      });
      await Promise.all(
        unblocked().map((client) =>
          when(
            client,
            (_, view) => notices(view).length === 2,
            'the night announcement reaches every seat',
          ),
        ),
      );
      await ok(s.host, control({ action: 'restrictChat', player: 'p18' }));
      await ok(s.host, control({ action: 'unrestrictChat', player: 'p18' }));
      const choosers = ['p19', 'p20'].filter(
        (seat) => s[seat].latest().nightChoice,
      );
      assert.ok(
        choosers.length,
        'a restricted seat has a night choice to make',
      );
      for (const seat of choosers) {
        const choice = s[seat].latest().nightChoice;
        await ok(s[seat], {
          action: 'nightChoice',
          task: choice!.task,
          round: choice!.round,
          target: 'p1',
        });
      }
    });

    await step('the next Discovery starts with open houses', async () => {
      // The night's tasks are passed over, and the table wakes.
      await closeNightChoices(
        () => t.view(tokens.host),
        (sql) => t.db.batch([t.db.prepare(sql)]),
      );
      for (let i = 0; i < 40; i++) {
        const r = await t.act(tokens.host, {
          action: 'nightSkip',
          version: (await t.view(tokens.host)).version,
        });
        if (r.status !== 200) {
          assert.match(r.data.error, /All night tasks are complete/);
          break;
        }
      }
      state = await hostAct({ action: 'dawn' });
      assert.equal(state.phase, 'discovery');
      await all(
        (o, view) => view.phase === 'discovery' && !!o.directory,
        'dawn for everyone',
      );
      // The new Discovery has its houses open and no trace of the old ones;
      // the restrictions of the game are still on.
      for (const client of everyone()) {
        const online = client.latest().online;
        assert.equal(online.directory!.recalled, undefined);
        assert.deepEqual(online.directory!.houses, []);
        assert.equal(online.directory!.closed, undefined);
      }
      const E2 = await openHouse('p19', true);
      await enter(s.p15, E2);
      await unsaid(
        s.p19,
        house('restricted on the second day'),
        {},
        /cannot speak/,
      );
      const day2 = await said(s.p15, house('a new day'));
      await hears(s.p19, day2.id);
      assert.deepEqual(
        s.host
          .latest()
          .online.control!.restricted.map((p) => p.id)
          .sort(),
        ['p19', 'p20'],
      );
    });

    const recap = await step('the recap keeps the announcements', async () => {
      // ---- The recap ---------------------------------------------------------------------
      const ended = await hostAct({ action: 'end', winner: 'good' });
      const recap = ended.recaps.at(-1);
      assert.equal(recap!.square, T);
      assert.equal(JSON.stringify(ended).includes(SECRET), false);
      for (const word of ['restricted', 'recalled', '"voice"', 'muted'])
        assert.equal(JSON.stringify(recap).includes(word), false, word);
      // The announcements are game messages, kept with the game's other ones.
      assert.equal(
        recap!.messages!.filter(
          (m) => m.text.includes(NOTICE) && m.to === 'all',
        ).length,
        2,
      );
      await nothingKept('after the game ended');
      assert.equal(logs.includes(SECRET), false);
      return recap;
    });

    await step('the next game starts without the restrictions', async () => {
      // The next game at the table starts without the restrictions, and a
      // control left over from this one does nothing there.
      const lobby = await hostAct({ action: 'returnLobby', recap: recap!.id });
      assert.notEqual(lobby.online!.transcript, T);
      assert.deepEqual(lobby.online!.control, { restricted: [] });
      await when(
        s.p19,
        (o) => o.transcript === lobby.online!.transcript,
        'the next lobby',
      );
      assert.equal(s.p19.latest().online.restricted, false);
      assert.deepEqual(lobby.online!.voice!.control!.muted, []);
      assert.equal(s.p3.latest().online.voice!.speak, true);
      await said(s.p19, square('a new game'), { channel: 'square' });
      for (const command of controls)
        await refused(s.host, control(command), /belongs to an earlier game/);
      assert.deepEqual((await t.view(tokens.host)).online!.control, {
        restricted: [],
      });
      await nothingKept('in the next lobby', lobby.online!.transcript);
    });
  } finally {
    await t.stop();
    fs.rmSync(storage, { recursive: true, force: true });
  }
});
