// Account deletion (App Store 5.1.1(v), Google Play account deletion policy).
// Everything tied to the account is deleted or anonymised:
// - Deleted (directly or by ON DELETE CASCADE): the account row, identities,
//   sign-in sessions, native codes, OAuth flows, saved seats, friendships and
//   blocks, invitations, settings, profile, tutorial progress, puzzle attempts, visits, challenges and saves
//   played and saved, ranked seats,
//   ratings the account received as Storyteller, and tables it hosts.
// - Anonymised: finished-game seats become "Former player" (game_players.account
//   is set to NULL, name replaced); recaps lose the seat's name, photo, notes
//   and messages; ratings the account gave keep only the star value (comment
//   removed, rater moved to a one-off tombstone row) so Storyteller averages
//   stay correct.
// - Village Square text the account wrote at Online Play tables is deleted,
//   at open tables and in finished games; what others said stays.
// - Reports: one about the account (or a seat it holds) loses the reported
//   words, including a reported house message, with the name, seat, note
//   and resolution; one the account made loses its reporter links and note.
import { UserError } from '../http/response.ts';
import { DEFAULT_AVATAR, isPresetAvatar } from '../game/avatars.ts';
import {
  SESSION_COLUMNS,
  loadStored,
  prepareWrite,
  isPartConflict,
  type SessionRow,
} from '../game/part-store.ts';
import { deleteAuthorStatements } from '../game/online/square-store.ts';
import { reportedSeatStatements } from '../game/online/reports.ts';

export const FORMER_PLAYER = 'Former player';

type Json = unknown;

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Replace a seat's name in every string, drop its notes and chat messages,
// and reset an uploaded photo to a preset icon. Works on a saved Game or a
// SessionRecap (same field names). Pure: returns a new value.
export function anonymiseSeat(
  value: Json,
  playerId: string,
  name: string,
): Json {
  const trimmed = name.trim();
  const pattern =
    trimmed.length >= 2
      ? new RegExp(
          `(?<![\\p{L}\\p{N}_])${escapeRegExp(trimmed)}(?![\\p{L}\\p{N}_])`,
          'gu',
        )
      : null;
  const walk = (node: Json): Json => {
    if (typeof node === 'string')
      return pattern ? node.replace(pattern, FORMER_PLAYER) : node;
    if (Array.isArray(node)) return node.map(walk);
    if (!node || typeof node !== 'object') return node;
    const object = node as Record<string, Json>;
    const out: Record<string, Json> = {};
    for (const [key, child] of Object.entries(object)) {
      // Kept by seat: a player's notes, and how far their conversation was read.
      if (
        ['notebooks', 'messageReads'].includes(key) &&
        child &&
        typeof child === 'object'
      ) {
        const bySeat = { ...(child as Record<string, Json>) };
        delete bySeat[playerId];
        out[key] = walk(bySeat);
      } else if (key === 'messages' && Array.isArray(child)) {
        out[key] = child
          .filter(
            (m) =>
              !(
                m &&
                typeof m === 'object' &&
                (m as { from?: string }).from === playerId
              ),
          )
          .map(walk);
      } else if (key === 'storyNotes' && Array.isArray(child)) {
        // A story note that names the seat goes with it, whole.
        out[key] = child
          .filter(
            (n) =>
              !(
                n &&
                typeof n === 'object' &&
                Array.isArray((n as { seats?: unknown }).seats) &&
                (n as { seats: unknown[] }).seats.includes(playerId)
              ),
          )
          .map(walk);
      } else if (key === 'before' && typeof child === 'string' && child) {
        out[key] = JSON.stringify(walk(JSON.parse(child)));
      } else out[key] = walk(child);
    }
    // The Storyteller's own photo, on the table and in its recaps.
    if (
      playerId === 'host' &&
      typeof out.hostAvatar === 'string' &&
      !isPresetAvatar(out.hostAvatar)
    )
      out.hostAvatar = DEFAULT_AVATAR;
    if (out.id === playerId && typeof out.name === 'string') {
      out.name = FORMER_PLAYER;
      if ('notebook' in out) delete out.notebook;
      if (typeof out.avatar === 'string' && !isPresetAvatar(out.avatar))
        out.avatar = DEFAULT_AVATAR;
    }
    return out;
  };
  return walk(value);
}

type Seat = { player: string; name: string };

/**
 * An open table's state (or a rewind snapshot of it) without the account:
 * the recaps of games it played or ran there lose those seats, history
 * snapshots included, and a seat it still holds is anonymised throughout.
 */
