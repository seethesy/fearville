import { UserError } from '../http/response.ts';
import { puzzleGameOn, type AnyFlags } from '../flags/catalog.ts';
import { shownName, withProfile } from '../social/names.ts';
import type { Challenge } from './types.ts';
import type { Pattern } from '../rite/types.ts';

/** When a recipient's attempt ended: solved, or given up. */
const done = (row: string) => `COALESCE(${row}.solved,${row}.conceded)`;
const visible = `NOT EXISTS (SELECT 1 FROM friendships b WHERE b.status='blocked' AND ((b.requester=c.sender AND b.addressee=c.recipient) OR (b.requester=c.recipient AND b.addressee=c.sender)))`;
const pending = `c.dismissed IS NULL AND c.expires>?2 AND ${visible} AND NOT EXISTS (SELECT 1 FROM puzzle_attempts r WHERE r.ref=c.id AND r.source='challenge' AND r.account=c.recipient AND ${done('r')}<c.expires)`;
const refused = () => new UserError('That challenge is not available.', 403);
export async function sendChallenges(
  db: D1Database,
  sender: string,
  attempt: string,
  recipients: string[],
  now: number,
) {
  const ids = [...new Set(recipients)];
  if (!ids.length || ids.length > 40) throw refused();
  // Check the entire selection and insert it in one statement.
  const { meta } = await db
    .prepare(`WITH friends AS (
 SELECT DISTINCT value AS recipient FROM json_each(?1)
 WHERE EXISTS(SELECT 1 FROM friendships f WHERE status='accepted' AND ((requester=?2 AND addressee=value) OR (requester=value AND addressee=?2)))
 AND NOT EXISTS(SELECT 1 FROM friendships b WHERE status='blocked' AND ((requester=?2 AND addressee=value) OR (requester=value AND addressee=?2))))
 INSERT INTO puzzle_challenges(id,sender,recipient,board_key,attempt,created,expires)
 SELECT lower(hex(randomblob(16))),?2,f.recipient,t.board_key,t.id,?4,?5 FROM friends f CROSS JOIN puzzle_attempts t
 WHERE (SELECT COUNT(*) FROM friends)=?6 AND t.account=?2 AND t.id=?3 AND t.solved IS NOT NULL AND t.total IS NOT NULL AND t.source!='campaign' AND t.ref IS NOT 'practice' AND json_extract(t.puzzle,'$.campaignStage') IS NULL AND NOT EXISTS (SELECT 1 FROM puzzle_attempts campaign WHERE campaign.account=t.account AND campaign.board_key=t.board_key AND campaign.source='campaign')
 ON CONFLICT(sender,recipient,board_key) DO UPDATE SET id=puzzle_challenges.id`)
    .bind(
      JSON.stringify(ids),
      sender,
      attempt,
      now,
      now + 30 * 86400000,
      ids.length,
    )
    .run();
  if (!meta.changes) throw refused();
}
/** Whom the player has already challenged on this attempt's board. */
export async function challengedFriends(
  db: D1Database,
  me: string,
  attempt: string,
) {
  const { results } = await db
    .prepare(
      `SELECT c.recipient FROM puzzle_challenges c JOIN puzzle_attempts t ON t.board_key=c.board_key WHERE c.sender=?1 AND t.account=?1 AND t.id=?2`,
    )
    .bind(me, attempt)
    .all<{ recipient: string }>();
  return results.map((row) => row.recipient);
}
export const dismissChallenge = (
  db: D1Database,
  me: string,
  id: string,
  now: number,
) =>
  db
    .prepare(
      `UPDATE puzzle_challenges AS c SET dismissed=?2 WHERE c.recipient=?1 AND c.id=?3 AND ${pending}`,
    )
    .bind(me, now, id)
    .run();
export const waitingChallenges = (db: D1Database, me: string, now: number) =>
  db
    .prepare(
      `SELECT COUNT(*) AS n FROM puzzle_challenges c WHERE c.recipient=?1 AND ${pending}`,
    )
    .bind(me, now)
    .first<{ n: number }>();
export async function challengeBoard(
  db: D1Database,
  me: string | null,
  id: string,
  now: number,
) {
  const row = await db
    .prepare(
      `SELECT t.pattern,t.puzzle FROM puzzle_challenges c JOIN puzzle_attempts t ON t.id=c.attempt WHERE c.recipient=?1 AND c.id=?3 AND ${pending}`,
    )
    .bind(me, now, id)
    .first<{ pattern: Pattern; puzzle: string }>();
  if (!row) throw refused();
  return row;
}
export async function challenges(
  db: D1Database,
  me: string,
  now: number,
  flags: AnyFlags,
): Promise<Challenge[]> {
  const { results } = await db
    .prepare(`SELECT c.id,${shownName()} AS name,t.pattern,t.level,t.total AS target,r.total AS result,r.conceded,c.recipient=?1 AS incoming
FROM puzzle_challenges c JOIN puzzle_attempts t ON t.id=c.attempt JOIN accounts a ON a.id=CASE WHEN c.sender=?1 THEN c.recipient ELSE c.sender END ${withProfile()}
LEFT JOIN puzzle_attempts r ON r.id=(SELECT x.id FROM puzzle_attempts x WHERE x.ref=c.id AND x.source='challenge' AND x.account=c.recipient AND ${done('x')}<c.expires ORDER BY ${done('x')},x.id LIMIT 1)
WHERE (c.sender=?1 OR c.recipient=?1) AND c.dismissed IS NULL AND (r.id IS NOT NULL OR (c.expires>?2 AND c.recipient=?1)) AND ${visible}
ORDER BY r.id IS NULL DESC,r.conceded IS NOT NULL,c.created DESC`)
    .bind(me, now)
    .all<
      Omit<Challenge, 'available' | 'incoming' | 'conceded'> & {
        incoming: number;
        conceded: number | null;
      }
    >();
  return results.map(({ conceded, ...row }) => ({
    ...row,
    ...(conceded === null ? {} : { conceded: true }),
    incoming: !!row.incoming,
    available: puzzleGameOn(flags, row.pattern),
  }));
}
