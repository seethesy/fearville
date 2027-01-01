// The D1 statements of game progression: the snapshot a game starts with,
// the result it ends with and what later changes that result. Each takes
// the database it runs on, so the same SQL runs on any D1.
import { recapOf } from '../game/lobby.ts';
import { startsRated } from '../game/rated.ts';
import { role, type Game } from '../game/types.ts';
import { alignmentOf, deriveResult, gameID } from './derive.ts';
import {
  BASE_XP,
  eloChange,
  mvpShares,
  snapshotRatings,
  STARTING_ELO,
} from './progression.ts';

// Called only after the engine accepts starting a game, before its CAS save.
// A game is rated unless its lobby turned that off, or a person runs it while
// the admin's switch leaves rated games to the AI Storyteller (`needsAi`).
// Nothing here blocks a start. Seats that cannot be rated play normally and
// get no Elo change. An unrated game's seats are snapshotted the same way, so
// each keeps its XP and record, but no rating can change. No account is the
// Storyteller of a game the AI Storyteller runs.
export async function prepareProgression(
  db: D1Database,
  g: Game,
  needsAi: boolean,
) {
  if (g.sandbox) {
    g.ranked = false;
    delete g.progression;
    return;
  }
  const ranked = startsRated(g, needsAi);
  g.ranked = ranked;
  const rows = await db
    .prepare(
      `SELECT s.player,s.host,s.account,1000+COALESCE((SELECT SUM(p.elo_delta) FROM game_players p WHERE p.account=s.account),0) AS rating,(SELECT COUNT(*) FROM game_players p JOIN games g ON g.id=p.game WHERE p.account=s.account AND g.ranked=1) AS rankedGames,(SELECT code FROM ranked_seats r WHERE r.account=s.account) AS lockedCode FROM account_seats s JOIN accounts a ON a.id=s.account WHERE s.code=? AND a.role='player' AND a.banned IS NULL`,
    )
    .bind(g.code)
    .all<{
      player: string;
      host: number;
      account: string;
      rating: number;
      rankedGames: number;
      lockedCode: string | null;
    }>();
  const hostAccount = g.automatic
    ? null
    : (rows.results.find((r) => r.host)?.account ?? null);
  const seated = g.players.map(
    (p) => rows.results.find((r) => !r.host && r.player === p.id) ?? null,
  );
  // An account on more than one seat (or on a seat and the Storyteller).
  const uses = new Map<string, number>();
  for (const account of [hostAccount, ...seated.map((r) => r?.account)])
    if (account) uses.set(account, (uses.get(account) ?? 0) + 1);
  const seats = g.players.map((p, i) => {
    const row = seated[i];
    return {
      player: p.id,
      account: row?.account ?? null,
      team: alignmentOf(role(p.role)?.team),
      rating: row?.rating ?? STARTING_ELO,
      rankedGames: row?.rankedGames ?? 0,
      rated:
        !!row &&
        // Already in another rated game in progress: rated there only.
        !(row.lockedCode && row.lockedCode !== g.code) &&
        uses.get(row.account) === 1,
    };
  });
  g.progression = {
    ranked,
    hostAccount,
    seats: snapshotRatings(seats, ranked),
  };
}

