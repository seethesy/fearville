// Local-only D1 fixtures exercise the actual routes and atomic persistence.
import test from 'node:test';
import { steps } from './cases.ts';
import type { Body, Command, Json, Reply } from './api.ts';
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { dealRoles, startPicks } from './start-picks.ts';
import { d1 } from './local-d1.ts';
import { cleanHex } from './clean-handles.ts';
const base = process.env.CT_TEST_URL ?? 'http://localhost:3000';
// The handles are made from the end of this prefix.
const prefix =
  'progress-' +
  cleanHex(4, (hex) => Array.from({ length: 7 }, (_, i) => `xp_${hex}_${i}`));
const ids = Array.from({ length: 7 }, (_, i) => `${prefix}-${i}`);
const handles = ids.map((_, i) => `xp_${prefix.slice(-8)}_${i}`);
const accounts = ids.map(() => randomBytes(32).toString('base64url'));
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
/** A table, its Storyteller's credential and its players'. */
type Room = { code: string; host: string; seats: string[] };
const rooms: { code: string }[] = [];
function sql(content: string) {
  d1(content);
}
sql(`INSERT INTO accounts(id,name,email,created,handle) VALUES ${ids.map((id, i) => `('${id}','Progress ${i}','${id}@example.invalid',0,'${handles[i]}')`).join(',')};
INSERT INTO account_sessions(hash,account,expires) VALUES ${ids.map((id, i) => `('${hash(accounts[i])}','${id}',${Date.now() + 600000})`).join(',')};`);
async function call<P extends string, B extends Body | undefined = undefined>(
  path: P,
  account = '',
  body?: B,
  member = '',
) {
  const r = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      // An address may open five tables; each here is opened from its own.
      'cf-connecting-ip':
        body?.action === 'create' ? `${prefix}-${rooms.length}` : prefix,
      ...(account ? { 'X-Account-Authorization': 'Bearer ' + account } : {}),
      ...(member ? { Authorization: 'Bearer ' + member } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: r.status, data: (await r.json()) as Reply<P, B>['data'] };
}
async function ok<T>(p: Promise<{ status: number; data: T }>) {
  const r = await p;
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
}
const social = (i: number, body?: Body) =>
  call('/api/social', accounts[i], body);
async function action(
  room: Omit<Room, 'seats'>,
  command: Command,
  seat = room.host,
) {
  const state = await ok(call('/api/game', '', undefined, seat));
  return ok(
    call('/api/game', '', { ...command, version: state.version }, seat),
  );
}
async function setup(
  guest = false,
  script = 'horrors',
  traveler = false,
  choices: { ranked?: boolean } = {},
) {
  const created = await ok(
    call('/api/session', accounts[0], {
      action: 'create',
      name: 'XP Storyteller',
      ...choices,
    }),
  );
  const room: Room = { code: created.code, host: created.token, seats: [] };
  rooms.push(room);
  for (let i = 1; i <= 5; i++) {
    const joined = await ok(
      call('/api/session', guest && i === 5 ? '' : accounts[i], {
        action: 'join',
        code: room.code,
        name: `XP ${i}`,
      }),
    );
    room.seats.push(joined.token);
    await ok(
      call('/api/game', '', { action: 'claimSeat', seat: i }, joined.token),
    );
  }
  if (script !== 'horrors') await action(room, { action: 'setScript', script });
  await dealRoles(
    await ok(call('/api/game', '', undefined, room.host)),
    (command) => action(room, command),
  );
  {
    // Fixed rosters: a random Divine Celestials deal may include the
    // Guardian Angel, whose ward the Storyteller must pick before starting.
    const state = await ok(call('/api/game', '', undefined, room.host));
    const roster =
      script === 'horrors'
        ? [
            'mortician',
            'hoflibrarian',
            traveler ? 'executioner' : 'teacher',
            'basilisk',
            'monster',
          ]
        : ['astronaut', 'stargazer', 'halo', 'sunspot', 'miasma'];
    for (const [i, role] of roster.entries()) {
      const p = state.players[i];
      await action(room, {
        action: 'edit',
        player: p.id,
        name: p.name,
        role,
        alive: true,
        ghost: true,
      });
    }
  }
  return room;
}

