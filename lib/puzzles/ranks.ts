import { UserError } from '../http/response.ts';
import { readPicture } from '../game/avatars.ts';
import { shownName, withProfile } from '../social/names.ts';
import { isGame, isScored } from './games.ts';
import type { RankList, RankRow } from './types.ts';

/**
 * The Leaderboard's scores. `at` says when a player reached the value: for a
 * record the earliest solve worth it, for the rest the latest solve. The two
 * averages are for an app that still asks for them; no screen shows them.
 */
const metrics = {
  best: { value: 'MAX(total)', order: 'DESC', least: 1, at: 'total' },
  fastest: { value: 'MIN(active)', order: 'ASC', least: 1, at: 'active' },
  total: { value: 'SUM(total)', order: 'DESC', least: 1, at: null },
  average: { value: 'AVG(total)', order: 'DESC', least: 5, at: null },
  time: { value: 'AVG(active)', order: 'ASC', least: 5, at: null },
};

/** Whether Global leaves this player out because of their own setting. */
async function unlisted(db: D1Database, me: string) {
  const row = await db
    .prepare(
      "SELECT 1 FROM account_settings WHERE account=? AND stats_visibility='public'",
    )
    .bind(me)
    .first();
  return !row;
}

/** One page of the Leaderboard, and where the asking player stands on it. */
export async function ranks(
  db: D1Database,
  me: string | null,
  query: URLSearchParams,
): Promise<RankList> {
  const pattern = query.get('pattern');
  const key = query.get('metric') ?? 'best';
  const level = Number(query.get('level'));
  const page = Number(query.get('page'));
  const scope = query.get('players') ?? 'friends';
  if (
    !isGame(pattern) ||
    !isScored(pattern) ||
    !Object.hasOwn(metrics, key) ||
    !Number.isInteger(level) ||
    level < 0 ||
    level > 10 ||
    !Number.isSafeInteger(page) ||
    page < 0 ||
    page > 100000 ||
    !['friends', 'everyone'].includes(scope)
  )
    throw new UserError('Choose a ranking.');
  const { value, order, least, at } = metrics[key as keyof typeof metrics];
  // Only eligible attempts enter the ranking index.
  const visibility =
    scope === 'everyone'
      ? "s.stats_visibility='public'"
      : `(g.account=?1 OR (COALESCE(s.stats_visibility,'friends')!='private' AND g.account IN (SELECT other FROM links WHERE status='accepted')))`;
  const { results } = await db
    .prepare(`WITH links AS (
SELECT addressee AS other,status FROM friendships WHERE requester=?1
UNION ALL SELECT requester,status FROM friendships WHERE addressee=?1),
eligible AS NOT MATERIALIZED (SELECT account,total,COALESCE(score_ms,active) AS active,solved FROM puzzle_attempts WHERE pattern=?2 AND account IS NOT NULL AND replay=0 AND guest_solve IS NULL AND source!='campaign' AND ref IS NOT 'practice' AND total IS NOT NULL AND (?3=0 OR level=?3)),
grouped AS (SELECT account,${value} AS value,MAX(solved) AS latest FROM eligible GROUP BY account HAVING COUNT(*)>=${least}),
visible AS (SELECT g.account,g.value,${at ? `(SELECT MIN(e.solved) FROM eligible e WHERE e.account=g.account AND e.${at}=g.value)` : 'g.latest'} AS reached
FROM grouped g LEFT JOIN account_settings s ON s.account=g.account
WHERE ${visibility} AND g.account NOT IN (SELECT other FROM links WHERE status='blocked')),
placed AS (SELECT account,value,RANK() OVER (ORDER BY value ${order}) AS place,ROW_NUMBER() OVER (ORDER BY value ${order},reached,account) AS position FROM visible)
SELECT ${shownName()} AS name,p.avatar,place,value,position,placed.account IS ?1 AS mine
FROM placed JOIN accounts a ON a.id=placed.account ${withProfile()}
WHERE position BETWEEN ?4 AND ?5 OR placed.account=?1 ORDER BY position`)
    .bind(me, pattern, level, page * 50 + 1, page * 50 + 51)
    .all<RankRow & { position: number }>();
  const rows: RankRow[] = [];
  let own: RankRow | undefined;
  let more = false;
  for (const { position, ...saved } of results) {
    const row = {
      ...saved,
      ...(saved.avatar !== null && readPicture(saved.avatar)),
    };
    if (position === page * 50 + 51) more = true;
    if (position > page * 50 && position <= page * 50 + 50) rows.push(row);
    if (row.mine) own = row;
  }
  const hidden =
    scope === 'everyone' && !!me && !own && (await unlisted(db, me));
  return { rows, own, more, ...(hidden ? { hidden } : {}) };
}