// Version guards prevent a delayed poll from restoring a withdrawn result or
// overwriting newer MVP rewards. D1 batches commit the whole result atomically.
export async function recordResult(
  db: D1Database,
  g: Game,
  started: number,
  ended: number,
  version?: number,
) {
  const record = deriveResult(g, started, ended);
  if (!record || g.sandbox) return false;
  const guard =
    'EXISTS (SELECT 1 FROM sessions WHERE code=? AND (? IS NULL OR version=?))';
  const guarded = [g.code, version ?? null, version ?? null];
  const rewards = mvpShares(
    record.seats.map((s) => s.player),
    g.mvpVotes,
    !record.automatic,
  );
  const snapshot = g.progression;
  // A game the AI Storyteller ran has no Storyteller's account, now or
  // later: none is looked up, and writing the result again clears one.
  const host = record.automatic
    ? { account: 'NULL', kept: 'NULL', bound: [] }
    : {
        account:
          "(SELECT id FROM accounts WHERE role='player' AND id=COALESCE(?,(SELECT account FROM account_seats WHERE code=? AND host=1 LIMIT 1)))",
        kept: 'COALESCE(excluded.host_account,games.host_account)',
        bound: [snapshot?.hostAccount ?? null, record.code],
      };
  const statements = [
    db
      .prepare(`INSERT INTO games (id,code,host_account,host_name,winner,reason,players,days,nights,started,ended,script,ranked,host_xp)
    SELECT ?,?,${host.account},?,?,?,?,?,?,?,?,?,?,? WHERE ${guard}
    ON CONFLICT(id) DO UPDATE SET host_account=${host.kept},host_name=excluded.host_name,winner=excluded.winner,reason=excluded.reason,players=excluded.players,days=excluded.days,nights=excluded.nights,ended=excluded.ended,script=excluded.script,ranked=excluded.ranked,host_xp=excluded.host_xp`)
      .bind(
        record.id,
        record.code,
        ...host.bound,
        record.hostName,
        record.winner,
        record.reason,
        record.players,
        record.days,
        record.nights,
        record.started,
        record.ended,
        record.script,
        Number(record.ranked),
        record.hostXp,
        ...guarded,
      ),
  ];
  for (const s of record.seats) {
    const rating = snapshot?.seats.find((p) => p.player === s.player);
    statements.push(
      db
        .prepare(`INSERT INTO game_players (game,player,account,name,role,team,won,alive,role_type,base_xp,mvp_xp,mvp_votes,rating_before,opponent_rating,team_rating,elo_delta)
      SELECT ?,?,(SELECT id FROM accounts WHERE role='player' AND id=COALESCE(?,(SELECT account FROM account_seats WHERE code=? AND player=? AND host=0 LIMIT 1))),?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${guard}
      ON CONFLICT(game,player) DO UPDATE SET account=COALESCE(excluded.account,game_players.account),name=excluded.name,role=excluded.role,team=excluded.team,won=excluded.won,alive=excluded.alive,role_type=excluded.role_type,base_xp=excluded.base_xp,mvp_xp=excluded.mvp_xp,mvp_votes=excluded.mvp_votes,rating_before=excluded.rating_before,opponent_rating=excluded.opponent_rating,team_rating=excluded.team_rating,elo_delta=excluded.elo_delta`)
        .bind(
          record.id,
          s.player,
          rating?.account ?? null,
          record.code,
          s.player,
          s.name,
          s.role,
          s.team,
          Number(s.won),
          Number(s.alive),
          s.roleType,
          BASE_XP * (s.won ? 1.5 : 1),
          rewards[s.player].xp,
          rewards[s.player].votes,
          rating?.rating ?? null,
          rating?.opponentRating ?? null,
          rating?.teamRating ?? null,
          record.ranked && rating ? eloChange(rating, record.winner, s.won) : 0,
          ...guarded,
        ),
    );
  }
  statements.push(
    db.prepare(`UPDATE games SET recap=? WHERE id=? AND ${guard}`).bind(
      JSON.stringify({
        ...recapOf(g, ended),
        id: record.id,
        started: record.started,
      }),
      record.id,
      ...guarded,
    ),
    db
      .prepare(`DELETE FROM ranked_seats WHERE game=? AND ${guard}`)
      .bind(record.id, ...guarded),
  );
  const result = await db.batch(statements);
  return result[0].meta.changes > 0;
}

export async function voidResult(
  db: D1Database,
  code: string,
  started: number,
  version?: number,
) {
  await db
    .prepare(
      'DELETE FROM games WHERE id=? AND EXISTS (SELECT 1 FROM sessions WHERE code=? AND (? IS NULL OR version=?))',
    )
    .bind(gameID(code, started), code, version ?? null, version ?? null)
    .run();
}
export async function isRecorded(
  db: D1Database,
  code: string,
  started: number,
) {
  return !!(await db
    .prepare('SELECT 1 AS present FROM games WHERE id=?')
    .bind(gameID(code, started))
    .first());
}

