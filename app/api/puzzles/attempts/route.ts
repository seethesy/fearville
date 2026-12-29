import { requirePlayerAccount, requireUnmuted } from '@/lib/admin/access';
import {
  challengedFriends,
  dismissChallenge,
  sendChallenges,
} from '@/lib/puzzles/challenges';
import { ranks } from '@/lib/puzzles/ranks';
import { database } from '@/db';
import {
  checkOrigin,
  errorResponse,
  json,
  limited,
  limitedBy,
  UserError,
} from '@/lib/http';
import { readFlags } from '@/lib/flags/flags';
import {
  concedeAttempt,
  playAttempt,
  reopenAttempt,
  startAttempt,
} from '@/lib/puzzles/attempts';
import { ownerKey, player, reader } from '@/lib/puzzles/owner';
import { idFrom, sourceFrom, wordFrom } from '@/lib/puzzles/request';
import { puzzleShelf } from '@/lib/puzzles/shelf';
import { readGeneration } from '@/lib/rite/generation-store';

// GET  /api/puzzles/attempts   the player's shelf (lib/puzzles/types.ts)
//      ?ranks                   a rank list (lib/puzzles/ranks.ts)
//      ?challenged=<attempt>    { challenged }, the friends already challenged
// POST /api/puzzles/attempts   { action: 'start', holder, source, ... }
//                                 (source 'table': a puzzle beside a game)
//                               { action: 'open', holder, id }
//                               { action: 'play', holder, id, from, steps, ... }
//                               { action: 'concede', holder, id }
//                               { action: 'claim' }
// `start` and `open` answer { attempt }, `play` answers { state }, `concede`
// answers { state, answer }: the solution, once the puzzle is given up.

export async function GET(request: Request) {
  try {
    const { owner, guest } = await reader(request);
    const query = new URL(request.url).searchParams;
    if (query.has('ranks'))
      return json(await ranks(database(), owner.account, query));
    if (query.has('challenged')) {
      if (!owner.account) throw new UserError('Sign in first.', 401);
      const attempt = idFrom(query.get('challenged'));
      return json({
        challenged: await challengedFriends(database(), owner.account, attempt),
      });
    }
    const flags = await readFlags();
    return json(
      await puzzleShelf(database(), owner, { guest, flags, now: Date.now() }),
    );
  } catch (error) {
    return errorResponse(error, request);
  }
}

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const raw = await request.text();
    if (raw.length > 12_000) throw new UserError('Request is too large.');
    const body = (JSON.parse(raw) ?? {}) as Record<string, unknown>;
    // Before a browser gets a name of its own, so that a new one each time
    // does not get around the limit.
    if (body.action !== 'play') {
      // A whole table shares one address, and each player opens their own.
      if (body.source === 'table') await limited(request, 'puzzle-table', 240);
      else await limited(request, 'puzzle-open', 40);
    }
    const { owner, headers } = await player(request, body.action === 'start');
    const db = database();
    const now = Date.now();
    if (body.action === 'send' || body.action === 'dismiss') {
      const me = owner.account;
      if (!me) throw new UserError('Sign in first.', 401);
      await requirePlayerAccount(me);
      if (body.action === 'send') {
        await requireUnmuted(me);
        await limited(request, 'puzzle-send', 10);
        await limitedBy(me, 'puzzle-send', 10);
        if (!Array.isArray(body.friends))
          throw new UserError('Choose friends.');
        await sendChallenges(
          db,
          me,
          idFrom(body.attempt),
          body.friends.map(idFrom),
          now,
        );
      } else await dismissChallenge(db, me, idFrom(body.id), now);
      return json({ ok: true }, 200, headers);
    }
    if (body.action === 'play') {
      await limitedBy(ownerKey(owner), 'puzzle-play', 240);
      return json(
        { state: await playAttempt(db, owner, wordFrom(body), now) },
        200,
        headers,
      );
    }
    if (body.action === 'claim') return json({ ok: true }, 200, headers);
    const holder = idFrom(body.holder);
    if (body.action === 'open')
      return json(
        {
          attempt: await reopenAttempt(db, owner, idFrom(body.id), holder, now),
        },
        200,
        headers,
      );
    if (body.action === 'concede') {
      await limited(request, 'puzzle-concede', 20);
      return json(
        await concedeAttempt(db, owner, { id: idFrom(body.id), holder }, now),
        200,
        headers,
      );
    }
    if (body.action !== 'start') throw new UserError('Unknown puzzle action.');
    const attempt = await startAttempt(db, owner, sourceFrom(body), {
      holder,
      flags: await readFlags(),
      generation: readGeneration,
      now,
    });
    return json({ attempt }, 200, headers);
  } catch (error) {
    return errorResponse(error, request);
  }
}