void test('Rated games, XP and friends', async (t) => {
  const step = steps(t);
  try {
    const first = await step('a game nobody changes is rated', async () => {
      // A table is rated unless its Storyteller turns that off, and nothing
      // blocks the start.
      // Seat 5 stays a guest and seat 3 is an Executioner Traveler (a soft-rule
      // team count, so the Storyteller overrides it).
      const first = await setup(true, 'horrors', true);
      await action(first, {
        action: 'start',
        override: true,
        ...startPicks(await ok(call('/api/game', '', undefined, first.host))),
      });
      const preview = await ok(
        call('/api/game', '', undefined, first.seats[0]),
      );
      assert.deepEqual(
        preview.ratingPreview,
        { rating: 1000, win: 213, loss: -212 },
        'a first even game moves about 250 × 1.7 × 0.5',
      );
      assert.equal(
        (await ok(call('/api/game', '', undefined, first.seats[4])))
          .ratingPreview,
        null,
        'guests are unrated',
      );
      const forbidden = await call(
        '/api/game',
        '',
        { action: 'setRanked', ranked: false, version: preview.version },
        first.seats[0],
      );
      assert.equal(forbidden.status, 400);
      return first;
    });

    const other = await step(
      "an account's second game at the same time is not rated",
      async () => {
        // The same accounts start a second table: it starts, but they are rated
        // only in the first one.
        const other = await setup(false, 'holyMoonStars');
        // A random Holy Moon and Stars deal may leave hidden Villagers to
        // pick; make the picks before starting.
        const otherState = await ok(
          call('/api/game', '', undefined, other.host),
        );
        await action(other, { action: 'start', ...startPicks(otherState) });
        assert.notEqual(
          (await ok(call('/api/game', '', undefined, other.host))).phase,
          'lobby',
        );
        assert.equal(
          (await ok(call('/api/game', '', undefined, other.seats[0])))
            .ratingPreview,
          null,
          'an account already in a rated game is unrated here',
        );
        return other;
      },
    );
    let me: Json;

    await step('a finished game moves ratings and XP once', async () => {
      await action(first, { action: 'end', winner: 'evil' });
      me = await ok(social(1));
      assert.equal(me.stats.elo, 788);
      assert.equal(me.stats.progression.xp, 100);
      assert.equal(me.stats.ranked.played, 1);
      assert.equal(me.stats.scripts[0].script, 'horrors');
      assert.equal(me.stats.roleTypes[0].type, 'townsfolk');
      assert.equal(me.stats.averageOpponentElo, 1000);
      assert.equal(me.stats.averageTeamElo, 1000);
      assert.equal((await ok(social(4))).stats.elo, 1213);
      assert.equal(
        (await ok(social(3))).stats.elo,
        788,
        'the Executioner missed their own goal and is rated against every other seat',
      );
      assert.equal((await ok(social(0))).stats.progression.xp, 300);
    });

    await step(
      'a guest who saves their seat gets XP and history without a rating',
      async () => {
        // The guest saves their seat after the game: XP and history, never Elo.
        await ok(
          call(
            '/api/accounts',
            accounts[5],
            { action: 'attach' },
            first.seats[4],
          ),
        );
        const guest = (await ok(social(5))).stats;
        assert.equal(guest.elo, 1000);
        assert.equal(guest.games, 1);
        assert.ok(guest.progression.xp > 0);
        for (let i = 0; i < 3; i++)
          await ok(call('/api/game', '', undefined, first.seats[0]));
        assert.equal(
          (await ok(social(1))).stats.progression.xp,
          100,
          'polls cannot duplicate XP',
        );
      },
    );

    await step(
      'MVP votes are counted and hidden from the other players',
      async () => {
        const ended = await ok(call('/api/game', '', undefined, first.host));
        const recap = ended.recaps.at(-1),
          players = recap!.players;
        const vote = (token: string, index: number) =>
          action(
            first,
            { action: 'mvpVote', recap: recap!.id, player: players[index].id },
            token,
          );
        await vote(first.seats[0], 1);
        await vote(first.seats[1], 0);
        await vote(first.seats[2], 0);
        for (const i of [0, 1, 2]) await vote(first.host, i);
        me = await ok(social(1));
        assert.equal(me.stats.progression.xp, 150);
        assert.equal(me.stats.mvpVotes, 3);
        assert.equal(me.stats.mvpXp, 50);
        assert.ok(
          !JSON.stringify(
            await ok(call('/api/game', '', undefined, first.seats[0])),
          ).includes(ids[2]),
        );
      },
    );

    await step(
      'an undo takes the result back and ending again restores it',
      async () => {
        await action(first, { action: 'undo' });
        me = await ok(social(1));
        assert.equal(me.stats.elo, 1000);
        assert.equal(me.stats.progression.xp, 0);
        assert.equal(me.stats.games, 0);
        await action(first, { action: 'end', winner: 'good' });
        assert.equal((await ok(social(1))).stats.elo, 1213);
      },
    );

    const archived = await step(
      'votes from the lobby reach the finished game',
      async () => {
        await action(first, { action: 'returnLobby' });
        const archived = (
          await ok(call('/api/game', '', undefined, first.host))
        ).recaps.at(-1);
        await action(
          first,
          {
            action: 'mvpVote',
            recap: archived!.id,
            player: archived!.players[0].id,
          },
          first.seats[1],
        );
        assert.equal(
          (await ok(social(1))).stats.progression.xp,
          250,
          'archived MVP vote updates the existing reward',
        );
        return archived;
      },
    );

    const both = await step('the unrated game still gives XP', async () => {
      await action(other, { action: 'end', winner: 'good' });
      me = await ok(social(1));
      assert.equal(me.stats.elo, 1213, 'no change in the second table');
      assert.equal(me.stats.games, 2);
      assert.equal(me.stats.scripts.length, 2);
      assert.equal(me.stats.ranked.played, 2);
      const both = me.stats.progression.xp;
      return both;
    });

    const settledXp = await step(
      'a rematch is rated and keeps the history',
      async () => {
        // A rematch is rated too and preserves history. The
        // Horrors deal is a role set shuffled onto seats.
        await dealRoles(
          await ok(call('/api/game', '', undefined, first.host)),
          (command) => action(first, command),
        );
        const priorElo = me.stats.elo;
        await action(first, {
          action: 'start',
          ...startPicks(await ok(call('/api/game', '', undefined, first.host))),
        });
        await action(first, { action: 'end', winner: 'good' });
        me = await ok(social(1));
        assert.equal(me.stats.games, 3);
        assert.notEqual(me.stats.elo, priorElo);
        assert.ok(me.stats.progression.xp > both);
        const settledXp = me.stats.progression.xp;
        return settledXp;
      },
    );

    await step(
      'an interrupted write is repaired by reading the finished table',
      async () => {
        // Routine polling must not rewrite durable game records.
        sql(
          `UPDATE game_players SET mvp_votes=0,mvp_xp=0 WHERE game='${archived!.id}';`,
        );
        const afterInterruptedWrite = (await ok(social(1))).stats.progression
          .xp;
        assert.ok(afterInterruptedWrite < settledXp);
        await ok(call('/api/game', '', undefined, first.host));
        assert.equal(
          (await ok(social(1))).stats.progression.xp,
          afterInterruptedWrite,
        );
      },
    );
    // Visibility is enforced for strangers, friends, self, direct history and blocks.
    const profile = () =>
      call('/api/social/profile?handle=' + handles[1], accounts[6]);

    await step('a profile shows what its privacy settings allow', async () => {
      assert.equal((await ok(profile())).games, null);
      await ok(
        social(1, {
          action: 'privacy',
          privacy: {
            stats: 'public',
            history: 'private',
            requests: 'nobody',
            invites: 'nobody',
          },
        }),
      );
      assert.ok((await ok(profile())).stats);
      assert.equal((await ok(profile())).recent, null);
      assert.equal(
        (await call('/api/social/history?handle=' + handles[1], accounts[6]))
          .status,
        403,
      );
      assert.equal(
        (await social(6, { action: 'request', handle: handles[1] })).status,
        400,
      );
      await ok(
        social(1, {
          action: 'privacy',
          privacy: {
            stats: 'private',
            history: 'public',
            requests: 'everyone',
            invites: 'friends',
          },
        }),
      );
      assert.equal((await ok(profile())).stats, null);
      assert.equal((await ok(profile())).recent.length, 3);
      assert.equal(
        (
          await ok(
            call('/api/social/history?handle=' + handles[1], accounts[6]),
          )
        ).games.length,
        3,
      );
      assert.equal(
        (
          await ok(
            call('/api/social/profile?handle=' + handles[1], accounts[1]),
          )
        ).stats.games,
        3,
      );
      assert.equal(
        (await social(1, { action: 'privacy', privacy: { stats: 'invalid' } }))
          .status,
        400,
      );
      // One choice at a time, also at the same moment: the others stay.
      await Promise.all(
        [{ stats: 'public' }, { history: 'private' }].map((privacy) =>
          ok(social(1, { action: 'privacy', privacy })),
        ),
      );
      assert.deepEqual((await ok(social(1))).privacy, {
        stats: 'public',
        history: 'private',
        requests: 'everyone',
        invites: 'friends',
      });
      await ok(
        social(1, {
          action: 'privacy',
          privacy: { stats: 'private', history: 'public' },
        }),
      );
    });

    await step('a block hides both players from each other', async () => {
      await ok(social(1, { action: 'block', account: ids[6] }));
      assert.equal((await profile()).status, 400);
      const blockedSelf = await ok(
        call('/api/social/profile?handle=' + handles[6], accounts[1]),
      );
      assert.equal(blockedSelf.stats, null);
      assert.equal(blockedSelf.recent, null);
      assert.equal(blockedSelf.games, null);
      // Blocked by them reads as no such player.
      const blockerHistory = await call(
        '/api/social/history?handle=' + handles[1],
        accounts[6],
      );
      assert.equal(blockerHistory.status, 404);
      assert.equal(blockerHistory.data.error, 'Player not found.');
      assert.equal(
        (await call('/api/social/history?offset=-1', accounts[1])).status,
        400,
      );
      assert.equal((await call('/api/social/history', '')).status, 401);
      await ok(social(1, { action: 'unblock', account: ids[6] }));
    });

    await step(
      'two requests at the same moment make one friendship',
      async () => {
        const mutual = await Promise.all([
          social(2, { action: 'request', handle: handles[6] }),
          social(6, { action: 'request', handle: handles[2] }),
        ]);
        assert.ok(
          mutual.every((r) => r.status === 200),
          JSON.stringify(mutual),
        );
        assert.equal(
          (await ok(social(2))).friends.filter((f: Json) => f.id === ids[6])
            .length,
          1,
        );
      },
    );
    const inviteRoom = await ok(
      call('/api/session', accounts[6], {
        action: 'create',
        name: 'Invitation QA',
      }),
    );
    rooms.push({ code: inviteRoom.code });
    const invite = () =>
      call(
        '/api/social',
        accounts[6],
        { action: 'invite', code: inviteRoom.code, account: ids[2] },
        inviteRoom.token,
      );

    await step(
      "invitations follow the receiver's privacy settings",
      async () => {
        await ok(invite());
        const disabled = (await ok(social(2))).invites[0].id;
        await ok(
          social(2, { action: 'privacy', privacy: { invites: 'nobody' } }),
        );
        assert.equal((await ok(social(2))).invites.length, 0);
        assert.equal(
          (
            await social(2, {
              action: 'acceptInvite',
              invite: disabled,
              name: 'Disabled',
            })
          ).status,
          400,
        );
        await ok(
          social(2, {
            action: 'privacy',
            privacy: {
              stats: 'friends',
              history: 'friends',
              requests: 'everyone',
              invites: 'friends',
            },
          }),
        );
      },
    );

    await step('an invitation accepted twice gives one seat', async () => {
      await ok(invite());
      const pending = (await ok(social(2))).invites[0].id;
      const accepted = await Promise.all(
        ['Once', 'Twice'].map((name) =>
          social(2, { action: 'acceptInvite', invite: pending, name }),
        ),
      );
      assert.deepEqual(
        accepted.map((r) => r.status).sort((a, b) => a - b),
        [200, 400],
      );
      assert.equal(
        (await ok(call('/api/game', '', undefined, inviteRoom.token))).players
          .length,
        1,
        'one invitation creates exactly one seat',
      );
    });

    await step('removing a friend withdraws their invitation', async () => {
      await ok(social(6, { action: 'request', handle: handles[4] }));
      await ok(social(4, { action: 'accept', account: ids[6] }));
      await ok(
        call(
          '/api/social',
          accounts[6],
          { action: 'invite', code: inviteRoom.code, account: ids[4] },
          inviteRoom.token,
        ),
      );
      const removedInvite = (await ok(social(4))).invites[0].id;
      await ok(social(4, { action: 'remove', account: ids[6] }));
      assert.equal((await ok(social(4))).invites.length, 0);
      assert.equal(
        (
          await social(4, {
            action: 'acceptInvite',
            invite: removedInvite,
            name: 'Removed',
          })
        ).status,
        400,
      );
    });

    await step('a Sandbox game gives no XP and enters no history', async () => {
      const sandbox = await ok(
        call('/api/session', accounts[6], {
          action: 'createSandbox',
          name: 'XP Sandbox QA',
        }),
      );
      const sandboxRoom = { code: sandbox.code, host: sandbox.token };
      rooms.push(sandboxRoom);
      // A new Sandbox seats 6; four dummies fill Standard's 10 seats.
      for (let i = 0; i < 4; i++)
        await action(sandboxRoom, { action: 'addDummy', name: `Sandbox ${i}` });
      await dealRoles(
        await ok(call('/api/game', '', undefined, sandboxRoom.host)),
        (command) => action(sandboxRoom, command),
      );
      await action(sandboxRoom, {
        action: 'start',
        ...startPicks(
          await ok(call('/api/game', '', undefined, sandboxRoom.host)),
        ),
      });
      await action(sandboxRoom, { action: 'end', winner: 'good' });
      assert.equal(
        (await ok(social(6))).stats.progression.xp,
        0,
        'sandbox games never grant XP',
      );
      assert.equal(
        (await ok(social(6))).stats.storyteller.games,
        0,
        'sandbox games do not enter account records',
      );
    });

    await step('the history is read in pages', async () => {
      const paginationRows = Array.from({ length: 21 }, (_, i) => {
        const game = `${prefix}-history:${i}`,
          ended = Date.now() + i;
        return `INSERT INTO games(id,code,host_account,host_name,winner,reason,players,days,nights,started,ended) VALUES ('${game}','QATEST','${ids[0]}','History fixture','good','Good',5,1,1,${ended - 60000},${ended}); INSERT INTO game_players(game,player,account,name,role,team,won,alive) VALUES ('${game}','history-player','${ids[6]}','History QA','teacher','good',1,1);`;
      });
      sql(paginationRows.join('\n'));
      const firstPage = await ok(call('/api/social/history', accounts[6]));
      assert.equal(firstPage.games.length, 20);
      assert.equal(firstPage.nextOffset, 20);
      const lastPage = await ok(
        call('/api/social/history?offset=20', accounts[6]),
      );
      assert.equal(lastPage.games.length, 1);
      assert.equal(lastPage.nextOffset, null);
      assert.equal(
        new Set([...firstPage.games, ...lastPage.games].map((g) => g.id)).size,
        21,
      );
      assert.equal(firstPage.games[0].id, `${prefix}-history:20`);
      assert.equal(lastPage.games[0].id, `${prefix}-history:0`);
    });

    await step(
      'an unrated game changes no Elo and leaves its players free for a rated one',
      async () => {
        const looks = (room: Room, member = room.seats[0]) =>
          ok(call('/api/game', '', undefined, member));
        const shown = async (room: Room) => {
          const seen = [];
          for (const member of [room.host, ...room.seats])
            seen.push((await looks(room, member)).ranked);
          return [...new Set(seen)];
        };
        const start = async (room: Room) =>
          action(room, {
            action: 'start',
            ...startPicks(await looks(room, room.host)),
          });
        const refused = async (room: Room, member: string) =>
          call(
            '/api/game',
            '',
            {
              action: 'setRanked',
              ranked: true,
              version: (await looks(room, member)).version,
            },
            member,
          );
        const before = (await ok(social(1))).stats;

        const casual = await setup(false, 'horrors', false, { ranked: false });
        assert.deepEqual(await shown(casual), [false]);
        await action(casual, { action: 'setRanked', ranked: true });
        assert.deepEqual(await shown(casual), [true]);
        await action(casual, { action: 'setRanked', ranked: false });
        assert.deepEqual(await shown(casual), [false]);
        assert.equal((await refused(casual, casual.seats[0])).status, 400);
        await start(casual);
        assert.deepEqual(await shown(casual), [false]);
        assert.equal((await looks(casual)).ratingPreview, null);
        const late = await refused(casual, casual.host);
        assert.equal(late.status, 400);
        assert.match(late.data.error, /settled once it starts/);

        // The same accounts start a rated game while this one runs.
        const rated = await setup();
        assert.deepEqual(await shown(rated), [true]);
        await start(rated);
        const preview = (await looks(rated)).ratingPreview;
        assert.ok(preview);
        assert.equal(preview.rating, before.elo);
        assert.ok(preview.win > 0 && preview.loss < 0);

        await action(casual, { action: 'end', winner: 'good' });
        const after = (await ok(social(1))).stats;
        assert.equal(after.elo, before.elo);
        assert.equal(after.ranked.played, before.ranked.played);
        assert.equal(after.games, before.games + 1);
        assert.equal(after.progression.xp, before.progression.xp + 150);
        const latest = (await ok(call('/api/social/history', accounts[1])))
          .games[0];
        assert.deepEqual(
          [latest.code, latest.ranked, latest.eloDelta],
          [casual.code, 0, 0],
        );
        await action(
          casual,
          {
            action: 'mvpVote',
            recap: (await looks(casual)).recaps.at(-1)!.id,
            player: (await looks(casual)).players[0].id,
          },
          casual.seats[1],
        );
        assert.equal(
          (await ok(social(1))).stats.progression.xp,
          before.progression.xp + 250,
          'the MVP share is given too',
        );
        await action(rated, { action: 'end', winner: 'good' });
        assert.equal(
          (await ok(social(1))).stats.elo,
          before.elo + preview.win,
          'the rated game counts as it always does',
        );

        // The next game keeps the choice. A lobby saved with nothing but an
        // earlier game's `ranked: false` was never asked: it is rated.
        await action(casual, { action: 'returnLobby' });
        assert.deepEqual(await shown(casual), [false]);
        sql(
          `UPDATE sessions SET version=version+1,state=json_set(json_remove(state,'$.unrated'),'$.ranked',json('false')) WHERE code='${casual.code}';`,
        );
        assert.deepEqual(await shown(casual), [true]);
        await dealRoles(await looks(casual, casual.host), (command) =>
          action(casual, command),
        );
        await start(casual);
        assert.ok((await looks(casual)).ratingPreview);
        await action(casual, { action: 'end', winner: 'evil' });
        assert.equal(
          (await ok(social(1))).stats.ranked.played,
          before.ranked.played + 2,
        );
      },
    );
  } finally {
    sql(
      `DELETE FROM games WHERE host_account IN (${ids.map((id) => `'${id}'`).join(',')}); DELETE FROM sessions WHERE code IN (${rooms.map((r) => `'${r.code}'`).join(',') || "''"}); DELETE FROM accounts WHERE id IN (${ids.map((id) => `'${id}'`).join(',')});`,
    );
  }
});