export async function syncMvp(db: D1Database, g: Game, version?: number) {
  if (g.sandbox) return;
  const recaps: {
    id: string;
    players: { id: string }[];
    votes?: Record<string, string[]>;
    storyteller?: 'ai';
  }[] = [...(g.recaps ?? [])];
  if (g.phase === 'ended')
    recaps.push({
      id: gameID(g.code, g.gameStartedAt ?? 0),
      players: g.players,
      votes: g.mvpVotes,
      ...(g.automatic ? { storyteller: 'ai' as const } : {}),
    });
  const recorded = await db
    .prepare(
      'SELECT p.game,p.player,p.mvp_votes,p.mvp_xp FROM game_players p JOIN games games ON games.id=p.game WHERE games.code=?',
    )
    .bind(g.code)
    .all<{ game: string; player: string; mvp_votes: number; mvp_xp: number }>();
  const existing = new Map(
    recorded.results.map((r) => [`${r.game}:${r.player}`, r]),
  );
  const statements = recaps.flatMap((r) => {
    const rewards = mvpShares(
      r.players.map((p) => p.id),
      r.votes,
      r.storyteller !== 'ai',
    );
    return r.players
      .filter((p) => {
        const row = existing.get(`${r.id}:${p.id}`);
        return (
          row &&
          (row.mvp_votes !== rewards[p.id].votes ||
            row.mvp_xp !== rewards[p.id].xp)
        );
      })
      .map((p) =>
        db
          .prepare(
            'UPDATE game_players SET mvp_xp=?,mvp_votes=? WHERE game=? AND player=? AND (mvp_xp<>? OR mvp_votes<>?) AND EXISTS (SELECT 1 FROM sessions WHERE code=? AND (? IS NULL OR version=?))',
          )
          .bind(
            rewards[p.id].xp,
            rewards[p.id].votes,
            r.id,
            p.id,
            rewards[p.id].xp,
            rewards[p.id].votes,
            g.code,
            version ?? null,
            version ?? null,
          ),
      );
  });
  for (let offset = 0; offset < statements.length; offset += 50)
    await db.batch(statements.slice(offset, offset + 50));
  // Only the votes change in a recorded recap. Account deletion may have
  // anonymised the rest of it, which the table's own copy predates.
  for (const recap of recaps) {
    const votes = JSON.stringify(recap.votes ?? {});
    await db
      .prepare(
        "UPDATE games SET recap=json_set(recap,'$.votes',json(?)) WHERE id=? AND recap IS NOT NULL AND json_extract(recap,'$.votes') IS NOT json(?) AND EXISTS (SELECT 1 FROM sessions WHERE code=? AND (? IS NULL OR version=?))",
      )
      .bind(votes, recap.id, votes, g.code, version ?? null, version ?? null)
      .run();
  }
}
export async function syncResult(
  db: D1Database,
  g: Game,
  started: number,
  now: number,
  version?: number,
  update = false,
) {
  if (g.sandbox) return;
  if (g.phase === 'ended') {
    if (update || !(await isRecorded(db, g.code, started)))
      await recordResult(db, g, started, g.gameEndedAt ?? now, version);
    else await syncMvp(db, g, version);
  } else if (g.night > 0 && (await isRecorded(db, g.code, started)))
    await voidResult(db, g.code, started, version);
}

/**
 * The recaps of recorded games that only the table still holds, as statements
 * that write them to their records. For a table that is about to be deleted:
 * without them those games would lose their detail.
 */
