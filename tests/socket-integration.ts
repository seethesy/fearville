import test from 'node:test';
import { steps } from './cases.ts';
import type { ActionAnswer, Body, Frame, GameView, Json } from './api.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { Miniflare } from 'miniflare';
import { newGame, newPlayer } from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';
import { assembleGame } from '../lib/game/parts.ts';
import { execute, setPhase } from '../lib/game/engine.ts';
import { applyDelta } from '../lib/game/view-delta.ts';
const root = path.resolve('dist/server');
const files = fs
  .readdirSync(root, { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith('.js'))
  .sort((a, b) => Number(b === 'index.js') - Number(a === 'index.js'));
const worker = new Miniflare({
  name: 'socket-test',
  modules: files.map((file) => ({
    type: 'ESModule',
    path: path.join(root, file),
    contents: fs.readFileSync(path.join(root, file), 'utf8'),
  })),
  modulesRoot: root,
  compatibilityDate: '2026-05-15',
  compatibilityFlags: ['nodejs_compat'],
  d1Databases: { DB: 'socket-test' },
  durableObjects: { GAME_TABLE: { className: 'GameTable', useSQLite: true } },
});
type Request = Awaited<ReturnType<Miniflare['dispatchFetch']>>;
/** One table socket and every frame it received. */
type Seat = {
  socket: NonNullable<Request['webSocket']>;
  frames: Frame[];
  next(predicate: (frame: Frame) => boolean): Promise<Frame>;
};
const clients: Seat[] = [];
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

void test('The table socket', async (t) => {
  const step = steps(t);
  try {
    await worker.ready;
    const db = await worker.getD1Database('DB');
    for (const file of fs
      .readdirSync('drizzle')
      .filter((f) => f.endsWith('.sql'))
      .sort()) {
      let source = fs
        .readFileSync(path.join('drizzle', file), 'utf8')
        .replace(/--[^\n]*/g, '');
      const triggers: string[] = [];
      source = source.replace(/CREATE TRIGGER[\s\S]*?END;/gi, (s) => {
        triggers.push(s);
        return '';
      });
      for (const statement of [
        ...source
          .split(';')
          .map((s) => s.trim())
          .filter(Boolean),
        ...triggers,
      ])
        await db.prepare(statement).run();
    }
    const game = newGame('123456', 'Socket host');
    game.gameStartedAt = 1;
    game.phase = 'night';
    game.night = 1;
    game.script = 'horrorsPlus'; // 18 seats
    game.players = Array.from({ length: 18 }, (_, i) => ({
      ...newPlayer(`P${i}`, i + 1),
      role: i === 17 ? 'monster' : 'watchman',
      shown: i === 17 ? 'monster' : 'watchman',
    }));
    game.notebooks = Object.fromEntries(
      game.players.map((p) => [
        p.id,
        { roles: {}, players: {}, text: 'secret notebook ' + p.id },
      ]),
    );
    game.messages = game.players.map((p) => ({
      id: randomUUID(),
      to: p.id,
      from: 'host',
      kind: 'info',
      text: 'secret information ' + p.id,
      at: 1,
    }));
    const actors = [
      { id: 'host', host: true },
      ...game.players.map((p) => ({ id: p.id, host: false })),
    ];
    const tokens = actors.map(() => randomUUID());
    await db
      .prepare(
        'INSERT INTO sessions(code,state,version,created) VALUES (?,?,0,1)',
      )
      .bind(game.code, JSON.stringify(game))
      .run();
    for (let i = 0; i < 19; i++)
      await db
        .prepare(
          'INSERT INTO members(token_hash,code,player,host,expires) VALUES (?,?,?,?,?)',
        )
        .bind(
          sha(tokens[i]),
          game.code,
          actors[i].id,
          Number(actors[i].host),
          Date.now() + 3600000,
        )
        .run();
    async function request(token: string, body?: Body) {
      const response = await worker.dispatchFetch('http://localhost/api/game', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + token,
        },
        body: JSON.stringify(body),
      });
      const data = (await response.json()) as ActionAnswer;
      assert.equal(response.status, 200, JSON.stringify(data));
      return data;
    }
    async function connectSeat(i: number, deltas = false) {
      const response = await worker.dispatchFetch(
        'http://localhost/api/table/socket?code=' +
          game.code +
          (deltas ? '&deltas=1' : ''),
        {
          headers: {
            Upgrade: 'websocket',
            Authorization: 'Bearer ' + tokens[i],
            'cf-connecting-ip': `socket-${i}`,
          },
        },
      );
      assert.equal(response.status, 101);
      const socket = response.webSocket!,
        frames: Frame[] = [];
      socket.addEventListener('message', (event) =>
        frames.push(JSON.parse(event.data as string)),
      );
      socket.accept();
      const client: Seat = {
        socket,
        frames,
        async next(predicate) {
          const deadline = Date.now() + 20000;
          for (;;) {
            const frame = frames.find(predicate);
            if (frame) return frame;
            if (Date.now() > deadline)
              throw Error('Socket view did not arrive.');
            await new Promise((resolve) => setTimeout(resolve, 10));
          }
        },
      };
      clients.push(client);
      const hello = await client.next((f) => f.type === 'hello');
      assert.equal(hello.apiVersion, 1);
      assert.ok(hello.buildId.length > 0);
      await client.next((f) => f.type === 'view');
      return client;
    }

    const { deltaClient, stored } = await step(
      'nineteen connections each get their own view',
      async () => {
        for (let i = 0; i < 19; i++) await connectSeat(i);
        // A second socket for seat 2 receives changes instead of views.
        const deltaClient = await connectSeat(2, true);
        const result = await request(tokens[0], {
          action: 'chat',
          to: 'all',
          text: 'Everyone receives this',
          messageId: randomUUID(),
          requestId: 'timing-public',
        });
        const version = result.game.version;
        const row = await db
          .prepare(
            'SELECT state,(SELECT json_group_array(json_array(part,state)) FROM session_parts WHERE code=s.code) AS parts FROM sessions s WHERE code=?',
          )
          .bind(game.code)
          .first<{ state: string; parts: string }>();
        const stored = assembleGame(row!.state, JSON.parse(row!.parts)).game;
        for (let i = 0; i < 19; i++) {
          const frame = await clients[i].next(
            (f) => f.type === 'view' && f.version === version,
          );
          assert.equal(frame.cause, 'timing-public');
          assert.deepEqual(
            frame.data,
            JSON.parse(
              JSON.stringify({
                ...view(stored, actors[i], version, frame.serverNow),
                blockedChatSenders: [],
              }),
            ),
          );
          if (i > 0)
            for (const other of game.players.filter(
              (p) => p.id !== actors[i].id,
            )) {
              const content = JSON.stringify(frame.data);
              assert.ok(!content.includes('secret notebook ' + other.id));
              assert.ok(!content.includes('secret information ' + other.id));
            }
        }
        return { deltaClient, stored };
      },
    );

    const { voter, command, voteAck } = await step(
      'a vote sent again over the socket or HTTP counts once',
      async () => {
        // Socket and HTTP retries share durable receipts, even when a retry changes
        // its command. The first vote is the only committed one for this action id.
        const voting = structuredClone(stored);
        voting.phase = 'nomination';
        voting.day = 2;
        execute(
          voting,
          actors[1],
          { action: 'nominate', target: actors[18].id },
          Date.now(),
        );
        setPhase(voting, 'voting', Date.now(), 300);
        await db
          .prepare('UPDATE sessions SET state=?,version=version+1 WHERE code=?')
          .bind(JSON.stringify(voting), game.code)
          .run();
        // Socket actions trust the object until D1 changes reach it, as
        // admin writes do through notify(). An HTTP read re-checks the revision.
        await (
          await worker.dispatchFetch('http://localhost/api/game', {
            headers: { Authorization: 'Bearer ' + tokens[0] },
          })
        ).text();
        const voteID = randomUUID(),
          voter = clients[1];
        const command = {
          action: 'vote',
          ballot: voting.active!.id,
          yes: 'true',
        };
        voter.socket.send(
          JSON.stringify({ type: 'action', id: voteID, command }),
        );
        const voteAck = await voter.next(
          (f) => f.type === 'ack' && f.id === voteID,
        );
        assert.equal(voteAck.ok, true);
        if (voteAck.committedAt !== undefined) {
          assert.ok(voteAck.committedAt <= voteAck.serverNow);
          assert.ok(voteAck.committedAt > 0);
        }
        assert.equal(voteAck.data.game.active!.votes[actors[1].id], true);
        voter.socket.send(
          JSON.stringify({
            type: 'action',
            id: voteID,
            command: { ...command, yes: false },
          }),
        );
        await voter.next(
          (f) => f.type === 'ack' && f.id === voteID && f !== voteAck,
        );
        const duplicate = await request(tokens[1], {
          ...command,
          yes: false,
          requestId: voteID,
        });
        assert.equal(duplicate.game.version, voteAck.version);
        assert.equal(duplicate.game.active!.votes[actors[1].id], true);
        return { voter, command, voteAck };
      },
    );

    const returning = await step(
      'a vote cut off by a lost connection is recovered on return',
      async () => {
        // Lose the connection mid-vote. Returning with the original seat cookie
        // catches up by version, then replays both the unacked vote and a queued
        // chat in order. The durable id bridges the old and new socket.
        const interruptedID = randomUUID();
        voter.socket.send(
          JSON.stringify({
            type: 'action',
            id: interruptedID,
            command: { ...command, yes: false },
          }),
        );
        voter.socket.close(1001, 'Phone locked');
        const returning = await connectSeat(1);
        const initialReturn = await returning.next((f) => f.type === 'view');
        returning.socket.send(
          JSON.stringify({ type: 'hello', lastVersion: voteAck.version }),
        );
        const catchUp = await returning.next(
          (f) => f.type === 'view' && f !== initialReturn,
        );
        assert.equal(catchUp.data.me, actors[1].id);
        assert.ok(catchUp.serverNow >= initialReturn.serverNow);
        returning.socket.send(
          JSON.stringify({
            type: 'action',
            id: interruptedID,
            command: { ...command, yes: false },
          }),
        );
        const recoveredAck = await returning.next(
          (f) => f.type === 'ack' && f.id === interruptedID,
        );
        assert.equal(recoveredAck.ok, true);
        assert.equal(recoveredAck.data.game.active!.myVote, false);
        const afterRecovery = await request(tokens[1], {
          ...command,
          yes: true,
          requestId: interruptedID,
        });
        assert.equal(afterRecovery.game.version, recoveredAck.version);
        assert.equal(afterRecovery.game.active!.myVote, false);
        return returning;
      },
    );

    await step(
      'a queued message is sent once and a refused vote stays refused',
      async () => {
        const queuedChat = randomUUID();
        returning.socket.send(
          JSON.stringify({
            type: 'action',
            id: queuedChat,
            command: {
              action: 'chat',
              text: 'Queued during reconnect',
              messageId: randomUUID(),
            },
          }),
        );
        assert.equal(
          (await returning.next((f) => f.type === 'ack' && f.id === queuedChat))
            .ok,
          true,
        );
        const rejectedID = randomUUID();
        returning.socket.send(
          JSON.stringify({
            type: 'action',
            id: rejectedID,
            command: { action: 'vote', ballot: 'closed', yes: true },
          }),
        );
        const rejection = await returning.next(
          (f) => f.type === 'ack' && f.id === rejectedID,
        );
        assert.equal(rejection.ok, false);
        assert.ok(rejection.error);
        returning.socket.send(
          JSON.stringify({ type: 'action', id: rejectedID, command }),
        );
        assert.equal(
          (
            await returning.next(
              (f) => f.type === 'ack' && f.id === rejectedID && f !== rejection,
            )
          ).ok,
          false,
        );
      },
    );
    // A socket action replies before the D1 copy is written. While D1
    // refuses writes the action still succeeds; the alarm catches D1 up after.
    const d1Version = async () =>
      (await db
        .prepare('SELECT version FROM sessions WHERE code=?')
        .bind(game.code)
        .first<{ version: number }>())!.version;

    await step('a socket action survives a database outage', async () => {
      await db
        .prepare(
          "CREATE TRIGGER fear79_outage BEFORE UPDATE OF version ON sessions BEGIN SELECT RAISE(ABORT, 'injected D1 outage'); END",
        )
        .run();
      const outageID = randomUUID();
      returning.socket.send(
        JSON.stringify({
          type: 'action',
          id: outageID,
          command: {
            action: 'chat',
            text: 'Sent while D1 is down',
            messageId: randomUUID(),
          },
        }),
      );
      const outageAck = await returning.next(
        (f) => f.type === 'ack' && f.id === outageID,
      );
      assert.equal(outageAck.ok, true, JSON.stringify(outageAck));
      await new Promise((resolve) => setTimeout(resolve, 300));
      assert.ok(
        (await d1Version()) < outageAck.version,
        'D1 refused the write',
      );
      await db.prepare('DROP TRIGGER fear79_outage').run();
      const caughtUpBy = Date.now() + 10000;
      while (
        (await d1Version()) !== outageAck.version &&
        Date.now() < caughtUpBy
      )
        await new Promise((resolve) => setTimeout(resolve, 250));
      assert.equal(await d1Version(), outageAck.version, 'alarm retried D1');
    });

    await step(
      "an admin's change wins over an action still being saved",
      async () => {
        // An administration revision that lands while a socket action is still
        // waiting for D1 wins: the action is dropped, and the table moves on to a
        // version above the one already pushed, so clients take the reload.
        await db
          .prepare(
            "CREATE TRIGGER fear79_outage BEFORE UPDATE OF version ON sessions BEGIN SELECT RAISE(ABORT, 'injected D1 outage'); END",
          )
          .run();
        const racedID = randomUUID();
        returning.socket.send(
          JSON.stringify({
            type: 'action',
            id: racedID,
            command: {
              action: 'chat',
              text: 'Lost to an admin revision',
              messageId: randomUUID(),
            },
          }),
        );
        const racedAck = await returning.next(
          (f) => f.type === 'ack' && f.id === racedID,
        );
        assert.equal(racedAck.ok, true, JSON.stringify(racedAck));
        await returning.next(
          (f) => f.type === 'view' && f.version === racedAck.version,
        );
        await db.batch([
          db.prepare('DROP TRIGGER fear79_outage'),
          db
            .prepare(
              'UPDATE sessions SET version=version+1, write_id=NULL WHERE code=?',
            )
            .bind(game.code),
        ]);
        const reloaded = await returning.next(
          (f) => f.type === 'view' && f.version > racedAck.version,
        );
        assert.ok(
          !JSON.stringify(reloaded.data).includes('Lost to an admin revision'),
          'the refused action is not in the reloaded view',
        );
        const settledBy = Date.now() + 10000;
        while (
          (await d1Version()) !== reloaded.version &&
          Date.now() < settledBy
        )
          await new Promise((resolve) => setTimeout(resolve, 250));
        assert.equal(
          await d1Version(),
          reloaded.version,
          'D1 moved on with it',
        );
      },
    );

    await step('a client that asked for it gets its view once', async () => {
      // An opted-in client's ack has no view; the push brings it once.
      const pushedID = randomUUID();
      returning.socket.send(
        JSON.stringify({
          type: 'action',
          id: pushedID,
          command: {
            action: 'chat',
            text: 'View by push',
            messageId: randomUUID(),
            viewByPush: true,
          },
        }),
      );
      const pushedAck = await returning.next(
        (f) => f.type === 'ack' && f.id === pushedID,
      );
      assert.equal(pushedAck.ok, true);
      assert.equal(pushedAck.data, undefined);
      assert.ok(pushedAck.version > 0);
      await returning.next(
        (f) => f.type === 'view' && f.version === pushedAck.version,
      );
      await new Promise((resolve) => setTimeout(resolve, 200));
      assert.equal(
        returning.frames.filter(
          (f) => f.type === 'view' && f.version === pushedAck.version,
        ).length,
        1,
        'the new view arrives exactly once',
      );
    });

    await step(
      'changes build the same view as full pushes and leak nothing',
      async () => {
        // Applying the changes gives the same view as the full pushes to
        // the same seat, and no change carries another seat's secrets.
        const plainLatest = clients[2].frames
          .filter((f) => f.type === 'view')
          .at(-1);
        await deltaClient.next((f) => f.version === plainLatest!.version);
        let rebuilt = null;
        for (const frame of deltaClient.frames) {
          if (frame.type === 'view') rebuilt = frame.data;
          else if (frame.type === 'delta') {
            assert.equal(frame.base, rebuilt!.version);
            rebuilt = applyDelta(rebuilt, frame.ops);
            assert.equal(rebuilt!.version, frame.version);
            const content = JSON.stringify(frame);
            for (const other of game.players.filter(
              (p) => p.id !== actors[2].id,
            )) {
              assert.ok(!content.includes('secret notebook ' + other.id));
              assert.ok(!content.includes('secret information ' + other.id));
            }
          }
        }
        assert.ok(deltaClient.frames.some((f) => f.type === 'delta'));
        assert.equal(rebuilt!.version, plainLatest!.version);
        assert.deepEqual(
          { ...rebuilt, serverNow: 0 },
          { ...plainLatest!.data, serverNow: 0 },
        );
      },
    );

    await step(
      'a private message is pushed to its two readers alone',
      async () => {
        const privateResult = await request(tokens[1], {
          action: 'chat',
          text: 'Private to host',
          messageId: randomUUID(),
        });
        await clients[0].next(
          (f) => f.type === 'view' && f.version === privateResult.game.version,
        );
        await returning.next(
          (f) => f.type === 'view' && f.version === privateResult.game.version,
        );
        await new Promise((resolve) => setTimeout(resolve, 100));
        for (const client of clients.slice(2, 19))
          assert.ok(
            !client.frames.some(
              (f) =>
                f.type === 'view' && f.version === privateResult.game.version,
            ),
            'unchanged viewer gets no push',
          );
      },
    );

    await step(
      "a removed seat's connection is closed and hears nothing more",
      async () => {
        const revoked = clients[18];
        assert.equal(
          revoked.socket.readyState,
          1,
          'unrelated seat stays connected through reconnect',
        );
        const closed = new Promise<{ code: number }>((resolve) =>
          revoked.socket.addEventListener('close', resolve, { once: true }),
        );
        await db
          .prepare('DELETE FROM members WHERE token_hash=?')
          .bind(sha(tokens[18]))
          .run();
        const afterRevocation = await request(tokens[0], {
          action: 'chat',
          to: 'all',
          text: 'After revocation',
          messageId: randomUUID(),
        });
        // The push for this chat closes the revoked socket at once. Miniflare
        // reports that close to the test only when workerd drops the connection,
        // about 10 s after the closing handshake, so the test waits for the close
        // event itself; the deadline only stops a hung run.
        let hung: NodeJS.Timeout | undefined;
        const event = await Promise.race([
          closed,
          new Promise<never>((_, reject) => {
            hung = setTimeout(
              () => reject(Error('Revoked socket stayed open')),
              30000,
            );
          }),
        ]);
        clearTimeout(hung);
        assert.equal(event.code, 1008);
        assert.ok(
          !revoked.frames.some(
            (f) =>
              (f.type === 'view' || f.type === 'delta') &&
              f.version >= afterRevocation.game.version,
          ),
          'revoked seat receives no push after revocation',
        );
        const denied = await worker.dispatchFetch(
          'http://localhost/api/table/socket?code=654321',
          {
            headers: {
              Upgrade: 'websocket',
              Authorization: 'Bearer ' + tokens[0],
            },
          },
        );
        assert.equal(denied.status, 401);
      },
    );

    await step("a finished game's recap is read on its own", async () => {
      const endedRow = await db
        .prepare(
          'SELECT state,(SELECT json_group_array(json_array(part,state)) FROM session_parts WHERE code=s.code) AS parts FROM sessions s WHERE code=?',
        )
        .bind(game.code)
        .first<{ state: string; parts: string }>();
      const ended = assembleGame(
        endedRow!.state,
        JSON.parse(endedRow!.parts),
      ).game;
      ended.phase = 'ended';
      ended.winner = 'Good';
      ended.gameEndedAt = Date.now();
      await db
        .prepare('UPDATE sessions SET state=?,version=version+1 WHERE code=?')
        .bind(JSON.stringify(ended), game.code)
        .run();
      const compactResponse = await worker.dispatchFetch(
        'http://localhost/api/game?compactRecaps=1',
        { headers: { Authorization: 'Bearer ' + tokens[0] } },
      );
      const compact = (await compactResponse.json()) as GameView;
      assert.equal(compactResponse.status, 200);
      assert.equal(compact.recaps[0].detailsDeferred, true);
      assert.deepEqual(compact.recaps[0].messages, []);
      const detailResponse = await worker.dispatchFetch(
        'http://localhost/api/table/recap?id=' +
          encodeURIComponent(compact.recaps[0].id),
        { headers: { Authorization: 'Bearer ' + tokens[0] } },
      );
      const details = (await detailResponse.json()) as Json;
      assert.equal(detailResponse.status, 200);
      assert.equal(details.recap.messages.length, ended.messages.length);
      assert.equal(details.recap.detailsDeferred, undefined);
    });
  } finally {
    for (const client of clients)
      try {
        client.socket.close();
      } catch {
        /* already closed */
      }
    await worker.dispose();
  }
});
