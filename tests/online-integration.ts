// Online Play against a local Worker: the creation setting, what each seat's
// view says about its conversation, connection ids, and the Discovery
// warning that the table's alarm sends.
import test from 'node:test';
import { steps } from './cases.ts';
import type { Body } from './api.ts';
import assert from 'node:assert/strict';
import { newGame, newOnline, newPlayer } from '../lib/game/types.ts';
import { startOnlineWorker, type Client } from './online-harness.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const t = await startOnlineWorker('online-test');

void test('Online Play at a table', async (context) => {
  const step = steps(context);
  try {
    const storyteller = await t.account();
    const create = (body?: Body) =>
      t.ok('/api/session', {
        account: storyteller.credential,
        body: { name: 'Storyteller', ...body },
      });

    const { plain, table, lobby } = await step(
      'Online Play is chosen when the table is created',
      async () => {
        // Online Play is a choice made when the table is created. A table made
        // without it, and the sandbox, play in person.
        const plain = await create({ action: 'create' });
        assert.equal((await t.view(plain.token)).online, null);
        const sandbox = await create({ action: 'createSandbox', online: true });
        assert.equal((await t.view(sandbox.token)).online, null);
        for (const online of ['true', 1, {}]) {
          const loose = await create({ action: 'create', online });
          assert.equal((await t.view(loose.token)).online, null);
        }
        const table = await create({ action: 'create', online: true });
        const lobby = await t.view(table.token);
        assert.match(lobby.online!.transcript, UUID);
        assert.deepEqual(
          { ...lobby.online, transcript: '' },
          {
            transcript: '',
            place: 'square',
            square: { send: true, history: true },
            visit: null,
            restricted: false,
            warning: false,
            // The Storyteller's own view lists the players whose chat is restricted.
            control: { restricted: [] },
            // Nobody is in voice yet, and the Storyteller sees who is muted.
            voice: {
              speak: true,
              here: [],
              control: { everyone: false, muted: [], joined: [] },
            },
          },
        );
        return { plain, table, lobby };
      },
    );

    const guest = await step(
      'a guest has the same place in the Village Square',
      async () => {
        // A guest's seat has the same place in the Square as anyone's.
        const guest = await t.ok('/api/session', {
          body: { action: 'join', name: 'Guest', code: table.code },
        });
        const seated = await t.view(guest.token);
        assert.equal(seated.online!.place, 'square');
        assert.deepEqual(seated.online!.square, { send: true, history: true });
        assert.equal(seated.online!.transcript, lobby.online!.transcript);
        assert.equal('control' in seated.online!, false);
        return guest;
      },
    );

    const { first, hosting } = await step(
      'each connection has an id of its own',
      async () => {
        // Every connection gets an id of its own, also two of the same seat.
        const first = await t.connect(table.code, guest.token);
        const second = await t.connect(table.code, guest.token);
        const hosting = await t.connect(table.code, table.token);
        for (const client of [first, second, hosting])
          assert.match(client.session, UUID);
        assert.equal(
          new Set([first.session, second.session, hosting.session]).size,
          3,
        );
        assert.equal(first.latest().online.place, 'square');
        return { first, hosting };
      },
    );

    await step(
      'a credential of another table opens no connection',
      async () => {
        // A credential of another table, and none at all, open no connection.
        assert.equal((await t.connect(table.code, plain.token)).status, 401);
        assert.equal((await t.connect(table.code, 'forged')).status, 401);
      },
    );

    await step('a command cannot state its connection', async () => {
      // A command cannot state its own connection: the field is dropped.
      const forged = await first.act({
        action: 'chat',
        to: 'host',
        text: 'Hello',
        comms: { session: hosting.session, muted: false },
      });
      assert.equal(forged.ok, true, JSON.stringify(forged));
    });

    await step('a removed player loses the Village Square', async () => {
      // A player the Storyteller removes loses the table, Square included.
      const leaver = await t.ok('/api/session', {
        body: { action: 'join', name: 'Leaver', code: table.code },
      });
      const leaving = await t.connect(table.code, leaver.token);
      const removed = await t.call('/api/session', {
        token: table.token,
        body: { action: 'remove', player: leaving.latest().me },
      });
      assert.equal(removed.status, 200, JSON.stringify(removed.data));
      assert.equal(
        (await t.call('/api/game', { token: leaver.token })).status,
        401,
      );
      assert.equal((await t.connect(table.code, leaver.token)).status, 401);
    });

    const { game, tokens, sockets } = await step(
      'every connection is warned before Discovery ends',
      async () => {
        // A running game: night closes the Square but keeps it readable, and a
        // timed Discovery warns every connection 30 seconds before it ends.
        const game = newGame('654321', 'Storyteller');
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
        game.phase = 'discovery';
        game.remaining = 31;
        game.deadline = Date.now() + 31_000;
        const tokens = await t.seed(game);
        const sockets: Record<string, Client> = {};
        for (const id of ['host', 'ada', 'cy'])
          sockets[id] = await t.connect(game.code, tokens[id]);
        for (const client of Object.values(sockets)) {
          const now = client.latest();
          assert.equal(now.online.place, 'square');
          assert.equal(now.online.transcript, game.online.transcript);
        }
        return { game, tokens, sockets };
      },
    );

    await step(
      'the dead have the same Village Square as the living',
      async () => {
        // The dead have the same Square as the living.
        assert.deepEqual(sockets.cy.latest().online.square, {
          send: true,
          history: true,
        });
        for (const client of Object.values(sockets))
          await client.viewWhere((v) => v.online?.warning === true, 'warning');
      },
    );

    await step('the warning reaches a seat with no connection', async () => {
      // Over HTTP too, for a seat with no connection.
      assert.equal((await t.view(tokens.ben)).online!.warning, true);
    });

    await step(
      'ending Discovery clears the warning and keeps the Village Square',
      async () => {
        // The Storyteller ends Discovery: the warning goes, the Square stays.
        const advanced = await t.act(tokens.host, {
          action: 'advance',
          version: (await t.view(tokens.host)).version,
        });
        assert.equal(advanced.status, 200, JSON.stringify(advanced.data));
        const after = await sockets.ada.viewWhere(
          (v) => v.phase === 'discussion',
          'discussion',
        );
        assert.equal(after.online.warning, false);
        assert.equal(after.online.place, 'square');
      },
    );

    await step('the next game gets a transcript of its own', async () => {
      // Ending the game and returning to the lobby keeps Online Play on, with
      // a transcript of its own for the next game.
      const version = async () => (await t.view(tokens.host)).version;
      const ended = await t.act(tokens.host, {
        action: 'end',
        winner: 'good',
        version: await version(),
      });
      assert.equal(ended.status, 200, JSON.stringify(ended.data));
      assert.equal((await t.view(tokens.ada)).online!.place, 'square');
      const returned = await t.act(tokens.host, {
        action: 'returnLobby',
        version: await version(),
      });
      assert.equal(returned.status, 200, JSON.stringify(returned.data));
      const next = await t.view(tokens.ada);
      assert.equal(next.phase, 'lobby');
      assert.match(next.online!.transcript, UUID);
      assert.notEqual(next.online!.transcript, game.online!.transcript);
      assert.equal(next.online!.place, 'square');
    });
  } finally {
    await t.stop();
  }
});
