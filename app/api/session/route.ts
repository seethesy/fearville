import { UserError } from '@/lib/http';
import { requirePlayerAccount } from '@/lib/admin/access';
import { database } from '@/db';
import {
  accountAuth,
  attachMember,
  requirePlayerRequest,
} from '@/lib/accounts/service';
import { profileDefaults } from '@/lib/accounts/profile';
import { hostBackdrop, hostPicture } from '@/lib/game/avatars';
import { newGame, newOnline, uuid } from '@/lib/game/types';
import { newSandboxGame } from '@/lib/game/sandbox';
import { tableFacts } from '@/lib/game/preview';
import { requireThat } from '@/lib/game/engine';
import { table } from '@/lib/game/table-client';
import {
  joinSession,
  memberExpiry,
  memberCookie as cookie,
} from '@/lib/game/join';
import { createStatements } from '@/lib/game/part-store';
import { readFlags } from '@/lib/flags/flags';
import {
  automaticEnabled,
  enabled,
  newGamesAllowed,
  onlineEnabled,
  scriptEnabled,
} from '@/lib/flags/catalog';
import {
  AUTOMATIC_OFF,
  NEW_GAMES_OFF,
  ONLINE_OFF,
  scriptOff,
} from '@/lib/flags/game';
import {
  AUTOMATIC_HOST_NAME,
  AUTOMATIC_SCRIPT,
  newAutomaticGame,
  tableNotice,
} from '@/lib/game/storyteller/table';
import { SCRIPTS, type RoleScript } from '@/lib/game/types';
import { auth, authenticatedRead, closedSeat, read } from '@/lib/game/store';
import {
  hash,
  cookieName,
  json,
  errorResponse,
  checkOrigin,
  limited,
  tokenOf,
} from '@/lib/http';
export async function GET(r: Request) {
  try {
    const { actor, code, game } = await authenticatedRead(r);
    // What the home shows beside the way back in.
    const facts = () => ({
      ...tableFacts(game),
      day: game.day,
      night: game.night,
      hostAvatar: hostPicture(game),
      hostBackdrop: hostBackdrop(game),
    });
    if (actor.observer)
      return json({
        ...facts(),
        code,
        host: false,
        observer: true,
        name: 'Admin observer',
        hostName: game.hostName,
        phase: game.phase,
      });
    const player = game.players.find((p) => p.id === actor.id);
    requireThat(
      (actor.host && !game.automatic) || (player && !player.departed),
      'This seat is no longer available.',
    );
    return json({
      ...facts(),
      code,
      host: actor.host,
      name: actor.host ? game.hostName : player!.name,
      // The Storyteller's name, so the home can name the table.
      hostName: game.hostName,
      phase: game.phase,
    });
  } catch (e) {
    // A home page opened before its table closed still offers the way back.
    const closed =
      e instanceof Error && e.message === 'AUTH' && (await closedSeat(r));
    return closed ? json(closed, 401) : errorResponse(e, r);
  }
}
export async function POST(r: Request) {
  try {
    checkOrigin(r);
    await requirePlayerRequest(r);
    requireThat(
      Number(r.headers.get('content-length') || 0) < 16000,
      'Request is too large.',
    );
    const raw = await r.text();
    requireThat(raw.length < 16000, 'Request is too large.');
    const body = JSON.parse(raw);
    await limited(r, 'entry', 30);
    const token = uuid() + uuid();
    const tokenHash = await hash(token);
    const db = database();
    if (body.action === 'leave') {
      // Leaving the screen keeps the seat and account association.
      await auth(r);
      return json({ ok: true }, 200, { 'Set-Cookie': cookie(r, tokenOf(r)) });
    }
    if (
      ['rename', 'remove', 'leaveLobby', 'deleteLobby'].includes(body.action)
    ) {
      const { actor, code } = await auth(r);
      await table(code).session(code, actor, body);
      return json(
        { ok: true },
        200,
        ['leaveLobby', 'deleteLobby'].includes(body.action)
          ? {
              'Set-Cookie': `${cookieName}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`,
            }
          : {},
      );
    }
    const account = await accountAuth(r);
    if (account) await requirePlayerAccount(account.id);
    if (
      (body.action === 'create' || body.action === 'createSandbox') &&
      !account
    )
      return json(
        { error: 'Sign in to create a lobby or open the sandbox.' },
        401,
      );
    // Remote switches. Returning seats (below) are never refused.
    const flags = await readFlags();
    if (body.action === 'create' || body.action === 'createSandbox')
      requireThat(newGamesAllowed(flags), NEW_GAMES_OFF);
    // Online Play is the Storyteller's choice when the table is made. A
    // table made without it, and the sandbox, play in person.
    const online = body.action === 'create' && body.online === true;
    if (online) requireThat(onlineEnabled(flags), ONLINE_OFF);
    // A new table's games are rated unless its maker says otherwise.
    const unrated = body.action === 'create' && body.ranked === false;
    // A table the AI Storyteller runs is made only when the request asks
    // for one in so many words: anything else makes a table its maker runs.
    const automatic = body.action === 'create' && body.storyteller === 'ai';
    requireThat(
      body.action !== 'create' ||
        body.storyteller === undefined ||
        body.storyteller === 'ai' ||
        body.storyteller === 'human',
      'Choose who runs the table.',
    );
    if (automatic)
      requireThat(
        automaticEnabled(flags) && scriptEnabled(flags, AUTOMATIC_SCRIPT),
        AUTOMATIC_OFF,
      );
    // A new table may name its script. One that is switched off makes no
    // table; with none named the table starts on the first one that is open.
    const script = body.action === 'create' ? body.script : undefined;
    if (script !== undefined) {
      requireThat(
        typeof script === 'string' && Object.hasOwn(SCRIPTS, script),
        'Choose a valid role script.',
      );
      requireThat(
        !automatic || script === AUTOMATIC_SCRIPT,
        'The AI Storyteller runs Horrors of Fearville only.',
      );
      requireThat(scriptEnabled(flags, script), scriptOff(script));
    }
    // A returning device keeps its existing identity, including Storyteller
    // permissions, instead of creating another seat or failing after start.
    if (body.action === 'join' && tokenOf(r)) {
      let current: Awaited<ReturnType<typeof auth>> | null = null;
      try {
        current = await auth(r);
      } catch (e) {
        if (!(e instanceof Error) || e.message !== 'AUTH') throw e;
      }
      if (
        current?.code ===
        String(body.code || '')
          .trim()
          .toUpperCase()
      ) {
        const { game } = await read(current.code);
        requireThat(
          (current.actor.host && !game.automatic) ||
            game.players.some((p) => p.id === current.actor.id),
          'This seat is no longer available.',
        );
        if (account)
          await notifyAttached(
            await attachMember(await hash(tokenOf(r)), account.id),
          );
        return json(
          { code: current.code, token: tokenOf(r), resumed: true },
          200,
          {
            'Set-Cookie': cookie(r, tokenOf(r)),
          },
        );
      }
    }
    const defaults = account
      ? await profileDefaults(account.id, account.handle ?? '')
      : undefined;
    const creates = body.action === 'create' || body.action === 'createSandbox';
    // A new account may have no name yet; hosting does not stop to ask for one.
    const name = String(
      body.name || defaults?.lobbyName || (creates ? 'Storyteller' : ''),
    )
      .trim()
      .slice(0, 32);
    if (creates) {
      requireThat(name, 'Enter your name.');
      await limited(r, 'create', 5);
      const alphabet = '0123456789';
      for (let attempt = 0; attempt < 5; attempt++) {
        const bytes = crypto.getRandomValues(new Uint8Array(6));
        const code = Array.from(
          bytes,
          (n) => alphabet[n % alphabet.length],
        ).join('');
        const exists = await db
          .prepare('SELECT code FROM sessions WHERE code = ?')
          .bind(code)
          .first();
        if (exists) continue;
        // At a table the AI Storyteller runs, the maker takes an ordinary
        // player's credential for their own seat. No Storyteller's
        // credential is ever written for it.
        const made = automatic
          ? newAutomaticGame(code, name, account!.id, defaults)
          : null;
        const game =
          made?.game ??
          (body.action === 'createSandbox'
            ? newSandboxGame(code, name, undefined, defaults)
            : newGame(code, name, defaults));
        if (script) game.script = script as RoleScript;
        else if (
          !made &&
          !game.sandbox &&
          !scriptEnabled(flags, game.script ?? 'horrors')
        ) {
          const open = Object.keys(SCRIPTS).find((k) =>
            scriptEnabled(flags, k),
          );
          requireThat(open, NEW_GAMES_OFF);
          game.script = open as typeof game.script;
        }
        if (online) game.online = newOnline();
        if (unrated) game.unrated = true;
        await db.batch([
          ...createStatements(db, game, Date.now()),
          db
            .prepare(
              'INSERT INTO members (token_hash,code,player,host,expires) VALUES (?,?,?,?,?)',
            )
            .bind(
              tokenHash,
              code,
              made ? made.player.id : 'host',
              made ? 0 : 1,
              memberExpiry(),
            ),
          // The organizer's seat belongs to their account from the first
          // write: their rights are never held by a seat with no account.
          ...(made
            ? [
                db
                  .prepare(
                    'INSERT INTO account_seats (id,account,code,player,host) VALUES (?,?,?,?,0)',
                  )
                  .bind(
                    code + ':' + made.player.id,
                    account!.id,
                    code,
                    made.player.id,
                  ),
              ]
            : []),
        ]);
        if (account && !made)
          await notifyAttached(await attachMember(tokenHash, account.id, true));
        await table(code).read(code);
        return json({ code, token }, 200, { 'Set-Cookie': cookie(r, token) });
      }
      throw new UserError('Unable to create a session. Try again.');
    }
    requireThat(body.action === 'join', 'Unknown session action.');
    const code = String(body.code || '')
      .trim()
      .toUpperCase();
    if (account) {
      const saved = await db
        .prepare(
          'SELECT player,host FROM account_seats WHERE account=? AND code=?',
        )
        .bind(account.id, code)
        .first<{ player: string; host: number }>();
      if (saved) {
        const { game } = await read(code);
        if (
          saved.host ||
          game.players.some((p) => p.id === saved.player && !p.departed)
        ) {
          await db
            .prepare(
              'INSERT INTO members(token_hash,code,player,host,expires) VALUES (?,?,?,?,?)',
            )
            .bind(tokenHash, code, saved.player, saved.host, memberExpiry())
            .run();
          return json({ code, token, resumed: true }, 200, {
            'Set-Cookie': cookie(r, token),
          });
        }
      }
    }
    // Only a new seat needs a name: whoever comes back already has theirs.
    requireThat(name, 'Enter your name.');
    requireThat(
      account || enabled(flags, 'guests'),
      'Guest play is paused right now. Sign in to join this table.',
    );
    // Nobody takes a seat at a table the AI Storyteller runs without
    // having been shown what that means. The first request is answered
    // with the table's notice; the seat is taken by the request that
    // accepts it. A client that knows nothing of such tables shows the
    // text and joins nothing.
    requireThat(
      /^(?:[0-9]{6}|[A-Z]{6})$/.test(code),
      'Enter a 6-digit session code.',
    );
    const notice = tableNotice((await read(code)).game);
    if (notice && body.storyteller !== 'ai')
      return json(
        {
          error: `The ${AUTOMATIC_HOST_NAME} runs this table. Update the app to join it.`,
          notice,
        },
        409,
      );
    if (await joinSession(code, name, tokenHash, undefined, defaults)) {
      if (account)
        await notifyAttached(await attachMember(tokenHash, account.id));
      return json({ code, token }, 200, { 'Set-Cookie': cookie(r, token) });
    }
    return json({ error: 'The table changed. Please join again.' }, 409);
  } catch (e) {
    return errorResponse(e, r);
  }
}
export async function DELETE(r: Request) {
  try {
    checkOrigin(r);
    return json({ ok: true }, 200, {
      'Set-Cookie': `${cookieName}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`,
    });
  } catch (e) {
    return errorResponse(e, r);
  }
}

/** Tell live tables that a seat gained an account. */
async function notifyAttached(codes: string[]) {
  await Promise.allSettled(codes.map((code) => table(code).notify(code)));
}
