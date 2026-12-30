// The pairs of games an admin compares, in D1: the next one to ask or one
// from before, the answers, and what they say of the score.
import { UserError } from '../http/response.ts';
import { FORMULA, PART_IDS, type Part, type Parts } from './enjoyment.ts';
import { filesOf } from './library.ts';
import type { GameLog } from './log.ts';
import {
  NEEDED,
  nextPair,
  pairsIn,
  verdictOf,
  type Answer,
  type Answered,
  type Suitable,
  type Verdict,
} from './pairs.ts';
import { summaryOfGame, type Summary } from './summary.ts';
import { unpack } from './zip.ts';

/** One pair as the page shows it. It holds no score, part or mark. */
export type Asked = {
  /** Its place among the pairs this admin was asked, from 1. */
  n: number;
  first: number;
  second: number;
  answer: Answer | null;
  /** Null once a log is gone: the answer stays, and cannot be looked at. */
  games: [first: Summary, second: Summary] | null;
};
export type Pairs = {
  /** How many different pairs this admin has answered. */
  answered: number;
  /** The place of the last pair they were asked. */
  last: number;
  pair: Asked | null;
  /** Why there is no pair, for the admin. */
  missing: string;
};

type Row = {
  admin: string;
  n: number;
  first: number;
  second: number;
  answer: Answer;
  parts: string;
};
type Kept = Answered & { admin: string; n: number };
const answersOf = async (db: D1Database, admin?: string): Promise<Kept[]> =>
  (
    await db
      .prepare(
        `SELECT admin,n,first,second,answer,parts FROM ai_game_pairs
         ${admin === undefined ? '' : 'WHERE admin=?'} ORDER BY admin,n`,
      )
      .bind(...(admin === undefined ? [] : [admin]))
      .all<Row>()
  ).results.map((r) => ({
    ...r,
    parts: JSON.parse(r.parts) as Answered['parts'],
  }));

/** How far back games are taken from. */
const NEWEST = 500;
const suitable = async (db: D1Database): Promise<Suitable[]> =>
  (
    await db
      .prepare(
        `SELECT g.id,g.players,${PART_IDS.map((p) => `g.${p}`).join(',')} FROM ai_games g
         WHERE g.state='won' AND g.formula=${FORMULA}
         AND EXISTS (SELECT 1 FROM ai_game_logs l WHERE l.game=g.id AND l.kind='json')
         ORDER BY g.id DESC LIMIT ${NEWEST}`,
      )
      .all<Suitable>()
  ).results;

async function summaries(
  db: D1Database,
  ids: readonly [number, number],
): Promise<Asked['games']> {
  const files = await filesOf(db, ids, 'json');
  const [first, second] = await Promise.all(
    ids.map(async (id) => {
      const file = files.get(`${id}.json`);
      return file
        ? summaryOfGame(JSON.parse(await unpack(file.data)) as GameLog)
        : null;
    }),
  );
  return first && second && [first, second];
}

const missingOf = (games: number, asked: number) =>
  games > 1
    ? 'You have compared every pair there is. Play more games to go on.'
    : asked && !games
      ? 'No finished game has a log any more. Play more games to go on.'
      : `Comparing takes two finished games that have a winner and a log. There is ${games ? 'one' : 'none'}.`;

/** The pair at place `n`, or the next one to ask. */
export async function pairAt(
  db: D1Database,
  admin: string,
  n?: number,
): Promise<Pairs> {
  const kept = await answersOf(db, admin);
  const counts = { answered: pairsIn(kept), last: kept.length };
  const old = kept.find((k) => k.n === n);
  if (old) {
    const { first, second, answer } = old;
    const games = await summaries(db, [first, second]);
    return {
      ...counts,
      pair: { n: old.n, first, second, answer, games },
      missing: '',
    };
  }
  const games = await suitable(db);
  const next = nextPair(admin, kept, games);
  return next
    ? {
        ...counts,
        pair: {
          n: kept.length + 1,
          first: next[0],
          second: next[1],
          answer: null,
          games: await summaries(db, next),
        },
        missing: '',
      }
    : { ...counts, pair: null, missing: missingOf(games.length, kept.length) };
}

/** Each player's parts in the two games, or null when one has none. */
async function partsIn(
  db: D1Database,
  ids: readonly [number, number],
): Promise<Answered['parts'] | null> {
  const { results } = await db
    .prepare(
      `SELECT s.game,${PART_IDS.map((p) => `s.${p}`).join(',')} FROM ai_game_seats s
       JOIN ai_games g ON g.id=s.game WHERE s.game IN (?,?) AND g.state='won' AND g.formula=${FORMULA}
       ORDER BY s.game,s.seat`,
    )
    .bind(...ids)
    .all<{ game: number } & Record<Part, number>>();
  const [first, second] = ids.map((id) =>
    results
      .filter((r) => r.game === id)
      .map((r) => Object.fromEntries(PART_IDS.map((p) => [p, r[p]])) as Parts),
  );
  return first.length && second.length ? [first, second] : null;
}

const elsewhere = () =>
  new UserError(
    'You answered this pair on another page. Here is where you are now.',
    409,
    'AI_PAIR_ANSWERED',
  );
/**
 * Keeps an answer. One to a pair that has one replaces it, so a request sent
 * twice is one answer, and going back can change it.
 */
export async function answerPair(
  db: D1Database,
  admin: string,
  given: Pick<Asked, 'n' | 'first' | 'second'> & { answer: Answer },
  now: number,
): Promise<void> {
  const { n, first, second, answer } = given;
  const changed = await db
    .prepare(
      'UPDATE ai_game_pairs SET answer=?,at=? WHERE admin=? AND n=? AND first=? AND second=?',
    )
    .bind(answer, now, admin, n, first, second)
    .run();
  if (changed.meta.changes) return;
  const parts = first === second ? null : await partsIn(db, [first, second]);
  if (!parts) throw new UserError('One of these games is no longer here.', 404);
  // Only the next place is free. Another page may have taken it by now.
  const kept = await db
    .prepare(
      `INSERT INTO ai_game_pairs(admin,n,first,second,answer,at,parts) SELECT ?,?,?,?,?,?,?
       WHERE (SELECT COUNT(*) FROM ai_game_pairs WHERE admin=?)=?-1 ON CONFLICT DO NOTHING`,
    )
    .bind(admin, n, first, second, answer, now, JSON.stringify(parts), admin, n)
    .run();
  if (!kept.meta.changes) throw elsewhere();
}

/** What the answers say, or how many more pairs it takes. */
export type Results = {
  answered: number;
  /** How many admins they are of. */
  admins: number;
  left: number;
  verdict: Verdict | null;
};
/** Of one admin, or of all of them together. */
export async function resultsOf(
  db: D1Database,
  admin?: string,
): Promise<Results> {
  const kept = await answersOf(db, admin);
  const answered = pairsIn(kept);
  return {
    answered,
    admins: new Set(kept.map((k) => k.admin)).size,
    left: Math.max(0, NEEDED - answered),
    verdict: verdictOf(kept),
  };
}
