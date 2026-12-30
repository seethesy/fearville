// A table the AI Storyteller runs, through the compiled Worker: the switch
// that opens the pilot, a table with no Storyteller's session, eight
// devices joining over HTTP and listening on sockets, the organizer's
// start, the game it leaves in D1, the switches that take the scoring out of
// a running game or close the pilot without handing anybody a Storyteller's
// access, and what each game does to Elo while the admin's switch leaves
// rated games to the AI Storyteller. A whole game is not played here: its
// night and day clocks run in real time (tests/storyteller-pilot.test.ts
// plays it), so the end of one is written into its saved copy.
// Isolated, ephemeral D1; fixtures are inserted directly.
import test from 'node:test';
import { steps } from './cases.ts';
import type { Body, Command, Frame, Json, Reply } from './api.ts';
import { Miniflare } from 'miniflare';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { waitFor } from './wait-for.ts';
import { dealRoles, startPicks } from './start-picks.ts';
import { RATED_NEEDS_AI } from '../lib/game/rated.ts';
import { POLICY_VERSION } from '../lib/game/storyteller/score.ts';

const root = path.resolve('dist/server');
const files = fs
  .readdirSync(root, { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith('.js'))
  .sort((a, b) => Number(b === 'index.js') - Number(a === 'index.js'));
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'fearville-ai-'));
const email = 'sybertechlabs@gmail.com';
const worker = new Miniflare({
  name: 'automatic-table-test',
  modules: files.map((f) => ({
    type: 'ESModule',
    path: path.join(root, f),
    contents: fs.readFileSync(path.join(root, f), 'utf8'),
  })),
  modulesRoot: root,
  compatibilityDate: '2026-05-15',
  compatibilityFlags: ['nodejs_compat'],
  d1Databases: { DB: 'automatic-table-tests' },
  d1Persist: directory,
  durableObjects: { GAME_TABLE: { className: 'GameTable', useSQLite: true } },
  durableObjectsPersist: directory,
  bindings: { ADMIN_EMAIL_ALLOWLIST: email },
});
let db: Awaited<ReturnType<Miniflare['getD1Database']>>;
const digest = (s: string) => createHash('sha256').update(s).digest('hex');
const accounts: Record<string, string> = {};
const sockets: { close(): void }[] = [];
let requests = 0;
async function fixture(id: string, role = 'player') {
  accounts[id] = randomUUID();
  await db
    .prepare(
      'INSERT INTO accounts(id,name,email,handle,created,role,google_email) VALUES (?,?,?,?,0,?,?)',
    )
    .bind(
      id,
      id,
      role === 'admin' ? email : id + '@example.invalid',
      id,
      role,
      role === 'admin' ? email : null,
    )
    .run();
  await db
    .prepare(
      'INSERT INTO account_sessions(hash,account,expires,provider,verified_email,issued) VALUES (?,?,?,?,?,?)',
    )
    .bind(
      digest(accounts[id]),
      id,
      Date.now() + 3600000,
      'google',
      email,
      Date.now(),
    )
    .run();
}
// One request. `account` signs it in; `token` is a seat's credential.
async function req<P extends string, B extends Body | undefined = undefined>(
  route: P,
  { account, token, body }: { account?: string; token?: string; body?: B } = {},
) {
  const response = await worker.dispatchFetch('http://localhost' + route, {
    headers: {
      'Content-Type': 'application/json',
      'cf-connecting-ip': 'ai-table-test-' + ++requests,
      ...(account
        ? { 'X-Account-Authorization': 'Bearer ' + accounts[account] }
        : {}),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    ...(body === undefined
      ? {}
      : { method: 'POST', body: JSON.stringify(body) }),
  });
  return {
    status: response.status,
    ...((await response.json()) as Reply<P, B>['data']),
  };
}
const flip = (key: string, value: string) =>
  req('/api/admin', {
    account: 'admin',
    body: { action: 'switch', key, value },
  });
const act = (token: string, body?: Body) => req('/api/game', { token, body });
const look = (token: string) => req('/api/game', { token });
/** A command that has to work, sent on the version its seat sees. */
async function done(token: string, command: Command) {
  const reply = await act(token, {
    ...command,
    version: (await look(token)).version,
  });
  assert.equal(reply.status, 200, JSON.stringify(reply));
}
const elo = async (account: string): Promise<number> =>
  (await req('/api/social', { account })).stats.elo;
const stored = async (code: string, path: string) =>
  (
    await db
      .prepare(
        'SELECT json_extract(state,?) AS value FROM sessions WHERE code=?',
      )
      .bind(path, code)
      .first<{ value: Json }>()
  )?.value;
const storedPart = async (code: string, part: string, path: string) =>
  (
    await db
      .prepare(
        'SELECT json_extract(state,?) AS value FROM session_parts WHERE code=? AND part=?',
      )
      .bind(path, code, part)
      .first<{ value: Json }>()
  )?.value;
async function listen(code: string, token: string) {
  const response = await worker.dispatchFetch(
    'http://localhost/api/table/socket?code=' + code,
    {
      headers: {
        Upgrade: 'websocket',
        Authorization: 'Bearer ' + token,
        'cf-connecting-ip': 'ai-table-socket-' + ++requests,
      },
    },
  );
  assert.equal(response.status, 101);
  const socket = response.webSocket,
    frames: Frame[] = [];
  socket!.addEventListener('message', (event) =>
    frames.push(JSON.parse(event.data as string)),
  );
  socket!.accept();
  sockets.push(socket!);
  return {
    next: (predicate: (frame: Frame) => boolean) =>
      waitFor(() => frames.find(predicate), {
        interval: 10,
        message: 'A socket view',
      }),
  };
}
/** What a device is told about one of these tables before it joins. */
const notice = (casual: boolean) => ({
  storyteller: 'ai',
  casual,
  seats: 10,
  minSeats: 5,
  online: false,
});
// A full table: the organizer's account makes it and seven more devices
// join it, the first three signed in and the rest as guests. Everybody
// takes a seat. Returns the code and the eight seat credentials.
async function fullTable(organizer: string, members: string[]) {
  const made = await req('/api/session', {
    account: organizer,
    body: { action: 'create', name: organizer, storyteller: 'ai' },
  });
  assert.equal(made.status, 200, JSON.stringify(made));
  const tokens = [made.token];
  for (let i = 0; i < 7; i++) {
    const join = { action: 'join', code: made.code, name: 'Player ' + (i + 2) };
    const account = members[i];
    // A device that does not say it knows what the table is joins nothing.
    const unaware = await req('/api/session', { account, body: join });
    assert.equal(unaware.status, 409, JSON.stringify(unaware));
    assert.deepEqual(unaware.notice, notice(false));
    const joined = await req('/api/session', {
      account,
      body: { ...join, storyteller: 'ai' },
    });
    assert.equal(joined.status, 200, JSON.stringify(joined));
    tokens.push(joined.token);
  }
  for (const [i, token] of tokens.entries()) {
    const seated = await act(token, { action: 'claimSeat', seat: i + 1 });
    assert.equal(seated.status, 200, JSON.stringify(seated));
  }
  return { code: made.code, tokens };
}
// A table a person runs: five sit down, the first ones signed in, and every
// seat has its role.
async function personTable(host: string, members: string[]) {
  const made = await req('/api/session', {
    account: host,
    body: { action: 'create', name: host },
  });
  assert.equal(made.status, 200, JSON.stringify(made));
  const seats = [];
  for (let i = 0; i < 5; i++) {
    const joined = await req('/api/session', {
      account: members[i],
      body: { action: 'join', code: made.code, name: 'Player ' + (i + 1) },
    });
    assert.equal(joined.status, 200, JSON.stringify(joined));
    await done(joined.token, { action: 'claimSeat', seat: i + 1 });
    seats.push(joined.token);
  }
  return { code: made.code, host: made.token, seats };
}
/** Deals a person's table its roles and starts its game. */
async function startGame(host: string) {
  await dealRoles(await look(host), (command) => done(host, command));
  await done(host, { action: 'start', ...startPicks(await look(host)) });
}
/**
 * Ends a game the AI Storyteller runs in its saved copy, as Good's. The vote
 * that follows is the commit that records the result.
 */
async function finish({ code, tokens }: { code: string; tokens: string[] }) {
  await db
    .prepare(
      "UPDATE sessions SET version=version+1,state=json_set(state,'$.phase','ended','$.winner','Good wins','$.gameEndedAt',?) WHERE code=?",
    )
    .bind(Date.now(), code)
    .run();
  const ended = await look(tokens[1]);
  assert.equal(ended.phase, 'ended');
  await done(tokens[1], {
    action: 'mvpVote',
    recap: ended.recaps.at(-1)!.id,
    player: ended.players[0].id,
  });
}
const hostRows = async (code: string) =>
  (await db
    .prepare(
      'SELECT (SELECT COUNT(*) FROM members WHERE code=? AND host=1) + (SELECT COUNT(*) FROM account_seats WHERE code=? AND host=1) AS n',
    )
    .bind(code, code)
    .first())!.n;

void test('Tables run by the AI Storyteller', async (t) => {
  const step = steps(t);
  try {
    await worker.ready;
    db = await worker.getD1Database('DB');
    for (const file of fs
      .readdirSync('drizzle')
      .filter((f) => f.endsWith('.sql'))
      .sort()) {
      let sql = fs
        .readFileSync(path.join('drizzle', file), 'utf8')
        .replace(/--[^\n]*/g, '');
      const triggers: string[] = [];
      sql = sql.replace(/CREATE TRIGGER[\s\S]*?END;/gi, (s) => {
        triggers.push(s);
        return '';
      });
      for (const statement of [
        ...sql
          .split(';')
          .map((s) => s.trim())
          .filter(Boolean),
        ...triggers,
      ])
        await db.prepare(statement).run();
    }
    await fixture('admin', 'admin');
    for (const id of ['olga', 'ben', 'cy', 'dee', 'omar', 'eve', 'fay', 'gus'])
      await fixture(id);

    await step('no table is made while the pilot is closed', async () => {
      // Closed until somebody opens it: no table is made.
      const closed = await req('/api/session', {
        account: 'olga',
        body: { action: 'create', name: 'olga', storyteller: 'ai' },
      });
      assert.equal(closed.status, 400);
      assert.match(closed.error, /not open right now/);
      assert.equal((await flip('ai', 'on')).status, 200);
    });

    const { first, listeners } = await step(
      'eight devices sit down at a table with no Storyteller',
      async () => {
        // The pilot open, scored choices switched off: the table is made, eight
        // devices sit down, and nobody holds a Storyteller's credential.
        assert.equal((await flip('ai.scoring', 'off')).status, 200);
        const first = await fullTable('olga', ['ben', 'cy', 'dee']);
        assert.equal(await hostRows(first.code), 0);
        const listeners = [];
        for (const token of first.tokens)
          listeners.push(await listen(first.code, token));
        return { first, listeners };
      },
    );

    await step('a player sees that the table can start', async () => {
      // Only the organizer starts the game, and only while the pilot is open.
      const lobby = await look(first.tokens[1]);
      assert.equal(lobby.host, false);
      assert.equal(lobby.storyteller!.ai, true);
      assert.equal(lobby.storyteller!.startIssue, '');
    });

    await step(
      'only the organizer turns the Night Rite on, while the switches allow it',
      async () => {
        // The organizer alone turns the listed Night Rite on, only while the
        // switches allow it and with the puzzles they allow, and every seat's
        // view says whether it is on.
        const setRite = async (token: string, enabled: boolean) =>
          act(token, {
            action: 'automaticRite',
            enabled,
            version: (await look(token)).version,
          });
        const notTheirs = await setRite(first.tokens[1], true);
        assert.equal(notTheirs.status, 400, JSON.stringify(notTheirs));
        assert.match(notTheirs.error, /organizer/);
        assert.equal((await flip('rite', 'off')).status, 200);
        const riteClosed = await setRite(first.tokens[0], true);
        assert.equal(riteClosed.status, 400, JSON.stringify(riteClosed));
        assert.match(riteClosed.error, /Night Rite is unavailable/);
        assert.equal((await flip('rite', 'on')).status, 200);
        assert.equal((await flip('rite.lab', 'off')).status, 200);
        const riteOn = await setRite(first.tokens[0], true);
        assert.equal(riteOn.status, 200, JSON.stringify(riteOn));
        assert.equal((await look(first.tokens[1])).storyteller!.rite, true);
        assert.deepEqual(
          JSON.parse(await storedPart(first.code, 'rite', '$.config.patterns')),
          ['board'],
        );
        const riteOff = await setRite(first.tokens[0], false);
        assert.equal(riteOff.status, 200, JSON.stringify(riteOff));
        assert.equal((await look(first.tokens[1])).storyteller!.rite, false);
        assert.equal((await flip('rite.lab', 'on')).status, 200);
      },
    );

    await step(
      'only the organizer says whether the game is rated',
      async () => {
        // Rated until its organizer says otherwise. The choice reaches every
        // seat and whoever asks what the table is before joining.
        const setRanked = async (token: string, ranked: boolean) =>
          act(token, {
            action: 'setRanked',
            ranked,
            version: (await look(token)).version,
          });
        assert.equal((await look(first.tokens[1])).storyteller!.casual, false);
        const notTheirs = await setRanked(first.tokens[1], false);
        assert.equal(notTheirs.status, 400, JSON.stringify(notTheirs));
        const off = await setRanked(first.tokens[0], false);
        assert.equal(off.status, 200, JSON.stringify(off));
        const seen = await look(first.tokens[1]);
        assert.equal(seen.ranked, false);
        assert.equal(seen.storyteller!.casual, true);
        const asked = await req('/api/session', {
          body: { action: 'join', code: first.code, name: 'Newcomer' },
        });
        assert.equal(asked.status, 409, JSON.stringify(asked));
        assert.deepEqual(asked.notice, notice(true));
      },
    );

    await step(
      'only the organizer starts the game, while the pilot is open',
      async () => {
        const notMine = await act(first.tokens[1], {
          action: 'startAutomatic',
        });
        assert.equal(notMine.status, 400, JSON.stringify(notMine));
        assert.match(notMine.error, /organizer/);
        assert.equal((await flip('ai', 'off')).status, 200);
        const paused = await act(first.tokens[0], {
          action: 'startAutomatic',
          version: (await look(first.tokens[0])).version,
        });
        assert.equal(paused.status, 400, JSON.stringify(paused));
        assert.match(paused.error, /not open right now/);
        assert.equal((await look(first.tokens[0])).phase, 'lobby');
        assert.equal((await flip('ai', 'on')).status, 200);
        const started = await act(first.tokens[0], {
          action: 'startAutomatic',
          version: (await look(first.tokens[0])).version,
        });
        assert.equal(started.status, 200, JSON.stringify(started));
      },
    );

    await step(
      'each device is sent its own night and nothing of the others',
      async () => {
        // Every device is sent its own night over its socket and over HTTP: a
        // player's view with one character, and nothing of the deal's secret
        // state, the snapshot or the policy.
        const roles = [];
        for (const [i, token] of first.tokens.entries()) {
          const frame = await listeners[i].next(
            (f) => f.type === 'view' && f.data.phase === 'night',
          );
          const mine = await look(token);
          for (const seen of [frame.data, mine]) {
            assert.equal(seen.host, false);
            assert.equal(seen.phase, 'night');
            assert.ok(seen.character);
            const text = JSON.stringify(seen);
            for (const hidden of [
              'neutral-1',
              'progression',
              'seed',
              'receipts',
            ])
              assert.ok(!text.includes(`"${hidden}"`), hidden);
            // The table's own controls are a player's: nothing ends, rewinds or
            // edits the game.
            assert.deepEqual(
              seen.controls.filter((c) =>
                ['end', 'rewind', 'undo', 'edit', 'night', 'dawn'].includes(
                  c.action,
                ),
              ),
              [],
            );
          }
          roles.push(mine.character!.name);
        }
        assert.equal(roles.length, 8);
      },
    );

    await step('the saved game is unrated and has no Storyteller', async () => {
      // No rating is at stake in the saved game, no rated-game lock is held
      // and still nobody holds a Storyteller's credential. It is played on
      // neutral picks.
      await waitFor(
        async () => (await stored(first.code, '$.phase')) === 'night',
        {
          message: 'The saved game',
        },
      );
      assert.equal(await stored(first.code, '$.director.policy'), 'neutral-1');
      assert.equal(await stored(first.code, '$.ranked'), 0);
      assert.equal(await stored(first.code, '$.progression.ranked'), 0);
      assert.equal(await stored(first.code, '$.progression.hostAccount'), null);
      assert.equal(
        await stored(first.code, '$.progression.seats[0].account'),
        'olga',
      );
      assert.equal(
        (await db.prepare('SELECT COUNT(*) AS n FROM ranked_seats').first())!.n,
        0,
      );
      assert.equal(await hostRows(first.code), 0);
    });

    await step(
      "a Storyteller's command is refused from every seat",
      async () => {
        // A Storyteller's command is refused whoever sends it, the organizer
        // included.
        for (const token of first.tokens.slice(0, 2)) {
          const end = await act(token, {
            action: 'end',
            winner: 'good',
            version: (await look(token)).version,
          });
          assert.equal(end.status, 400, JSON.stringify(end));
          assert.match(end.error, /Storyteller/);
        }
      },
    );

    const second = await step(
      'switching scored choices off reaches a game in progress',
      async () => {
        // A second table starts with scored choices on. Switched off while it
        // is running, the game changes to neutral picks at its next wake.
        // It is rated: the admin's switch leaves rated games to the AI
        // Storyteller.
        assert.equal((await flip('ai.scoring', 'on')).status, 200);
        assert.equal((await flip('ai.rated', 'on')).status, 200);
        const second = await fullTable('omar', ['eve', 'fay', 'gus']);
        const begun = await act(second.tokens[0], {
          action: 'startAutomatic',
          version: (await look(second.tokens[0])).version,
        });
        assert.equal(begun.status, 200, JSON.stringify(begun));
        await waitFor(
          async () => (await stored(second.code, '$.phase')) === 'night',
          { message: 'The second saved game' },
        );
        assert.equal(
          await stored(second.code, '$.director.policy'),
          POLICY_VERSION,
        );
        assert.equal(await stored(second.code, '$.progression.ranked'), 1);
        assert.deepEqual(
          (
            await db
              .prepare('SELECT account FROM ranked_seats ORDER BY account')
              .all<{ account: string }>()
          ).results.map((row) => row.account),
          ['eve', 'fay', 'gus', 'omar'],
        );
        assert.equal((await flip('ai.scoring', 'off')).status, 200);
        // The seat with a choice tonight answers it: the table wakes.
        let answered = false;
        for (const token of second.tokens) {
          const mine = await look(token);
          if (!mine.nightChoice) continue;
          const picks = mine.nightChoice.options
            .filter((o) => o.eligible)
            .map((o) => o.id);
          const reply = await act(token, {
            action: 'nightChoice',
            task: mine.nightChoice.task,
            round: mine.nightChoice.round,
            target: picks[0],
            ...(mine.nightChoice.count > 1 ? { target2: picks[1] } : {}),
          });
          assert.equal(reply.status, 200, JSON.stringify(reply));
          answered = true;
        }
        assert.ok(answered);
        await waitFor(
          async () =>
            (await stored(second.code, '$.director.policy')) === 'neutral-1',
          { message: 'The change to neutral picks' },
        );
        return second;
      },
    );

    await step('closing the pilot leaves running games open', async () => {
      // The pilot closed: no new table and no new game, while the games that
      // are running stay open to their players and to nobody else.
      assert.equal((await flip('ai', 'off')).status, 200);
      const refused = await req('/api/session', {
        account: 'olga',
        body: { action: 'create', name: 'olga', storyteller: 'ai' },
      });
      assert.equal(refused.status, 400);
      for (const table of [first, second]) {
        const mine = await look(table.tokens[3]);
        assert.equal(mine.status, 200);
        assert.equal(mine.phase, 'night');
        assert.equal(mine.host, false);
        assert.equal(await hostRows(table.code), 0);
        const end = await act(table.tokens[0], {
          action: 'end',
          winner: 'evil',
          version: (await look(table.tokens[0])).version,
        });
        assert.equal(end.status, 400, JSON.stringify(end));
        assert.match(end.error, /Storyteller/);
      }
    });

    await step('an unfinished game is not recorded', async () => {
      // Nothing was recorded for either: no game has finished.
      assert.equal(
        (await db.prepare('SELECT COUNT(*) AS n FROM games').first())!.n,
        0,
      );
    });

    await step(
      'a finished game changes Elo only when it was rated, and once',
      async () => {
        const stakes = [];
        for (const token of second.tokens.slice(0, 4))
          stakes.push((await look(token)).ratingPreview!);
        await finish(first);
        await finish(second);
        const ratings = async (ids: string[]) => {
          const all = [];
          for (const id of ids) all.push(await elo(id));
          return all;
        };
        assert.deepEqual(
          await ratings(['olga', 'ben', 'cy', 'dee']),
          [1000, 1000, 1000, 1000],
        );
        const after = await ratings(['omar', 'eve', 'fay', 'gus']);
        for (const [i, { win, loss }] of stakes.entries()) {
          assert.ok(win > 0 && loss < 0);
          assert.ok([1000 + win, 1000 + loss].includes(after[i]), after.join());
        }
        // Another vote writes the result again and moves nothing.
        const ended = await look(second.tokens[2]);
        await done(second.tokens[2], {
          action: 'mvpVote',
          recap: ended.recaps.at(-1)!.id,
          player: ended.players[0].id,
        });
        assert.deepEqual(await ratings(['omar', 'eve', 'fay', 'gus']), after);
        assert.deepEqual(
          (
            await db
              .prepare(
                'SELECT code,ranked,host_account AS host FROM games ORDER BY ranked',
              )
              .all()
          ).results,
          [
            { code: first.code, ranked: 0, host: null },
            { code: second.code, ranked: 1, host: null },
          ],
        );
        assert.equal(
          (await db.prepare('SELECT COUNT(*) AS n FROM ranked_seats').first())!
            .n,
          0,
        );
      },
    );

    await step(
      "a person's game is rated only while the admin's switch is off as it starts",
      async () => {
        const table = await personTable('olga', ['ben', 'cy', 'dee']);
        const refused = await act(table.host, {
          action: 'setRanked',
          ranked: true,
          version: (await look(table.host)).version,
        });
        assert.equal(refused.status, 400, JSON.stringify(refused));
        assert.equal(refused.error, RATED_NEEDS_AI);
        // The lobby's untouched choice does not make the game rated.
        await startGame(table.host);
        for (const token of [table.host, ...table.seats])
          assert.equal((await look(token)).ranked, false);
        assert.equal((await flip('ai.rated', 'off')).status, 200);
        await done(table.host, { action: 'end', winner: 'good' });
        assert.equal(await elo('ben'), 1000);

        // The next game at the table, with the switch off, is rated and stays
        // so when the switch is turned on while it runs.
        await done(table.host, { action: 'returnLobby' });
        await startGame(table.host);
        const stake = (await look(table.seats[0])).ratingPreview!;
        assert.ok(stake.win > 0 && stake.loss < 0);
        assert.equal((await flip('ai.rated', 'on')).status, 200);
        assert.equal((await look(table.seats[0])).ranked, true);
        await done(table.host, { action: 'end', winner: 'good' });
        assert.ok(
          [1000 + stake.win, 1000 + stake.loss].includes(await elo('ben')),
        );
      },
    );
  } finally {
    for (const socket of sockets) socket.close();
    await worker.dispose();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
