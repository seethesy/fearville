import { database } from '@/db';
import { role, type Game } from '@/lib/game/types';
import { alignmentOf } from './derive';
import { STARTING_ELO, snapshotRatings } from './progression';

// Called only after the engine accepts starting a game, before its CAS save.
// FEAR-72: every non-sandbox game is rated and nothing here blocks a start.
// Seats that cannot be rated play normally and get no Elo change.
export async function prepareProgression(g: Game) {
  if (g.sandbox) {
    g.ranked = false;
    delete g.progression;
    return;
  }
  g.ranked = true;
  const rows = await database()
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
  const hostAccount = rows.results.find((r) => r.host)?.account ?? null;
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
    ranked: true,
    hostAccount,
    seats: snapshotRatings(seats, true),
  };
}
