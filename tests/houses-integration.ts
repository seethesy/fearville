// Discovery houses against a local Worker, over real table sockets at a
// table of 20: the directory every seat is pushed, moves that belong to
// one connection, invitations, knocks, blocks, removal, succession, the
// Storyteller's visible entry, requests the table's alarm expires, the
// place held for 30 seconds after a lost connection, and what leaving
// Discovery clears.
import test from 'node:test';
import { steps } from './cases.ts';
import type { Command } from './api.ts';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { newGame, newOnline, newPlayer } from '../lib/game/types.ts';
import {
  startOnlineWorker,
  type Client,
  type OnlineView,
} from './online-harness.ts';

const t = await startOnlineWorker('houses-test');

/** Wait until the newest view a connection holds satisfies `predicate`. */
type Online = OnlineView['online'];
type Test = (online: Online, view: OnlineView) => boolean | undefined;
async function when(client: Client, predicate: Test, what: string) {
  const deadline = Date.now() + 45_000;
  for (;;) {
    const view = client.latest();
    if (view && predicate(view.online, view)) return view;
    if (Date.now() > deadline) throw Error(`No view arrived where ${what}.`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
const directory = (client: Client) => client.latest().online.directory;
/** The house a seat owns, in a view's `online` field. */
const owned = (online: Online, owner: string) =>
  online.directory!.houses.find((h) => h.owner.id === owner)!;
const house = (client: Client, owner: string) =>
  owned(client.latest().online, owner);
const names = (entry: { occupants: { id: string }[] }) =>
  entry.occupants.map((o) => o.id);
/** An action that must succeed. */
async function ok(client: Client, command: Command) {
  const ack = await client.act(command);
  assert.equal(ack.ok, true, `${command.action}: ${ack.error}`);
  return ack;
}
/** An action that must be refused, for a reason like `pattern`. */
async function refused(client: Client, command: Command, pattern: RegExp) {
  const ack = await client.act(command);
  assert.equal(ack.ok, false, `${command.action} was accepted`);
  assert.match(ack.error, pattern);
  return ack;
}

void test('Houses during Discovery', async (context) => {
  const step = steps(context);
  try {
    const game = newGame('486120', 'Storyteller');
    game.online = newOnline();
    game.script = 'horrors';
    game.gameStartedAt = 1;
    game.night = game.day = 1;
    game.players = Array.from({ length: 20 }, (_, i) => ({
      ...newPlayer(`Player ${i + 1}`, i + 1),
      id: `p${i + 1}`,
      role: i === 19 ? 'monster' : 'watchman',
      shown: i === 19 ? 'monster' : 'watchman',
    }));
    game.phase = 'discovery';
    game.remaining = 900;
    game.deadline = Date.now() + 900_000;
    const tokens = await t.seed(game);

    // Player 2's account has blocked Player 1's.
    const accounts: Record<string, string> = {};
    for (const seat of ['p1', 'p2']) {
      accounts[seat] = (await t.account(seat)).id;
      await t.db
        .prepare(
          'INSERT INTO account_seats(id,account,code,player,host) VALUES (?,?,?,?,0)',
        )
        .bind(randomUUID(), accounts[seat], game.code, seat)
        .run();
    }
    await t.db
      .prepare(
        "INSERT INTO friendships(requester,addressee,status,created,updated) VALUES (?,?,'blocked',0,0)",
      )
      .bind(accounts.p2, accounts.p1)
      .run();

    const s: Record<string, Client> = {};
    for (const seat of ['host', ...game.players.map((p) => p.id)])
      s[seat] = await t.connect(game.code, tokens[seat]);
    const everyone = Object.values(s);
    /** Every connection holds a view that satisfies `predicate`. */
    const all = (predicate: Test, what: string) =>
      Promise.all(everyone.map((client) => when(client, predicate, what)));

    await step(
      'Discovery starts with everyone in the Village Square',
      async () => {
        // Discovery starts with the whole table in the Village Square.
        for (const client of everyone) {
          assert.equal(client.latest().online.place, 'square');
          assert.equal(directory(client)!.square.length, 21);
          assert.deepEqual(directory(client)!.houses, []);
        }
      },
    );

    await step('a move needs a connection', async () => {
      // A move belongs to a connection. Over HTTP there is none, whatever the
      // request claims about itself.
      for (const command of [
        { action: 'enterOwnHouse' },
        { action: 'enterOwnHouse', comms: { session: s.p1.session } },
      ]) {
        const http = await t.act(tokens.p1, command);
        assert.equal(http.status, 400, JSON.stringify(http.data));
        assert.match(http.data.error, /Reconnect/);
      }
      assert.deepEqual((await t.view(tokens.p1)).online!.directory!.houses, []);
    });

    const first = await step(
      'a player opens a house, locked and named after them',
      async () => {
        // Player 1 opens a house. It starts locked, is named after its owner,
        // and every seat's directory shows it.
        await ok(s.p1, { action: 'enterOwnHouse' });
        await all(
          (o) => o.directory!.houses.length === 1,
          'the house is listed',
        );
        const first = house(s.p9, 'p1');
        assert.equal(first.name, 'Player 1’s house');
        assert.equal(first.locked, true);
        assert.deepEqual(names(first), ['p1']);
        assert.equal(first.door, 'knock');
        assert.equal(house(s.host, 'p1').door, 'enter');
        const mine = s.p1.latest().online;
        assert.equal(mine.place, 'house');
        assert.equal(mine.visit!.session, s.p1.session);
        assert.equal(mine.visit!.house, first.id);
        return first;
      },
    );

    await step("the owner's other tab holds no door", async () => {
      // The seat's second tab is told about the visit, which is not its own.
      const tab = await t.connect(game.code, tokens.p1);
      assert.equal(tab.latest().online.visit!.session, s.p1.session);
      assert.notEqual(tab.session, s.p1.session);
      // It holds no door: the owner's rights are the visit's connection's.
      await refused(
        tab,
        { action: 'lockHouse', locked: false },
        /Only the owner/,
      );
      tab.close();
    });

    await step('a locked door stops a walk-in', async () => {
      // A locked door stops a walk-in, and the mover stays where they were.
      await refused(s.p9, { action: 'enterHouse', house: first.id }, /locked/);
      assert.equal(s.p9.latest().online.place, 'square');
    });

    const invitation = await step(
      'invitations reach only the invited and never pass a block',
      async () => {
        // Invitations: the blocked pair gets none, in either direction, alone or
        // among others; the rest see who asks, where to and who is inside.
        await refused(
          s.p1,
          { action: 'inviteToHouse', players: ['p2'] },
          /cannot be sent/,
        );
        await ok(s.p1, {
          action: 'inviteToHouse',
          players: ['p2', 'p3', 'p4'],
        });
        const invited = await when(
          s.p3,
          (o) => o.directory!.invitations.length === 1,
          'Player 3 is invited',
        );
        const invitation = invited.online.directory!.invitations[0];
        assert.deepEqual(invitation.from, { id: 'p1', name: 'Player 1' });
        assert.equal(invitation.house, first.id);
        assert.deepEqual(names(house(s.p3, 'p1')), ['p1']);
        await when(
          s.p4,
          (o) => o.directory!.invitations.length === 1,
          'invited',
        );
        // Nobody was moved, and nobody else sees the requests.
        assert.equal(s.p3.latest().online.place, 'square');
        assert.deepEqual(
          (await t.view(tokens.p2)).online!.directory!.invitations,
          [],
        );
        assert.deepEqual(
          (await t.view(tokens.p5)).online!.directory!.invitations,
          [],
        );
        await refused(
          s.p2,
          { action: 'knockAtHouse', house: first.id },
          /cannot knock/,
        );
        return invitation;
      },
    );

    await step('one invited player accepts and one declines', async () => {
      // One accepts and is inside, on the connection that answered; one
      // declines and stays; an answer over HTTP moves nobody.
      const viaHttp = await t.act(tokens.p3, {
        action: 'answerInvite',
        request: invitation.id,
        accept: true,
      });
      assert.equal(viaHttp.status, 400, JSON.stringify(viaHttp.data));
      await ok(s.p3, {
        action: 'answerInvite',
        request: invitation.id,
        accept: true,
      });
      await ok(s.p4, {
        action: 'answerInvite',
        request: directory(s.p4)!.invitations[0].id,
        accept: false,
      });
      await all(
        (o) => o.directory!.houses[0].occupants.length === 2,
        'Player 3 is inside',
      );
      assert.equal(s.p3.latest().online.visit!.session, s.p3.session);
      assert.equal(s.p4.latest().online.place, 'square');
      // The same answer again finds nothing to answer.
      await refused(
        s.p3,
        { action: 'answerInvite', request: invitation.id, accept: true },
        /no longer open/,
      );
    });

    await step(
      'a knock reaches the owner alone and two approvals admit one visit',
      async () => {
        // A knock reaches the owner alone; an approval admits the knocker on the
        // connection that knocked.
        await ok(s.p5, { action: 'knockAtHouse', house: first.id });
        const asked = await when(
          s.p1,
          (o) => o.directory!.knocks.length === 1,
          'the owner sees the knock',
        );
        assert.deepEqual(asked.online.directory!.knocks[0].from, {
          id: 'p5',
          name: 'Player 5',
        });
        assert.deepEqual(directory(s.p3)!.knocks, []);
        // The knocker's own connection is pushed its view separately from the owner's.
        await when(
          s.p5,
          (o) => owned(o, 'p1')?.door === 'knocked',
          'the knocker sees the door as knocked',
        );
        // Two approvals at once admit one visit.
        const knock = asked.online.directory!.knocks[0].id;
        const answers = await Promise.all([
          s.p1.act({ action: 'answerKnock', request: knock, accept: true }),
          s.p1.act({ action: 'answerKnock', request: knock, accept: true }),
        ]);
        assert.equal(answers.filter((a) => a.ok).length, 1);
        assert.equal(answers.length, 2);
        await all(
          (o) => o.directory!.houses[0].occupants.length === 3,
          'Player 5 is inside',
        );
        assert.equal(s.p5.latest().online.visit!.session, s.p5.session);
        assert.deepEqual(names(house(s.p20, 'p1')), ['p1', 'p3', 'p5']);
      },
    );

    await step(
      'the Storyteller enters a locked house and is listed at once',
      async () => {
        // The Storyteller enters through the lock. The change that admits them
        // is the change that lists them: every occupant's view of that version
        // already names the Storyteller inside.
        const entered = await ok(s.host, {
          action: 'enterHouse',
          house: first.id,
        });
        for (const seat of ['p1', 'p3', 'p5', 'p9']) {
          const frame = await s[seat].next(
            (f) => f.type === 'view' && f.version >= entered.version,
            'the view of the Storyteller’s arrival',
          );
          assert.equal(frame.version, entered.version);
          const seen = frame.data.online!.directory!.houses[0];
          assert.deepEqual(names(seen), ['p1', 'p3', 'p5', 'host']);
          assert.equal(seen.occupants.at(-1)!.storyteller, true);
          assert.equal(seen.locked, true);
        }
        // No view of an earlier version listed them, so there was no moment in
        // which the Storyteller was inside unseen.
        for (const frame of s.p3.frames)
          if (frame.type === 'view' && frame.version < entered.version)
            assert.equal(
              (frame.data.online!.directory?.houses ?? []).some((h) =>
                h.occupants.some((o) => o.id === 'host'),
              ),
              false,
            );
        // The Storyteller holds no door.
        for (const command of [
          { action: 'lockHouse', locked: false },
          { action: 'sendToSquare', player: 'p3' },
          { action: 'inviteToHouse', players: ['p9'] },
        ])
          await refused(s.host, command, /Only the owner/);
      },
    );

    const second = await step(
      'two players enter an open house at the same moment',
      async () => {
        // A second house, unlocked: two players move in at the same moment and
        // both arrive.
        await ok(s.p6, { action: 'enterOwnHouse' });
        await ok(s.p6, { action: 'lockHouse', locked: false });
        await when(s.p7, (o) => owned(o, 'p6')?.locked === false, 'open');
        const second = house(s.p7, 'p6');
        const together = await Promise.all([
          s.p7.act({ action: 'enterHouse', house: second.id }),
          s.p8.act({ action: 'enterHouse', house: second.id }),
        ]);
        assert.deepEqual(
          together.map((a) => a.ok),
          [true, true],
        );
        await all(
          (o) => owned(o, 'p6')?.occupants.length === 3,
          'both arrived',
        );
        return second;
      },
    );

    await step(
      'a move that races a lock ends inside or is refused',
      async () => {
        // A move racing a lock: either the mover is inside a locked house, or
        // the move was refused and the mover is still in the Square. Never both,
        // never neither.
        const race = await Promise.all([
          s.p6.act({ action: 'lockHouse', locked: true }),
          s.p9.act({ action: 'enterHouse', house: second.id }),
        ]);
        assert.equal(race[0].ok, true);
        await all((o) => owned(o, 'p6')?.locked === true, 'locked');
        const after = await t.view(tokens.p9);
        assert.equal(after.online!.place === 'house', race[1].ok);
        assert.equal(
          names(owned(after.online!, 'p6')).includes('p9'),
          race[1].ok,
        );
        if (race[1].ok) await ok(s.p9, { action: 'leaveHouse' });
      },
    );

    await step('a guest of one house is let into another', async () => {
      // Switching: a guest of one house knocks at the other and, approved while
      // still there, moves straight across. Their old house loses them first.
      await ok(s.p7, { action: 'knockAtHouse', house: first.id });
      const crossing = await when(
        s.p1,
        (o) => o.directory!.knocks.length === 1,
        'the knock from the other house',
      );
      await ok(s.p1, {
        action: 'answerKnock',
        request: crossing.online.directory!.knocks[0].id,
        accept: true,
      });
      await all(
        (o) =>
          names(owned(o, 'p1')).includes('p7') &&
          !names(owned(o, 'p6')).includes('p7'),
        'Player 7 crossed',
      );
      assert.equal(s.p7.latest().online.visit!.house, first.id);
    });

    await step(
      'a guest sent to the Square needs a new invitation',
      async () => {
        // The owner sends a guest to the Square: they are out at once and need a
        // new invitation, also once the door is unlocked.
        await ok(s.p1, { action: 'sendToSquare', player: 'p3' });
        await when(s.p3, (o) => o.place === 'square', 'Player 3 is out');
        assert.equal(house(s.p3, 'p1').door, 'barred');
        await ok(s.p1, { action: 'lockHouse', locked: false });
        await when(
          s.p3,
          (o) => o.directory!.houses[0].locked === false,
          'unlocked',
        );
        await refused(
          s.p3,
          { action: 'enterHouse', house: first.id },
          /invitation/,
        );
        // Anyone else walks in through the open door.
        await ok(s.p10, { action: 'enterHouse', house: first.id });
        await ok(s.p1, { action: 'lockHouse', locked: true });
        await refused(
          s.p3,
          { action: 'knockAtHouse', house: first.id },
          /invitation/,
        );
        await ok(s.p1, { action: 'inviteToHouse', players: ['p3'] });
        const back = await when(
          s.p3,
          (o) => o.directory!.invitations.length === 1,
          'the new invitation',
        );
        await ok(s.p3, {
          action: 'answerInvite',
          request: back.online.directory!.invitations[0].id,
          accept: true,
        });
        await all(
          (o) => o.directory!.houses[0].occupants.some((x) => x.id === 'p3'),
          'Player 3 is back',
        );
      },
    );

    const { lapsed, knockedAt } = await step(
      'a knock waits for its answer',
      async () => {
        // A request nobody answers is taken away by the table's alarm after 30
        // seconds, for both sides. It starts now and is checked further down.
        await ok(s.p11, { action: 'knockAtHouse', house: second.id });
        const lapsing = await when(
          s.p6,
          (o) => o.directory!.knocks.length === 1,
          'the knock that will lapse',
        );
        const lapsed = lapsing.online.directory!.knocks[0];
        const knockedAt = Date.now();

        // Succession. Inside Player 1's house, by arrival: p5, the Storyteller,
        // p7, p10, p3. The owner leaves: the house is Player 5's, still locked,
        // and the others never left it.
        assert.deepEqual(names(house(s.p20, 'p1')), [
          'p1',
          'p5',
          'host',
          'p7',
          'p10',
          'p3',
        ]);
        return { lapsed, knockedAt };
      },
    );

    const visits = await step(
      'the house passes to the guest who arrived first when its owner leaves',
      async () => {
        const visits = Object.fromEntries(
          ['p5', 'p7', 'p10', 'p3', 'host'].map((seat) => [
            seat,
            s[seat].latest().online.visit!.id,
          ]),
        );
        await ok(s.p1, { action: 'leaveHouse' });
        await all(
          (o) => o.directory!.houses.some((h) => h.owner.id === 'p5'),
          'the house passed to Player 5',
        );
        const passed = house(s.p7, 'p5');
        assert.equal(passed.id, first.id);
        assert.equal(passed.name, 'Player 5’s house');
        assert.equal(passed.locked, true);
        assert.deepEqual(passed.handed, { id: 'p1', name: 'Player 1' });
        assert.equal(house(s.p20, 'p5').handed, undefined);
        for (const [seat, id] of Object.entries(visits))
          assert.equal(s[seat].latest().online.visit!.id, id);
        assert.equal(s.p1.latest().online.place, 'square');
        // The door is the new owner's; the earlier owner is locked out and opens
        // a new house instead of taking the old one back.
        await refused(
          s.p1,
          { action: 'enterHouse', house: first.id },
          /locked/,
        );
        await refused(
          s.p7,
          { action: 'lockHouse', locked: false },
          /Only the owner/,
        );
        await ok(s.p5, { action: 'lockHouse', locked: true });
        await ok(s.p1, { action: 'enterOwnHouse' });
        await all((o) => o.directory!.houses.length === 3, 'a third house');
        assert.notEqual(house(s.p20, 'p1').id, first.id);
        assert.equal(house(s.p20, 'p5').id, first.id);
        return visits;
      },
    );

    await step(
      'later departures pass it on, never to the Storyteller',
      async () => {
        // The next departures promote p7, then p10, then p3 (never the
        // Storyteller, who has been inside longer than all three).
        for (const [leaver, heir] of [
          ['p5', 'p7'],
          ['p7', 'p10'],
          ['p10', 'p3'],
        ]) {
          await ok(s[leaver], { action: 'leaveHouse' });
          await all(
            (o) => o.directory!.houses.some((h) => h.owner.id === heir),
            `the house passed to ${heir}`,
          );
          assert.equal(house(s.host, heir).id, first.id);
          assert.equal(s.p3.latest().online.visit!.id, visits.p3);
          assert.equal(s.host.latest().online.visit!.id, visits.host);
        }
        // The last player leaves: the house closes with the Storyteller in it.
        assert.deepEqual(names(house(s.p20, 'p3')), ['p3', 'host']);
      },
    );

    await step('the house closes when its last player leaves', async () => {
      await ok(s.p3, { action: 'leaveHouse' });
      await all(
        (o) => !o.directory!.houses.some((h) => h.id === first.id),
        'the house closed',
      );
      assert.equal(s.host.latest().online.place, 'square');
      assert.equal(s.host.latest().online.visit, null);
    });

    // A lost connection ends the visit at once and holds the place for 30
    // seconds. Three of them follow, on real sockets.
    const reconnect = async (seat: string) => {
      everyone.splice(everyone.indexOf(s[seat]), 1);
      s[seat] = await t.connect(game.code, tokens[seat]);
      everyone.push(s[seat]);
      return s[seat];
    };
    const listed = (online: Online, owner: string, seat: string) =>
      owned(online!, owner)?.occupants.find((o) => o.id === seat);

    const { third, away, awayAt, waiting } = await step(
      'an owner whose connection is lost is shown away and their place is held',
      async () => {
        // First, an owner who will not be back in time. Player 1's new house
        // gets two guests, then Player 1's socket closes. The 30 seconds run
        // while the next two cases play out, and end further down.
        const third = house(s.p20, 'p1');
        await ok(s.p1, { action: 'inviteToHouse', players: ['p3', 'p10'] });
        for (const guest of ['p3', 'p10']) {
          const invited = await when(
            s[guest],
            (o) => o.directory!.invitations.length === 1,
            `${guest} is invited`,
          );
          await ok(s[guest], {
            action: 'answerInvite',
            request: invited.online.directory!.invitations[0].id,
            accept: true,
          });
        }
        await when(
          s.p20,
          (o) => names(owned(o, 'p1')).join() === 'p1,p3,p10',
          'both guests are inside',
        );
        const away = s.p1.session;
        s.p1.close();
        const awayAt = Date.now();
        everyone.splice(everyone.indexOf(s.p1), 1);
        await all(
          (o) => listed(o, 'p1', 'p1')?.connected === false,
          'Player 1 is shown disconnected in a house that is still theirs',
        );
        // Player 1 reconnects at once, as another tab would, and does not ask
        // for the place: the view shows it held and nothing else changes.
        s.p1 = await t.connect(game.code, tokens.p1);
        everyone.push(s.p1);
        const waiting = s.p1.latest().online;
        assert.equal(waiting.place, 'house');
        assert.equal(waiting.visit, null);
        assert.equal(waiting.reservation!.house, third.id);
        assert.equal(waiting.reservation!.session, away);
        assert.ok(
          Math.abs(waiting.reservation!.until - awayAt - 30_000) < 2_000,
        );
        assert.equal(owned(waiting, 'p1').door, 'held');
        assert.deepEqual(waiting.square, { send: false, history: false });
        return { third, away, awayAt, waiting };
      },
    );

    const before = await step(
      'a guest takes up a held place on a new connection',
      async () => {
        // Second, a guest who comes back. Player 8 has another tab open; the
        // socket the visit is on closes.
        const spare = await t.connect(game.code, tokens.p8);
        const gone = s.p8.session;
        const before = {
          p8: s.p8.latest().online.visit!.id,
          p6: s.p6.latest().online.visit!.id,
        };
        assert.deepEqual(names(house(s.p20, 'p6')), ['p6', 'p8']);
        s.p8.close();
        everyone.splice(everyone.indexOf(s.p8), 1);
        await all(
          (o) => listed(o, 'p6', 'p8')?.connected === false,
          'Player 8 is shown disconnected, still listed in the house',
        );
        // The owner's visit is the same visit: nothing ended for the others.
        assert.equal(s.p6.latest().online.visit!.id, before.p6);
        assert.equal(
          listed(s.p20.latest().online, 'p6', 'p6')!.connected,
          true,
        );
        // The other tab and a poll see the held place. Neither is in the house,
        // and neither is in the Square.
        const held = (
          await when(
            spare,
            (o) => !!o.reservation,
            'the other tab sees the held place',
          )
        ).online;
        for (const online of [held, (await t.view(tokens.p8)).online]) {
          assert.equal(online!.visit, null);
          assert.equal(online!.place, 'house');
          assert.equal(online!.reservation!.session, gone);
          assert.equal(online!.reservation!.house, second.id);
          assert.deepEqual(online!.square, { send: false, history: false });
          assert.equal(owned(online!, 'p6').door, 'held');
        }
        // Nobody else's view names the place held or the connection it was on.
        const stranger = JSON.stringify((await t.view(tokens.p20)).online);
        assert.equal(stranger.includes(gone), false);
        assert.doesNotMatch(stranger, /reservation/);
        // A poll restores nothing, whatever it claims; neither does naming the
        // wrong connection, or being someone else.
        for (const command of [
          { action: 'returnToHouse', was: gone },
          { action: 'returnToHouse' },
          {
            action: 'returnToHouse',
            was: gone,
            comms: { session: randomUUID() },
          },
        ]) {
          const http = await t.act(tokens.p8, command);
          assert.equal(http.status, 400, JSON.stringify(http.data));
          assert.match(http.data.error, /Reconnect/);
        }
        await refused(
          spare,
          { action: 'returnToHouse', was: spare.session },
          /another connection/,
        );
        await refused(
          s.p12,
          { action: 'returnToHouse', was: gone },
          /no longer held/,
        );
        assert.equal(
          (await t.view(tokens.p8)).online!.reservation!.session,
          gone,
        );
        // A new socket, naming the lost one, is back inside: another visit, on
        // the new connection, through the lock.
        await reconnect('p8');
        assert.equal(s.p8.latest().online.reservation!.session, gone);
        assert.equal(house(s.p8, 'p6').locked, true);
        const returned = await ok(s.p8, { action: 'returnToHouse', was: gone });
        assert.match(returned.summary!, /back in Player 6’s house/);
        await all(
          (o) => listed(o, 'p6', 'p8')?.connected === true,
          'Player 8 is shown connected again',
        );
        const again = (
          await when(
            s.p8,
            (o) => o.visit?.session === s.p8.session,
            'the visit is on the new connection',
          )
        ).online;
        assert.notEqual(again.visit!.id, before.p8);
        assert.equal(again.reservation, undefined);
        assert.equal(s.p6.latest().online.visit!.id, before.p6);
        // The other tab sees the visit on a connection that is not its own.
        const other = (
          await when(
            spare,
            (o) => !!o.visit,
            'the other tab sees the new visit',
          )
        ).online;
        assert.equal(other.visit!.session, s.p8.session);
        assert.equal(other.reservation, undefined);
        spare.close();
        return before;
      },
    );

    await step(
      'an owner who connects twice keeps the house on the new connection',
      async () => {
        // Third, an owner. Player 6 connects again while the old socket is
        // still open, as after a network change the table has not noticed: the
        // new connection takes the visit over, and the old one holds no door.
        const stale = s.p6;
        everyone.splice(everyone.indexOf(stale), 1);
        s.p6 = await t.connect(game.code, tokens.p6);
        everyone.push(s.p6);
        await ok(s.p6, { action: 'returnToHouse', was: stale.session });
        await when(
          s.p6,
          (o) => o.visit?.session === s.p6.session,
          'the owner is inside on the new connection',
        );
        assert.notEqual(s.p6.latest().online.visit!.id, before.p6);
        await refused(
          stale,
          { action: 'lockHouse', locked: false },
          /Only the owner/,
        );
        await refused(
          stale,
          { action: 'returnToHouse', was: stale.session },
          /another connection/,
        );
        await ok(s.p6, { action: 'lockHouse', locked: false });
        await ok(s.p6, { action: 'lockHouse', locked: true });
        stale.close();
      },
    );

    await step('the house is held while its owner is away', async () => {
      // Then that socket closes too. The house is held for its owner: the
      // guest stays inside, sees the owner absent, and holds no door.
      const lost = s.p6.session;
      const guest = s.p8.latest().online.visit!.id;
      s.p6.close();
      everyone.splice(everyone.indexOf(s.p6), 1);
      await all(
        (o) => listed(o, 'p6', 'p6')?.connected === false,
        'Player 6 is shown disconnected, the house still theirs',
      );
      assert.equal(house(s.p8, 'p6').id, second.id);
      assert.equal(house(s.p8, 'p6').door, 'inside');
      assert.equal(s.p8.latest().online.visit!.id, guest);
      await refused(
        s.p8,
        { action: 'lockHouse', locked: false },
        /Only the owner/,
      );
      // The owner is back in time, with the door in hand on the new socket.
      s.p6 = await t.connect(game.code, tokens.p6);
      everyone.push(s.p6);
      await ok(s.p6, { action: 'returnToHouse', was: lost });
      await all(
        (o) => listed(o, 'p6', 'p6')?.connected === true,
        'Player 6 is shown connected again',
      );
      assert.equal(house(s.p20, 'p6').handed, undefined);
      assert.equal(s.p8.latest().online.visit!.id, guest);
      await ok(s.p6, { action: 'lockHouse', locked: false });
      await ok(s.p6, { action: 'lockHouse', locked: true });
    });

    await step('an unanswered knock lapses after 30 seconds', async () => {
      // The unanswered knock: gone for the owner and the knocker once 30
      // seconds have passed, without anyone acting.
      await when(
        s.p6,
        (o) => o.directory!.knocks.length === 0,
        'the knock lapsed for the owner',
      );
      assert.ok(Date.now() - knockedAt >= 29_000, 'not before 30 seconds');
      assert.ok(Date.now() >= lapsed.expires - 1000);
      await when(
        s.p11,
        (o) => owned(o, 'p6').door === 'knock',
        'the knocker may knock again',
      );
      await refused(
        s.p6,
        { action: 'answerKnock', request: lapsed.id, accept: true },
        /no longer open/,
      );
      assert.equal(s.p11.latest().online.place, 'square');
    });

    await step(
      'an owner who stays away for 30 seconds loses the house',
      async () => {
        // Player 1's 30 seconds end without a return: the table's alarm takes
        // the held place away and the house passes to whoever has been inside
        // longest, with nobody acting.
        await all(
          (o) =>
            o.directory!.houses.some(
              (h) => h.id === third.id && h.owner.id === 'p3',
            ),
          'the house passed to Player 3 when the held place ran out',
        );
        assert.ok(Date.now() - awayAt >= 29_000, 'not before 30 seconds');
        assert.ok(Date.now() >= waiting.reservation!.until - 1000);
        const passedOn = house(s.p10, 'p3');
        assert.equal(passedOn.locked, true);
        assert.deepEqual(passedOn.handed, { id: 'p1', name: 'Player 1' });
        assert.deepEqual(names(passedOn), ['p3', 'p10']);
        // The late owner is in the Village Square and cannot take it back.
        const late = (
          await when(
            s.p1,
            (o) => o.place === 'square',
            'Player 1 is in the Square',
          )
        ).online;
        assert.equal(late.reservation, undefined);
        assert.equal(late.visit, null);
        assert.equal(late.square.send, true);
        assert.equal(owned(late, 'p3').door, 'knock');
        await refused(
          s.p1,
          { action: 'returnToHouse', was: away },
          /no longer held/,
        );
        await refused(s.p1, { action: 'returnToHouse' }, /no longer held/);
        await refused(
          s.p1,
          { action: 'enterHouse', house: third.id },
          /locked/,
        );
        await ok(s.p1, { action: 'enterOwnHouse' });
        await all(
          (o) => !!owned(o, 'p1') && owned(o, 'p3')?.id === third.id,
          'Player 1 has a new house; the old one is Player 3’s',
        );
        assert.notEqual(house(s.p20, 'p1').id, third.id);
      },
    );

    const hall = await step(
      'the whole table gathers in one house',
      async () => {
        // The whole table gathers in one house, the Storyteller with them.
        await ok(s.p1, { action: 'lockHouse', locked: false });
        await all((o) => owned(o, 'p1')?.locked === false, 'unlocked');
        const hall = house(s.p20, 'p1').id;
        for (const seat of Object.keys(s))
          if (seat !== 'p1')
            await ok(s[seat], { action: 'enterHouse', house: hall });
        await all(
          (o) =>
            o.directory!.houses.length === 1 &&
            o.directory!.houses[0].occupants.length === 21 &&
            o.directory!.square.length === 0,
          'the whole table is in one house',
        );
        return hall;
      },
    );

    await step(
      'removing an owner who is away passes the house on at once',
      async () => {
        // The owner's socket closes and, while the house is held for them, the
        // Storyteller removes them from the table. The held place ends with the
        // seat: the house passes on at once, not at 30 seconds, to the player
        // who has been inside longest.
        s.p1.close();
        everyone.splice(everyone.indexOf(s.p1), 1);
        await all(
          (o) => listed(o, 'p1', 'p1')?.connected === false,
          'Player 1 is shown disconnected, the house still theirs',
        );
        const removedAt = Date.now();
        const removal = await t.call('/api/session', {
          token: tokens.host,
          body: { action: 'remove', player: 'p1' },
        });
        assert.equal(removal.status, 200, JSON.stringify(removal.data));
        await all(
          (o) =>
            o.directory!.houses.length === 1 &&
            o.directory!.houses[0].id === hall &&
            o.directory!.houses[0].owner.id === 'p2' &&
            o.directory!.houses[0].occupants.length === 20 &&
            !names(o.directory!.houses[0]).includes('p1'),
          'the house passed to Player 2 when Player 1 was removed',
        );
        assert.ok(
          Date.now() - removedAt < 15_000,
          'at once, not at 30 seconds',
        );
      },
    );

    await step(
      'the end of Discovery empties every house and ends what was waiting',
      async () => {
        // Requests left at a door when Discovery ends.
        await ok(s.p20, { action: 'leaveHouse' });
        await ok(s.p2, { action: 'lockHouse', locked: true });
        await ok(s.p20, { action: 'knockAtHouse', house: hall });
        await ok(s.p19, { action: 'leaveHouse' });
        await ok(s.p2, { action: 'inviteToHouse', players: ['p19'] });
        const pending = await when(
          s.p19,
          (o) => o.directory!.invitations.length === 1,
          'an invitation waits',
        );

        // A place is held when Discovery ends: Player 18's socket closes.
        const dropped = s.p18.session;
        s.p18.close();
        everyone.splice(everyone.indexOf(s.p18), 1);
        await all(
          (o) => listed(o, 'p2', 'p18')?.connected === false,
          'Player 18 is shown disconnected',
        );

        // Nothing in any outsider's view says more than who is where: no
        // connection ids, no requests of others.
        const outsider = JSON.stringify((await t.view(tokens.p20)).online);
        for (const client of everyone)
          assert.equal(outsider.includes(client.session), false);
        assert.doesNotMatch(outsider, /invit[a-z]*":\[\{/);

        // The Storyteller ends Discovery: every connection is pushed a view with
        // no directory, no visit and its place in the Square.
        const advanced = await t.act(tokens.host, {
          action: 'advance',
          version: (await t.view(tokens.host)).version,
        });
        assert.equal(advanced.status, 200, JSON.stringify(advanced.data));
        await all(
          (o, view) =>
            view.phase === 'discussion' &&
            o.directory === undefined &&
            o.visit === null &&
            o.place === 'square',
          'Discovery ended for everyone',
        );
        // What was on its way arrives at nothing.
        await refused(
          s.p19,
          {
            action: 'answerInvite',
            request: pending.online.directory!.invitations[0].id,
            accept: true,
          },
          /Discovery/,
        );
        await refused(s.p2, { action: 'enterHouse', house: hall }, /Discovery/);
        await refused(s.p2, { action: 'enterOwnHouse' }, /Discovery/);
        // The held place ended with Discovery: back on a new socket, Player 18
        // is in the Square like everyone, and has nothing to return to.
        s.p18 = await t.connect(game.code, tokens.p18);
        assert.equal(s.p18.latest().online.place, 'square');
        assert.equal(s.p18.latest().online.reservation, undefined);
        await refused(
          s.p18,
          { action: 'returnToHouse', was: dropped },
          /Discovery/,
        );
      },
    );

    await step('the stored table holds nobody in a house', async () => {
      // The stored table keeps Online Play on and holds nobody anywhere.
      const stored = await t.db
        .prepare('SELECT state FROM sessions WHERE code=?')
        .bind(game.code)
        .first<{ state: string }>();
      assert.deepEqual(JSON.parse(stored!.state).online, {
        transcript: game.online!.transcript,
        houses: [],
        visits: {},
      });
    });
  } finally {
    await t.stop();
  }
});