function scrubTable(value: Json, past: Map<string, Seat[]>, live?: Seat): Json {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  let out = value as Record<string, Json>;
  if (Array.isArray(out.recaps))
    out = {
      ...out,
      recaps: out.recaps.map((recap) =>
        (past.get((recap as { id?: string } | null)?.id ?? '') ?? []).reduce(
          (next: Json, seat) => anonymiseSeat(next, seat.player, seat.name),
          recap,
        ),
      ),
    };
  if (Array.isArray(out.history))
    out = {
      ...out,
      history: out.history.map((entry) => {
        const before = (entry as { before?: unknown } | null)?.before;
        return typeof before === 'string' && before
          ? {
              ...(entry as object),
              before: JSON.stringify(scrubTable(JSON.parse(before), past)),
            }
          : entry;
      }),
    };
  return live ? anonymiseSeat(out, live.player, live.name) : out;
}

function anonymiseJson(
  text: string,
  seats: { player: string; name: string }[],
) {
  let value: Json = JSON.parse(text);
  for (const seat of seats)
    value = anonymiseSeat(value, seat.player, seat.name);
  return JSON.stringify(value);
}

/** Deletes the account; returns the open tables whose state it changed. */
async function deleteAccountAttempt(db: D1Database, account: string) {
  const now = Date.now();
  const touched: string[] = [];
  // What the account said in any Village Square goes first, while its seats
  // are still linked to it, and with it the words of reports about those
  // seats.
  const statements: D1PreparedStatement[] = [
    ...deleteAuthorStatements(db, account),
    ...reportedSeatStatements(db, account, FORMER_PLAYER),
  ];

  // Finished games: anonymise recap snapshots for every seat this account
  // held, and as Storyteller ("host"), its chat, decisions and name.
  const seats = (
    await db
      .prepare(
        "SELECT gp.game AS game, gp.player AS player, gp.name AS name, g.recap AS recap FROM game_players gp JOIN games g ON g.id = gp.game WHERE gp.account = ? UNION ALL SELECT g.id, 'host', g.host_name, g.recap FROM games g WHERE g.host_account = ?",
      )
      .bind(account, account)
      .all<{
        game: string;
        player: string;
        name: string;
        recap: string | null;
      }>()
  ).results;
  const byGame = new Map<
    string,
    { recap: string; seats: { player: string; name: string }[] }
  >();
  for (const seat of seats) {
    if (!seat.recap) continue;
    const entry = byGame.get(seat.game) ?? { recap: seat.recap, seats: [] };
    entry.seats.push({ player: seat.player, name: seat.name });
    byGame.set(seat.game, entry);
  }
  for (const [game, entry] of byGame)
    statements.push(
      db
        .prepare('UPDATE games SET recap = ? WHERE id = ?')
        .bind(anonymiseJson(entry.recap, entry.seats), game),
    );
  statements.push(
    db
      .prepare(
        'UPDATE game_players SET name = ?, account = NULL WHERE account = ?',
      )
      .bind(FORMER_PLAYER, account),
    db
      .prepare(
        'UPDATE games SET host_name = ?, host_account = NULL WHERE host_account = ?',
      )
      .bind(FORMER_PLAYER, account),
  );

  // Ratings this account gave: keep the stars, drop the comment and the link.
  const gaveRatings = await db
    .prepare('SELECT 1 FROM storyteller_ratings WHERE rater = ? LIMIT 1')
    .bind(account)
    .first();
  if (gaveRatings) {
    const tombstone = 'former-' + crypto.randomUUID();
    statements.push(
      db
        .prepare(
          'INSERT INTO accounts (id, name, email, created) VALUES (?, ?, ?, ?)',
        )
        .bind(tombstone, FORMER_PLAYER, '', now),
      db
        .prepare(
          "UPDATE storyteller_ratings SET rater = ?, comment = '' WHERE rater = ?",
        )
        .bind(tombstone, account),
    );
  }

  // Open tables keep running. Where this account sits as a player (not
  // host), anonymise the seat in the live state and its earlier recaps.
  // Where it has left, a recap of a game it played (or ran) there still
  // holds it: anonymise those recaps alone, since a later player can hold the
  // same seat ID.
  const liveSeats = (
    await db
      .prepare(
        `SELECT s.code AS code, ${SESSION_COLUMNS}, a.player AS player FROM account_seats a JOIN sessions s ON s.code = a.code WHERE a.account = ? AND a.host = 0`,
      )
      .bind(account)
      .all<SessionRow & { code: string; player: string }>()
  ).results;
  const pastSeats = (
    await db
      .prepare(
        `SELECT s.code AS code, ${SESSION_COLUMNS}, p.game AS game, p.player AS player, p.name AS name FROM (SELECT gp.game, gp.player, gp.name, g.code FROM game_players gp JOIN games g ON g.id = gp.game WHERE gp.account = ? UNION ALL SELECT id, 'host', host_name, code FROM games WHERE host_account = ?) p JOIN sessions s ON s.code = p.code WHERE NOT EXISTS (SELECT 1 FROM account_seats a WHERE a.code = s.code AND a.account = ? AND a.host = 1)`,
      )
      .bind(account, account, account)
      .all<
        SessionRow & {
          code: string;
          game: string;
          player: string;
          name: string;
        }
      >()
  ).results;
  const open = new Map<
    string,
    { row: SessionRow; live?: Seat; past: Map<string, Seat[]> }
  >();
  for (const seat of liveSeats)
    open.set(seat.code, {
      row: seat,
      live: { player: seat.player, name: '' },
      past: new Map(),
    });
  for (const seat of pastSeats) {
    const table = open.get(seat.code) ?? { row: seat, past: new Map() };
    const list = table.past.get(seat.game) ?? [];
    list.push({ player: seat.player, name: seat.name });
    table.past.set(seat.game, list);
    open.set(seat.code, table);
  }
  for (const [code, table] of open) {
    const { game } = loadStored(table.row, true);
    const name =
      table.live && game.players.find((p) => p.id === table.live!.player)?.name;
    const live = table.live && name ? { ...table.live, name } : undefined;
    const before = JSON.stringify(game);
    const scrubbed = scrubTable(game, table.past, live) as typeof game;
    if (JSON.stringify(scrubbed) === before) continue;
    Object.assign(game, scrubbed);
    touched.push(code);
    const write = prepareWrite(db, game, table.row.version);
    statements.push(
      write.update,
      ...write.after,
      // Abort the entire account deletion if a concurrent core action won.
      // The malformed JSON is evaluated only when this write did not apply.
      db
        .prepare(
          `SELECT json('account deletion conflict') WHERE NOT (${write.guard})`,
        )
        .bind(...write.guardBindings),
    );
    const snapshots = (
      await db
        .prepare('SELECT id, state FROM session_snapshots WHERE code = ?')
        .bind(code)
        .all<{ id: string; state: string }>()
    ).results;
    for (const snapshot of snapshots) {
      const state = JSON.stringify(
        scrubTable(JSON.parse(snapshot.state), table.past, live),
      );
      if (state !== snapshot.state)
        statements.push(
          db
            .prepare(
              'UPDATE session_snapshots SET state = ? WHERE code = ? AND id = ?',
            )
            .bind(state, code, snapshot.id),
        );
    }
  }

  statements.push(
    db
      .prepare(
        "UPDATE player_reports SET target_account = NULL, target_seat = NULL, target_name = ?, content = '', note = '', resolution = NULL WHERE target_account = ?",
      )
      .bind(FORMER_PLAYER, account),
    db
      .prepare(
        // A table code is used again: a seat's reports are those made since
        // its own table was created.
        "UPDATE player_reports SET reporter_account = NULL, reporter_seat = NULL, note = '' WHERE reporter_account = ? OR EXISTS (SELECT 1 FROM account_seats a JOIN sessions s ON s.code = a.code WHERE a.account = ? AND a.code || ':' || a.player = player_reports.reporter_seat AND player_reports.created >= s.created)",
      )
      .bind(account, account),
    db
      .prepare(
        'UPDATE player_reports SET resolved_by = NULL WHERE resolved_by = ?',
      )
      .bind(account),
    db
      .prepare(
        'DELETE FROM members WHERE EXISTS (SELECT 1 FROM account_seats a WHERE a.account = ? AND a.code = members.code AND a.player = members.player)',
      )
      .bind(account),
    db
      .prepare(
        'DELETE FROM sessions WHERE code IN (SELECT code FROM account_seats WHERE account = ? AND host = 1)',
      )
      .bind(account),
    db.prepare('DELETE FROM oauth_flows WHERE account = ?').bind(account),
    // Feedback text can hold personal details; it goes with the account.
    db
      .prepare('DELETE FROM feedback_submissions WHERE account = ?')
      .bind(account),
    // Editor rights and unpublished drafts go with the account.
    // Published text versions stay (official content), shown as a deleted account.
    db.prepare('DELETE FROM text_editors WHERE account = ?').bind(account),
    db.prepare('DELETE FROM claim_testers WHERE account = ?').bind(account),
    db.prepare('DELETE FROM ui_text_drafts WHERE editor = ?').bind(account),
    db.prepare('DELETE FROM ai_game_pairs WHERE admin = ?').bind(account),
    db
      .prepare('UPDATE ai_games SET log_by = NULL WHERE log_by = ?')
      .bind(account),
    db.prepare('UPDATE ai_runs SET admin = NULL WHERE admin = ?').bind(account),
    db.prepare('DELETE FROM accounts WHERE id = ?').bind(account),
  );
  await db.batch(statements);
  return touched;
}

/**
 * Deletes or anonymises everything tied to the account. Returns the codes of
 * open tables whose stored state changed: notify each, since the table
 * object caches its state.
 */
export async function deleteAccountData(
  db: D1Database,
  account: string,
): Promise<string[]> {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await deleteAccountAttempt(db, account);
    } catch (error) {
      if (!isPartConflict(error) && !/malformed JSON/.test(String(error)))
        throw error;
    }
  }
  throw new UserError(
    'The table changed. Please try deleting your account again.',
  );
}
