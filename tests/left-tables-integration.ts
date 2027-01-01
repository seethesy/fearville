// A table that everyone has left is deleted by the hourly cleanup, over the
// real routes: its seats and code are told why, and the finished game stays
// in its players' history with its recap.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import test from 'node:test';
import { LEFT_IDLE } from '../lib/game/table-object/presence.ts';
import type { Body, Command, Json, Reply } from './api.ts';
import { steps } from './cases.ts';
import { cleanHex } from './clean-handles.ts';
import { d1, runCleanup } from './local-d1.ts';
import { dealRoles, startPicks } from './start-picks.ts';

const base = process.env.CT_TEST_URL ?? 'http://localhost:3000';
if (!process.env.CT_D1_URL) {
  console.log('SKIP: the cron handler is only reachable under the runner.');
  process.exit(0);
}
const hex = cleanHex(4, (h) =>
  Array.from({ length: 6 }, (_, i) => `lt_${h}_${i}`),
);
const ids = Array.from({ length: 6 }, (_, i) => `left-${hex}-${i}`);
const handles = ids.map((_, i) => `lt_${hex}_${i}`);
const accounts = ids.map(() => randomBytes(32).toString('base64url'));
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
d1(`INSERT INTO accounts(id,name,email,created,handle) VALUES ${ids.map((id, i) => `('${id}','Left ${i}','${id}@example.invalid',0,'${handles[i]}')`).join(',')};
INSERT INTO account_sessions(hash,account,expires) VALUES ${ids.map((id, i) => `('${hash(accounts[i])}','${id}',${Date.now() + 86_400_000})`).join(',')};`);

async function call<P extends string, B extends Body | undefined = undefined>(
  path: P,
  who: { account?: string; seat?: string } = {},
  body?: B,
) {
  const r = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      'cf-connecting-ip': `left-${hex}`,
      ...(who.account && {
        'X-Account-Authorization': `Bearer ${who.account}`,
      }),
      ...(who.seat && { Authorization: `Bearer ${who.seat}` }),
    },
    body: body && JSON.stringify(body),
  });
  return { status: r.status, data: (await r.json()) as Reply<P, B>['data'] };
}
async function ok<T>(p: Promise<{ status: number; data: T }>) {
  const r = await p;
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
}
/** Looked up in the database: asking the table would be a page that is open. */
const exists = (code: string) =>
  d1(`SELECT code FROM sessions WHERE code='${code}'`)[0].results.length > 0;

void test('A table that everyone has left', async (t) => {
  const step = steps(t);
  try {
    const { code, host, seats, game } = await step(
      'a game is played to its end',
      async () => {
        const { code, token: host } = await ok(
          call(
            '/api/session',
            { account: accounts[0] },
            { action: 'create', name: 'Leaving Storyteller' },
          ),
        );
        const seats: string[] = [];
        for (let i = 1; i <= 5; i++) {
          const { token } = await ok(
            call(
              '/api/session',
              { account: accounts[i] },
              { action: 'join', code, name: `Left ${i}` },
            ),
          );
          await ok(
            call(
              '/api/game',
              { seat: token },
              { action: 'claimSeat', seat: i },
            ),
          );
          seats.push(token);
        }
        const look = () => ok(call('/api/game', { seat: host }));
        const act = async (command: Command) =>
          ok(
            call(
              '/api/game',
              { seat: host },
              { ...command, version: (await look()).version },
            ),
          );
        await dealRoles(await look(), act);
        await act({
          action: 'start',
          override: true,
          ...startPicks(await look()),
        });
        await act({ action: 'end', winner: 'evil' });
        const [game] = (
          await ok(call('/api/social/history', { account: accounts[1] }))
        ).games;
        assert.ok(game.id.startsWith(`${code}:`));
        return { code, host, seats, game };
      },
    );
    const before = await ok(call('/api/social', { account: accounts[1] }));

    await step('it is there until its half hour is over', async () => {
      await runCleanup(LEFT_IDLE - 60_000);
      assert.ok(exists(code));
    });

    await step('then the cleanup finds it left, and it is gone', async () => {
      // Other suites may have left tables too; one run looks at a part.
      for (let i = 0; i < 20 && exists(code); i++)
        await runCleanup(LEFT_IDLE + 60_000);
      assert.equal(exists(code), false);
      const [members, saved, closures] = d1(
        ['members', 'account_seats']
          .map(
            (name) => `SELECT COUNT(*) AS n FROM ${name} WHERE code='${code}'`,
          )
          .concat(
            `SELECT COUNT(*) AS n FROM lobby_closures WHERE token_hash IN ('left:${hash(host)}','left:${code}')`,
          )
          .join(';\n'),
      ).map(({ results }) => results[0].n);
      assert.deepEqual([members, saved, closures], [0, 0, 2]);
    });

    await step('home no longer offers it', async () => {
      const { seats: tables } = await ok(
        call('/api/accounts', { account: accounts[1] }),
      );
      assert.deepEqual(tables, []);
    });

    await step(
      'old seats, links and lists are told why it is gone',
      async () => {
        const why = 'This table was closed because everyone had left.';
        for (const seat of [host, ...seats])
          for (const path of ['/api/game', '/api/session'] as const) {
            const { status, data } = await call(path, { seat });
            assert.equal(status, 401);
            assert.deepEqual(data, { error: why, reason: 'everyoneLeft' });
          }
        const link = await call(`/api/session/preview?code=${code}`);
        assert.equal(link.status, 404);
        assert.equal((link.data as Json).error, why);
        const saved = await call(
          '/api/accounts',
          { account: accounts[0] },
          { action: 'resume', seat: `${code}:host` },
        );
        assert.equal(saved.status, 400);
        assert.equal((saved.data as Json).error, why);
        // A code nobody used still says only that there is no table.
        const unknown = await call('/api/session/preview?code=ZZZZZZ');
        assert.match((unknown.data as Json).error, /^No open table/);
      },
    );

    await step(
      'the game is in every player’s history, with its recap, stats and rating',
      async () => {
        for (const [i, account] of accounts.entries()) {
          const { games } = await ok(call('/api/social/history', { account }));
          assert.equal(games.length, 1, `account ${i}`);
          assert.equal(games[0].id, game.id);
          const { recaps } = await ok(
            call(`/api/social/recap?id=${encodeURIComponent(game.id)}`, {
              account,
            }),
          );
          assert.equal(recaps[0].players.length, 5);
          assert.match(recaps[0].winner, /^evil$/i);
        }
        const after = await ok(call('/api/social', { account: accounts[1] }));
        assert.notEqual(after.stats.elo, 1000);
        assert.deepEqual(after.stats, before.stats);
      },
    );
  } finally {
    d1(
      `DELETE FROM games WHERE host_account='${ids[0]}'; DELETE FROM accounts WHERE id IN (${ids.map((id) => `'${id}'`).join(',')});`,
    );
  }
});