export async function missingRecaps(
  db: D1Database,
  g: Game,
): Promise<D1PreparedStatement[]> {
  if (!g.recaps?.length) return [];
  const { results } = await db
    .prepare('SELECT id FROM games WHERE code=? AND recap IS NULL')
    .bind(g.code)
    .all<{ id: string }>();
  const missing = new Set(results.map((row) => row.id));
  return g.recaps
    .filter((recap) => missing.has(recap.id))
    .map((recap) =>
      db
        .prepare('UPDATE games SET recap=? WHERE id=? AND recap IS NULL')
        .bind(JSON.stringify(recap), recap.id),
    );
}

// Guest seats acquire their existing XP/history when attached, once only.
// A game the AI Storyteller ran never acquires a Storyteller this way.
export async function linkSeatRecords(db: D1Database, account: string) {
  await db.batch([
    db
      .prepare(
        "UPDATE game_players SET account=? WHERE account IS NULL AND EXISTS (SELECT 1 FROM account_seats s JOIN sessions se ON se.code=s.code WHERE s.account=? AND s.host=0 AND s.player=game_players.player AND (game_players.game=s.code || ':' || se.created OR game_players.game=s.code || ':' || json_extract(se.state,'$.gameStartedAt') OR EXISTS (SELECT 1 FROM json_each(se.state,'$.recaps') r WHERE json_extract(r.value,'$.id')=game_players.game AND EXISTS (SELECT 1 FROM json_each(r.value,'$.players') p WHERE json_extract(p.value,'$.id')=s.player)) OR EXISTS (SELECT 1 FROM session_parts sp,json_each(sp.state) r WHERE sp.code=se.code AND sp.part LIKE 'recaps:%' AND json_extract(r.value,'$.id')=game_players.game AND EXISTS (SELECT 1 FROM json_each(r.value,'$.players') p WHERE json_extract(p.value,'$.id')=s.player))))",
      )
      .bind(account, account),
    db
      .prepare(
        "UPDATE games SET host_account=? WHERE host_account IS NULL AND json_extract(games.recap,'$.storyteller') IS NOT 'ai' AND EXISTS (SELECT 1 FROM account_seats s JOIN sessions se ON se.code=s.code WHERE s.account=? AND s.host=1 AND (games.id=s.code || ':' || se.created OR games.id=s.code || ':' || json_extract(se.state,'$.gameStartedAt') OR EXISTS (SELECT 1 FROM json_each(se.state,'$.recaps') r WHERE json_extract(r.value,'$.id')=games.id) OR EXISTS (SELECT 1 FROM session_parts sp,json_each(sp.state) r WHERE sp.code=se.code AND sp.part LIKE 'recaps:%' AND json_extract(r.value,'$.id')=games.id)))",
      )
      .bind(account, account),
  ]);
}

/** What a commit that may change recorded results was: see `settleEffects`. */
export type ResultEffects = {
  /** The phase before the commit. */
  before: Game['phase'];
  /** When the game the commit found began (the table's creation if never). */
  started: number;
  action: string;
  now: number;
};
/** Commits whose result sync (`settleEffects`) can do anything. */
export function effectful(before: Game, next: Game, action: string) {
  return (
    before.phase === 'ended' ||
    next.phase === 'ended' ||
    action === 'mvpVote' ||
    action === 'returnLobby'
  );
}
/**
 * Brings the recorded results in line with the game as it stands after a
 * commit: a game that ended is recorded or updated, a result taken back by
 * a rewind is withdrawn, and MVP votes are carried into the rows they
 * belong to. Running it again changes nothing. `created` is when the table
 * was made.
 */
export async function settleEffects(
  db: D1Database,
  g: Game,
  effects: ResultEffects,
  created: number,
  version?: number,
) {
  if (
    effects.before === 'ended' &&
    g.phase !== 'ended' &&
    effects.action !== 'returnLobby'
  )
    await voidResult(db, g.code, effects.started, version);
  else if (
    effects.action !== 'returnLobby' &&
    (g.phase === 'ended' || effects.before === 'ended')
  )
    await syncResult(
      db,
      g,
      g.gameStartedAt ?? created,
      effects.now,
      version,
      true,
    );
  if (effects.action === 'mvpVote' || effects.action === 'returnLobby')
    await syncMvp(db, g, version);
}
