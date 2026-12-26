// What a friend card shows beyond the name, for every friend at once: one
// query, however many friends there are.
import { database } from '@/db';
import { ONLINE_FOR } from '@/lib/accounts/presence';
import { canView, defaultPrivacy, type Visibility } from './privacy-options';
import { levelProgress, STARTING_ELO } from './progression';
import { ratio } from './stats';

/** Missing, never zero, when the friend keeps them private. */
export type FriendFigures = {
  level?: number;
  elo?: number;
  peakElo?: number;
  /** Percent of games won; null before a first game. */
  winRate?: number | null;
};
export type FriendPresence = {
  online: boolean;
  /** When they were last here; missing when unknown or hidden. */
  lastSeen?: number;
};

type Row = {
  account: string;
  lastSeen: number | null;
  visible: number | null;
  stats: Visibility | null;
  played: number | null;
  wins: number | null;
  xp: number;
  elo: number | null;
  peak: number | null;
};

export async function friendFigures(me: string, now: number) {
  const { results } = await database()
    .prepare(
      `WITH friend AS (
         SELECT CASE WHEN requester=?1 THEN addressee ELSE requester END AS account
         FROM friendships WHERE status='accepted' AND (requester=?1 OR addressee=?1)
       ), game AS (
         SELECT p.account,p.won,p.base_xp+p.mvp_xp AS xp,
           ?2+SUM(p.elo_delta) OVER (PARTITION BY p.account ORDER BY g.ended,g.id) AS elo,
           p.elo_delta AS delta
         FROM game_players p JOIN games g ON g.id=p.game
         WHERE p.account IN (SELECT account FROM friend)
       ), played AS (
         SELECT account,COUNT(*) AS played,SUM(won) AS wins,SUM(xp) AS xp,?2+SUM(delta) AS elo,MAX(elo) AS peak
         FROM game GROUP BY account
       ), hosted AS (
         SELECT host_account AS account,SUM(host_xp) AS xp FROM games
         WHERE host_account IN (SELECT account FROM friend) GROUP BY host_account
       )
       SELECT f.account,p.last_seen AS lastSeen,p.online_visible AS visible,s.stats_visibility AS stats,
         played.played,played.wins,played.elo,played.peak,
         COALESCE(played.xp,0)+COALESCE(hosted.xp,0)+COALESCE(granted.xp_offset,0) AS xp
       FROM friend f
       LEFT JOIN account_profiles p ON p.account=f.account
       LEFT JOIN account_settings s ON s.account=f.account
       LEFT JOIN played ON played.account=f.account
       LEFT JOIN hosted ON hosted.account=f.account
       LEFT JOIN admin_progression granted ON granted.account=f.account`,
    )
    .bind(me, STARTING_ELO)
    .all<Row>();
  return new Map(
    results.map((r) => [r.account, { ...presence(r, now), ...figures(r) }]),
  );
}

function presence(r: Row, now: number): FriendPresence {
  // A player with no profile row yet has never been recorded.
  if (!r.visible || !r.lastSeen) return { online: false };
  return { online: r.lastSeen > now - ONLINE_FOR, lastSeen: r.lastSeen };
}

function figures(r: Row): FriendFigures {
  if (!canView(r.stats ?? defaultPrivacy.stats, 'friends')) return {};
  return {
    level: levelProgress(r.xp).level,
    elo: r.elo ?? STARTING_ELO,
    peakElo: Math.max(STARTING_ELO, r.peak ?? STARTING_ELO),
    winRate: ratio(r.wins ?? 0, r.played ?? 0),
  };
}
