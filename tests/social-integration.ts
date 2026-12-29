import test from 'node:test';
import { steps } from './cases.ts';
import type { Body, Command, GameView, Json, Reply } from './api.ts';
import { claimSeats } from './claim-seats.ts';
// Social system integration test. Requires the development server and the
// local D1 database with all migrations applied. Creates fixture accounts,
// exercises handles, friend requests, invitations, a full recorded game,
// Storyteller ratings, statistics, and rewind withdrawal, then deletes them.
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { cleanHex } from './clean-handles.ts';
import { d1 } from './local-d1.ts';
const base = process.env.CT_TEST_URL || 'http://localhost:3000';
const prefix = 'social-' + randomBytes(4).toString('hex');
const ids = ['a', 'b', 'c', 'd', 'e', 'f'].map((x) => prefix + '-' + x);
const tokens = ids.map(() => randomBytes(32).toString('base64url'));
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
// Every handle below is built from this suffix.
const suffix = cleanHex(2, (hex) => [
  ...['a', 'b', 'c', 'd', 'e', 'f'].map((letter) => 'st_' + letter + hex),
  'st_muted' + hex,
  'st_zz' + hex,
  'nobody_here_' + hex,
]);
d1(
  `INSERT INTO accounts(id,name,email,created) VALUES ${ids.map((id, i) => `('${id}','Player ${'ABCDEF'[i]}','${id}@example.invalid',0)`).join(',')};
INSERT INTO account_sessions(hash,account,expires) VALUES ${ids.map((id, i) => `('${hash(tokens[i])}','${id}',${Date.now() + 600000})`).join(',')};`,
);
const [A, B, C, D, E, F] = ids;
const [tA, tB, tC, tD, tE, tF] = tokens;
async function call<P extends string, B extends Body | undefined = undefined>(
  path: P,
  account = '',
  body?: B,
  member = '',
  ip = prefix,
) {
  const response = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      'cf-connecting-ip': ip,
      ...(account ? { 'X-Account-Authorization': 'Bearer ' + account } : {}),
      ...(member ? { Authorization: 'Bearer ' + member } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return {
    status: response.status,
    data: (await json(response, path)) as Reply<P, B>['data'],
  };
}
const social = (account: string, body?: Body, member?: string) =>
  call('/api/social', account, body, member);
const ok = async <T>(
  promise: Promise<{ status: number; data: T }>,
  label: string,
) => {
  const r = await promise;
  assert.equal(r.status, 200, label + ': ' + JSON.stringify(r.data));
  return r.data;
};
const bad = async <T>(
  promise: Promise<{ status: number; data: T }>,
  status: number,
  label: string,
) => {
  const r = await promise;
  assert.equal(r.status, status, label + ': ' + JSON.stringify(r.data));
  return r.data;
};

// --- Handles ---------------------------------------------------------------

void test('Friends, invitations and ratings', async (context) => {
  const step = steps(context);

  const handles = await step('handles are checked and unique', async () => {
    await bad(
      social('', { action: 'handle', handle: 'x' }),
      401,
      'guest handle',
    );
    await bad(
      social(tA, { action: 'handle', handle: 'ab' }),
      400,
      'short handle',
    );
    await bad(
      social(tA, { action: 'handle', handle: 'host' }),
      400,
      'reserved',
    );
    const handles = ids.map((_, i) => 'st_' + 'abcdef'[i] + suffix);
    for (let i = 0; i < ids.length; i++)
      assert.equal(
        (
          await ok(
            social(tokens[i], {
              action: 'handle',
              handle: '@' + handles[i].toUpperCase(),
            }),
            'set handle',
          )
        ).handle,
        handles[i],
      );
    await bad(
      social(tB, { action: 'handle', handle: handles[0] }),
      400,
      'duplicate handle',
    );
    assert.equal(
      (await ok(call('/api/accounts', tA), 'account view')).account.handle,
      handles[0],
    );
    return handles;
  });
  let viewB: Json;
  let viewA: Json;

  await step(
    'a friend request is sent once and only its receiver accepts it',
    async () => {
      // --- Friend requests ---------------------------------------------------------
      await bad(
        social(tA, { action: 'request', handle: handles[0] }),
        400,
        'self request',
      );
      await bad(
        social(tA, { action: 'request', handle: 'nobody_here_' + suffix }),
        400,
        'unknown',
      );
      assert.equal(
        (await ok(social(tA, { action: 'request', handle: handles[1] }), 'A→B'))
          .status,
        'requested',
      );
      await bad(
        social(tA, { action: 'request', handle: handles[1] }),
        400,
        'duplicate request',
      );
      viewB = await ok(social(tB), 'B view');
      assert.equal(viewB.incoming.length, 1);
      assert.equal(viewB.incoming[0].id, A);
      assert.equal(
        (await ok(call('/api/accounts', tB), 'B pending')).pending.requests,
        1,
      );
      viewA = await ok(social(tA), 'A view');
      assert.equal(viewA.outgoing[0].id, B);
      await bad(
        social(tC, { action: 'accept', account: A }),
        400,
        'C cannot accept A→B',
      );
      await ok(social(tB, { action: 'accept', account: A }), 'B accepts');
      viewA = await ok(social(tA), 'A view');
      assert.deepEqual(
        viewA.friends.map((f: Json) => f.id),
        [B],
      );
      assert.equal(viewA.friends[0].together, 0);
    },
  );

  await step('two requests to each other make a friendship', async () => {
    // Mutual requests resolve into a friendship without a separate accept.
    await ok(social(tC, { action: 'request', handle: handles[0] }), 'C→A');
    assert.equal(
      (await ok(social(tA, { action: 'request', handle: handles[2] }), 'A→C'))
        .status,
      'friends',
    );
  });

  await step('requests are declined, cancelled and blocked', async () => {
    // Decline, cancel, remove, block.
    await ok(social(tD, { action: 'request', handle: handles[0] }), 'D→A');
    await ok(social(tA, { action: 'dismiss', account: D }), 'A declines D');
    assert.equal((await ok(social(tD), 'D view')).outgoing.length, 0);
    await ok(social(tA, { action: 'request', handle: handles[3] }), 'A→D');
    await ok(social(tA, { action: 'dismiss', account: D }), 'A cancels');
    await ok(
      social(tA, { action: 'request', handle: handles[3] }),
      'A→D again',
    );
    await ok(social(tD, { action: 'block', account: A }), 'D blocks A');
    await bad(
      social(tA, { action: 'request', handle: handles[3] }),
      400,
      'blocked request',
    );
    await bad(
      call('/api/social/profile?handle=' + handles[3], tA),
      400,
      'blocked profile hidden',
    );
  });

  await step(
    'a player who blocked you answers like one who does not exist',
    async () => {
      // Blocked by them and no such player answer alike.
      const nobody = 'st_zz' + suffix;
      assert.equal(
        (
          await bad(
            social(tA, { action: 'request', handle: handles[3] }),
            400,
            'blocked request text',
          )
        ).error,
        (
          await bad(
            social(tA, { action: 'request', handle: nobody }),
            400,
            'unknown handle request',
          )
        ).error,
      );
      for (const handle of [handles[3], nobody])
        assert.equal(
          (
            await bad(
              call('/api/social/history?handle=' + handle, tA),
              404,
              'history of ' + handle,
            )
          ).error,
          'Player not found.',
        );
      await ok(social(tD, { action: 'unblock', account: A }), 'D unblocks');
    },
  );

  await step(
    'a muted account can protect itself and reach no one',
    async () => {
      // A muted account can still protect itself, not reach anyone. Its own
      // client address keeps these requests out of the suite's social limit.
      const muted = (body?: Body) =>
        call('/api/social', tF, body, '', prefix + '-muted');
      d1(
        `UPDATE accounts SET muted_until=${Date.now() + 3600000} WHERE id='${F}'`,
      );
      await ok(muted({ action: 'block', account: A }), 'muted F blocks');
      await ok(muted({ action: 'unblock', account: A }), 'muted F unblocks');
      await ok(
        muted({
          action: 'privacy',
          privacy: {
            stats: 'public',
            history: 'public',
            requests: 'everyone',
            invites: 'friends',
          },
        }),
        'muted F privacy',
      );
      for (const body of [
        { action: 'dismiss', account: A },
        { action: 'remove', account: A },
        { action: 'declineInvite', invite: 'none' },
        { action: 'revokeInvite', invite: 'none' },
        { action: 'blockSeat', code: '000000', player: 'p1' },
      ]) {
        const r = await muted(body);
        assert.notEqual(r.data.code, 'ACCOUNT_MUTED', body.action);
      }
      for (const body of [
        { action: 'request', handle: handles[0] },
        { action: 'handle', handle: 'st_muted' + suffix },
        { action: 'invite', code: '000000', account: A },
        { action: 'rate', game: 'none', stars: 5 },
        { action: 'accept', account: A },
        { action: 'acceptInvite', invite: 'none', name: 'F' },
      ])
        assert.equal(
          (await bad(muted(body), 403, 'muted ' + body.action)).code,
          'ACCOUNT_MUTED',
        );
      d1(`UPDATE accounts SET muted_until=NULL WHERE id='${F}'`);
      assert.equal(
        (
          await ok(
            call('/api/social/profile?handle=' + handles[3], tA),
            'profile',
          )
        ).relation,
        'none',
      );
    },
  );

  await step('a removed friend is gone for both', async () => {
    await ok(social(tA, { action: 'request', handle: handles[4] }), 'A→E');
    await ok(social(tE, { action: 'accept', account: A }), 'E accepts');
    await ok(social(tE, { action: 'remove', account: A }), 'E removes A');
    await bad(
      social(tE, { action: 'remove', account: A }),
      400,
      'remove twice',
    );
  });

  await step('friends see stats and others the public summary', async () => {
    // Profiles: friends see stats, others only the public summary.
    const profileByB = await ok(
      call('/api/social/profile?handle=' + handles[0], tB),
      'B views A',
    );
    assert.equal(profileByB.relation, 'friends');
    assert.ok(profileByB.stats);
    const profileByE = await ok(
      call('/api/social/profile?handle=' + handles[0], tE),
      'E views A',
    );
    assert.equal(profileByE.relation, 'none');
    assert.equal(profileByE.stats, null);
    assert.equal(
      (await ok(call('/api/social/profile?handle=' + handles[0], tA), 'self'))
        .relation,
      'self',
    );
  });

  const { code, hostToken, seatB } = await step(
    'friends invite each other to a table',
    async () => {
      // --- Invitations -------------------------------------------------------------
      const created = await ok(
        call('/api/session', tA, { action: 'create', name: 'Storyteller A' }),
        'A hosts',
      );
      const code = created.code;
      const hostToken = created.token;
      await bad(
        social(tE, { action: 'invite', code, account: B }, ''),
        400,
        'non-member invite',
      );
      await bad(
        social(tA, { action: 'invite', code, account: E }, hostToken),
        400,
        'invite non-friend',
      );
      await ok(
        social(tA, { action: 'invite', code, account: B }, hostToken),
        'A invites B',
      );
      await ok(
        social(tA, { action: 'invite', code, account: C }, hostToken),
        'A invites C',
      );
      await bad(
        social(tE, { action: 'invite', code, account: B }),
        400,
        'E cannot invite',
      );
      const table = await ok(
        call('/api/social/table?code=' + code, tA, undefined, hostToken),
        'table view',
      );
      assert.equal(
        table.friends.find((f: Json) => f.id === B).invite.status,
        'pending',
      );
      assert.equal(
        (await ok(call('/api/accounts', tB), 'B badge')).pending.invites,
        1,
      );
      viewB = await ok(social(tB), 'B invites');
      assert.equal(viewB.invites.length, 1);
      assert.equal(viewB.invites[0].code, code);
      assert.equal(viewB.invites[0].sender.handle, handles[0]);
      assert.equal(viewB.invites[0].script, 'horrors');
      await bad(
        social(tC, { action: 'acceptInvite', invite: viewB.invites[0].id }),
        400,
        'wrong recipient',
      );
      const seatB = await ok(
        social(tB, { action: 'acceptInvite', invite: viewB.invites[0].id }),
        'B accepts',
      );
      assert.equal(seatB.code, code);
      assert.ok(seatB.token);
      await bad(
        social(tB, { action: 'acceptInvite', invite: viewB.invites[0].id }),
        400,
        'single use',
      );
      assert.equal((await ok(social(tB), 'B after')).invites.length, 0);
      const viewC = await ok(social(tC), 'C invites');
      await ok(
        social(tC, { action: 'declineInvite', invite: viewC.invites[0].id }),
        'C declines',
      );
      assert.equal((await ok(social(tC), 'C after')).invites.length, 0);
      await bad(
        social(tA, { action: 'invite', code, account: B }, hostToken),
        400,
        'already seated',
      );
      return { code, hostToken, seatB };
    },
  );
  let state: GameView;

  await step(
    'an accepted invitation gives a seat under the username until a name is saved',
    async () => {
      // The seat is saved, and never says what the account itself is called.
      state = await ok(
        call('/api/game', '', undefined, hostToken),
        'host state',
      );
      assert.equal(state.players.length, 1);
      assert.equal(state.players[0].name, handles[1]);
      assert.equal(
        (await ok(call('/api/accounts', tB), 'B seats')).seats[0].code,
        code,
      );
    },
  );

  const seatF = await step('a seated player can invite too', async () => {
    // Invitations also work from a seated player, not only the Storyteller.
    await ok(social(tB, { action: 'request', handle: handles[5] }), 'B→F');
    await ok(social(tF, { action: 'accept', account: B }), 'F accepts');
    await ok(
      social(tB, { action: 'invite', code, account: F }, seatB.token),
      'B invites F',
    );
    const viewF = await ok(social(tF), 'F invites');
    const seatF = await ok(
      social(tF, {
        action: 'acceptInvite',
        invite: viewF.invites[0].id,
        name: 'Effie',
      }),
      'F accepts',
    );
    return seatF;
  });
  async function action(payload: Command, token = hostToken) {
    state = (await call('/api/game', '', undefined, token)).data;
    const r = await call(
      '/api/game',
      '',
      { ...payload, version: state.version },
      token,
    );
    assert.equal(r.status, 200, JSON.stringify(r.data));
    state = r.data.game;
    return r.data;
  }

  const guestToken = await step(
    'a finished game is recorded for the linked seats alone',
    async () => {
      // --- A full game: guests plus linked accounts --------------------------------
      const guests = [];
      for (const name of ['Guest 1', 'Guest 2', 'Guest 3'])
        guests.push(
          await ok(
            call('/api/session', '', { action: 'join', code, name }),
            name,
          ),
        );
      await claimSeats(base, [
        seatB.token,
        seatF.token,
        ...guests.map((g) => g.token),
      ]);
      // Guest 3 signs in later and saves the seat: the record must pick it up.
      const guestToken = guests[2].token;
      const roles = ['judge', 'teacher', 'hoflibrarian', 'monster', 'basilisk'];
      state = await ok(
        call('/api/game', '', undefined, hostToken),
        'full table',
      );
      assert.deepEqual(
        state.players.map((p) => p.name),
        [handles[1], 'Effie', 'Guest 1', 'Guest 2', 'Guest 3'],
      );
      for (let i = 0; i < 5; i++) {
        const p = state.players[i];
        await action({
          action: 'edit',
          player: p.id,
          name: p.name,
          seat: p.seat,
          role: roles[i],
          alive: true,
          ghost: true,
        });
      }
      await action({
        action: 'configure',
        discovery: 5,
        discussion: 5,
        nomination: 60,
        defense: 5,
        voting: 5,
        bluff1: 'doctor',
        bluff2: 'watchman',
        bluff3: 'vigilante',
        redHerring: state.players[0].id,
      });
      await action({ action: 'start' });
      assert.equal(state.phase, 'night');
      // Nothing is recorded before the game ends.
      assert.equal((await ok(social(tA), 'A pre')).stats.storyteller.games, 0);
      await action({ action: 'end', winner: 'evil' });
      assert.equal(state.phase, 'ended');
      // Stats: A storytold; B (judge, good) lost; F (teacher, good) lost.
      viewA = await ok(social(tA), 'A post');
      assert.equal(viewA.stats.storyteller.games, 1);
      assert.equal(viewA.stats.games, 0);
      assert.equal(viewA.friends.find((f: Json) => f.id === B).together, 1);
      assert.equal(viewA.recent[0].storyteller, true);
      viewB = await ok(social(tB), 'B post');
      assert.deepEqual(viewB.stats.town, { wins: 0, losses: 1 });
      assert.deepEqual(viewB.stats.evil, { wins: 0, losses: 0 });
      assert.deepEqual(
        viewB.stats.roles.map(
          ({ role, name, team, played, wins, losses }: Json) => ({
            role,
            name,
            team,
            played,
            wins,
            losses,
          }),
        ),
        [
          {
            role: 'judge',
            name: 'Judge',
            team: 'good',
            played: 1,
            wins: 0,
            losses: 1,
          },
        ],
      );
      assert.equal(viewB.friends.find((f: Json) => f.id === A).together, 1);
      assert.equal(viewB.friends.find((f: Json) => f.id === F).together, 1);
      assert.equal(viewB.recent[0].roleName, 'Judge');
      assert.equal(viewB.recent[0].winner, 'evil');
      // Guest 3 (basilisk, evil, won) attaches the seat afterwards.
      assert.equal((await ok(social(tD), 'D before attach')).stats.games, 0);
      return guestToken;
    },
  );

  await step('a guest who saves their seat later gets the game', async () => {
    await ok(
      call('/api/accounts', tD, { action: 'attach' }, guestToken),
      'D attaches',
    );
    const viewD = await ok(social(tD), 'D after attach');
    assert.deepEqual(viewD.stats.evil, { wins: 1, losses: 0 });
    assert.equal(viewD.stats.roles[0].role, 'basilisk');
  });

  const game = await step(
    'players rate the Storyteller once and can revise it',
    async () => {
      // --- Ratings -----------------------------------------------------------------
      const rating = await ok(
        call('/api/social/table?code=' + code, tB, undefined, seatB.token),
        'rating context',
      );
      assert.equal(rating.rating.canRate, true);
      assert.equal(rating.rating.storyteller.handle, handles[0]);
      const game = rating.rating.game;
      await bad(
        social(tB, { action: 'rate', game, stars: 6 }),
        400,
        'six stars',
      );
      await bad(
        social(tA, { action: 'rate', game, stars: 5 }),
        400,
        'self rating',
      );
      await bad(
        social(tE, { action: 'rate', game, stars: 5 }),
        400,
        'outsider rating',
      );
      await ok(
        social(tB, {
          action: 'rate',
          game,
          stars: 4,
          comment: 'Clear night order.',
        }),
        'B rates',
      );
      await ok(social(tF, { action: 'rate', game, stars: 5 }), 'F rates');
      await ok(
        social(tB, { action: 'rate', game, stars: 3, comment: 'Revised.' }),
        'B revises',
      );
      viewA = await ok(social(tA), 'A rated');
      assert.equal(viewA.stats.storyteller.ratings, 2);
      assert.equal(viewA.stats.storyteller.rating, 4);
      assert.equal(viewA.ratings.length, 2);
      assert.ok(viewA.ratings.some((r: Json) => r.comment === 'Revised.'));
      assert.ok(!viewA.ratings.some((r: Json) => 'rater' in r));
      assert.equal(
        (
          await ok(
            call('/api/social/table?code=' + code, tB, undefined, seatB.token),
            'mine',
          )
        ).rating.mine.stars,
        3,
      );
      return game;
    },
  );

  await step('the recap shows the same rating', async () => {
    // Recap screens read the same rating by game id (no double count).
    const byGame = (token: string) =>
      call('/api/social/rating?game=' + encodeURIComponent(game), token);
    const recapB = await ok(byGame(tB), 'recap rating B');
    assert.equal(recapB.rating.mine.stars, 3);
    assert.equal(recapB.rating.canRate, true);
    const recapA = await ok(byGame(tA), 'recap rating Storyteller');
    assert.equal(recapA.rating.host, true);
    assert.equal(recapA.rating.canRate, false);
    assert.equal((await ok(byGame(tE), 'recap rating outsider')).rating, null);
    await ok(
      social(tB, {
        action: 'rate',
        game,
        stars: 5,
        comment: 'From the recap.',
      }),
      'B revises from recap',
    );
    assert.equal((await ok(byGame(tB), 'recap revised')).rating.mine.stars, 5);
    assert.equal(
      (await ok(social(tA), 'A after recap')).stats.storyteller.ratings,
      2,
    );
    await ok(
      social(tB, { action: 'rate', game, stars: 3, comment: 'Revised.' }),
      'B restores rating',
    );
  });

  await step('friends see the average and no comments', async () => {
    // Friends see the average; the profile view never exposes comments.
    const profile = await ok(
      call('/api/social/profile?handle=' + handles[0], tB),
      'A profile',
    );
    assert.equal(profile.stats.storyteller.rating, 4);
    assert.equal(profile.together, 1);
  });

  await step(
    'an undo withdraws the result and ending again restores it',
    async () => {
      // --- Rewind withdraws the result; ending again restores it -------------------
      await action({ action: 'undo' });
      assert.notEqual(state.phase, 'ended');
      assert.equal(
        (await ok(social(tA), 'A rewound')).stats.storyteller.games,
        0,
      );
      assert.equal((await ok(social(tB), 'B rewound')).stats.games, 0);
      await action({ action: 'end', winner: 'good' });
      viewB = await ok(social(tB), 'B re-ended');
      assert.deepEqual(viewB.stats.town, { wins: 1, losses: 0 });
      assert.equal(
        (await ok(social(tA), 'A re-ended')).stats.storyteller.ratings,
        0,
      );
      await ok(social(tB, { action: 'rate', game, stars: 5 }), 'B rates again');
    },
  );

  await step(
    "deleting an account keeps the other players' records",
    async () => {
      // --- Account deletion keeps other players' records ---------------------------
      await ok(
        call('/api/accounts', tF, { action: 'delete', confirm: 'DELETE' }),
        'F deletes',
      );
      viewB = await ok(social(tB), 'B after F');
      assert.equal(viewB.stats.games, 1);
      assert.equal(
        viewB.friends.some((f: Json) => f.id === F),
        false,
      );
      await ok(
        call('/api/accounts', tA, { action: 'delete', confirm: 'DELETE' }),
        'A deletes',
      );
      viewB = await ok(social(tB), 'B after A');
      assert.equal(
        viewB.stats.games,
        1,
        'record survives the host session deletion',
      );
      // A deleted Storyteller's name is anonymised in others' history.
      assert.equal(viewB.recent[0].hostName, 'Former player');
    },
  );
  for (const t of [tB, tC, tD, tE])
    await call('/api/accounts', t, { action: 'delete', confirm: 'DELETE' });
});

async function json(response: Response, path: string) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    throw Error(path + ' returned ' + response.status + ': ' + text);
  }
}
