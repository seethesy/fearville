import type { RoomPuzzle } from './room-deals.ts';
import { challengeBoard } from './challenges.ts';
import { scorePuzzle, scoreVersion } from './score.ts';
import type { AnyFlags } from '../flags/catalog.ts';
import { PUZZLE_GAME_OFF, puzzleGameOn } from '../flags/catalog.ts';
import { UserError } from '../http/response.ts';
import type { GenerationSnapshot } from '../rite/generation-settings.ts';
import type { Level } from '../rite/levels.ts';
import { CASES } from '../rite/edition.ts';
import { createPuzzle, type StandalonePuzzle } from '../rite/puzzle.ts';
import type { Pattern } from '../rite/types.ts';
import { campaignLength, campaignOpen, campaignPuzzle } from './campaign.ts';
import {
  heard,
  reopened,
  SILENCE_MS,
  started,
  stopped,
  type Clock,
} from './clock.ts';
import { playable, playableSource } from './gate.ts';
import { boardKey } from './key.ts';
import { solutionFrom } from './solution.ts';
import {
  answers,
  replay,
  sinceReset,
  startPosition,
  takeStep,
  type OpenPuzzle,
} from './run.ts';
import {
  ATTEMPT_ELSEWHERE,
  ATTEMPT_GONE,
  ATTEMPT_STEP,
  type AttemptNotes,
  type AttemptState,
  type AttemptView,
  type ConcededAnswer,
  type PuzzleSource,
} from './types.ts';

/** Whose attempts: an account's, this browser's as a guest, or both. */
export type Owner = { account: string | null; guest: string | null };
/** Matches an owner's rows, with the account and the guest bound first. */
export const OWNED = '(account=?1 OR (account IS NULL AND guest=?2))';
/** Matches an attempt still to be played on: neither solved nor given up. */
export const UNFINISHED = '(solved IS NULL AND conceded IS NULL)';

const DAY = 24 * 60 * 60 * 1000;
/** An attempt nobody finishes is kept this long after it was last played. */
const UNFINISHED_MS = 30 * DAY;
/** A guest's finished attempts last as long as the cookie that names them. */
export const GUEST_MS = 365 * DAY;
/** Steps since the last reset, in characters. */
const MOST_STEPS = 24_000;

type AttemptRow = Clock & {
  id: string;
  account: string | null;
  source: PuzzleSource['source'];
  ref: string | null;
  pattern: Pattern;
  level: Level;
  seed: string;
  revision: number;
  board_key: string;
  replay: number;
  score: string | null;
  score_ms: number | null;
  puzzle: string;
  steps: string;
  seq: number;
  notes: string;
  moves: number;
  checks: number;
  holder: string;
  solved: number | null;
  /** When the player gave it up; never set with `solved`. */
  conceded: number | null;
  /** When the server last heard about it. */
  updated: number;
};

const gone = () =>
  new UserError(
    'This puzzle is no longer kept. Start a new one.',
    404,
    ATTEMPT_GONE,
  );

/** The puzzle without its answer and without the fewest moves it takes. */
export function openPuzzle(puzzle: StandalonePuzzle | RoomPuzzle): OpenPuzzle {
  if ('answer' in puzzle) {
    const { board } = puzzle;
    return board.game === 'seal' ? { seal: board } : { souls: board };
  }
  const { board, lab, grid, ritual } = puzzle;
  if (board) return { board: { size: board.size, blocks: board.blocks } };
  if (lab) return { lab: { vials: lab.vials } };
  if (grid)
    return {
      grid: {
        ...(grid.scope ? { scope: grid.scope } : {}),
        clues: grid.clues.map(({ id, text, holder, revealNight }) => ({
          id,
          text,
          holder,
          revealNight,
        })),
      },
    };
  const { book, omens, altar, rules } = ritual!;
  return { ritual: { book, omens, altar, rules } };
}
/** The attempt is over: solved, or given up. */
const ended = (row: AttemptRow) => row.solved !== null || row.conceded !== null;
const steps = (text: string) => (text ? text.split(' ') : []);

async function attemptView(
  db: D1Database,
  row: AttemptRow,
): Promise<AttemptView> {
  const saved =
    row.account &&
    (await db
      .prepare('SELECT 1 FROM puzzle_saves WHERE account=? AND board_key=?')
      .bind(row.account, row.board_key)
      .first());
  const puzzle = JSON.parse(row.puzzle) as StandalonePuzzle;
  return {
    id: row.id,
    source: row.source,
    ...(row.source === 'challenge' && row.ref ? { challenge: row.ref } : {}),
    ...(row.ref === 'practice' || puzzle.campaignStage
      ? { practice: true }
      : {}),
    ...(row.source === 'campaign'
      ? { stage: Number(row.ref), stages: campaignLength(row.pattern) }
      : {}),
    ...(row.source === 'saved' && row.ref ? { save: row.ref } : {}),
    pattern: row.pattern,
    level: row.level,
    seed: row.seed,
    revision: row.revision,
    ...(puzzle.edition ? { edition: puzzle.edition } : {}),
    puzzle: openPuzzle(puzzle),
    steps: steps(row.steps),
    notes: JSON.parse(row.notes) as AttemptNotes,
    saved: !!saved,
    ...stateOf(row),
  };
}
const stateOf = (row: AttemptRow): AttemptState => ({
  seq: row.seq,
  moves: row.moves,
  checks: row.checks,
  active: row.active,
  running: row.since !== null,
  solved: row.solved !== null,
  ...(row.conceded !== null ? { conceded: true } : {}),
  ...(row.score
    ? { score: JSON.parse(row.score).points, replayed: !!row.replay }
    : {}),
});

/** The campaign levels of a game this player has solved. */
export async function solvedStages(
  db: D1Database,
  owner: Owner,
  pattern: Pattern,
) {
  const { results } = await db
    .prepare(
      `SELECT DISTINCT ref FROM puzzle_attempts WHERE ${OWNED} AND source='campaign' AND pattern=?3 AND solved IS NOT NULL`,
    )
    .bind(owner.account, owner.guest, pattern)
    .all<{ ref: string }>();
  return new Set(results.map((row) => Number(row.ref)));
}

/**
 * True of an attempt a page has shown. A puzzle whose opening never reached
 * its page is not heard of again, and must not push out one that was played.
 */
export const SHOWN = 'updated>created';
/**
 * Keeps one unfinished free-play puzzle of a game: the last one played. One
 * that is being played on another page or device stays too, until it is left.
 */
const settleFree = (
  db: D1Database,
  owner: Owner,
  pattern: Pattern,
  now: number,
) =>
  db
    .prepare(
      `DELETE FROM puzzle_attempts WHERE ${OWNED} AND source='free' AND pattern=?3 AND ${UNFINISHED} AND (since IS NULL OR since<?4) AND id NOT IN (SELECT id FROM puzzle_attempts WHERE ${OWNED} AND source='free' AND pattern=?3 AND ${UNFINISHED} ORDER BY ${SHOWN} DESC, updated DESC, created DESC LIMIT 1)`,
    )
    .bind(owner.account, owner.guest, pattern, now - SILENCE_MS)
    .run();

/** The edition of an attempt's case (`PuzzleRequest`), or null. */
export const EDITION = "json_extract(puzzle,'$.edition')";

type Opened = { ref: string | null; puzzle: () => Promise<StandalonePuzzle> };
/** What a request asks for, refused when the player may not open it. */
async function opened(
  db: D1Database,
  owner: Owner,
  wanted: PuzzleSource<Pattern>,
  now: number,
  generation: (revision?: number) => Promise<GenerationSnapshot>,
): Promise<Opened & { pattern: Pattern }> {
  if (wanted.source === 'challenge') {
    const row = await challengeBoard(db, owner.account, wanted.challenge, now);
    return {
      pattern: row.pattern,
      ref: wanted.challenge,
      puzzle: async () => JSON.parse(row.puzzle) as StandalonePuzzle,
    };
  }
  if (wanted.source === 'table') {
    const { pattern, level } = wanted;
    const seed = `night-${crypto.randomUUID().slice(0, 12)}`;
    return {
      pattern,
      ref: null,
      puzzle: async () =>
        createPuzzle(
          { pattern, level, seed, edition: CASES },
          await generation(),
        ),
    };
  }
  if (wanted.source === 'free') {
    const { pattern, level, revision } = wanted;
    if (wanted.replayOf) {
      const row = await find(db, owner, wanted.replayOf, now);
      if (!row || !ended(row) || row.source === 'campaign') throw gone();
      const original = JSON.parse(row.puzzle) as StandalonePuzzle;
      return {
        pattern: row.pattern,
        ref: original.campaignStage ? 'practice' : null,
        puzzle: async () => original,
      };
    }
    // A campaign share is practice. It grants no campaign progress.
    if (
      wanted.practice &&
      revision === 0 &&
      wanted.seed?.startsWith('campaign-' + pattern + '-')
    ) {
      const stage = Number(wanted.seed.split('-').at(-1));
      if (
        Number.isInteger(stage) &&
        wanted.seed === 'campaign-' + pattern + '-' + stage
      ) {
        const fixed = campaignPuzzle(pattern, stage);
        return { pattern, ref: 'practice', puzzle: async () => fixed };
      }
    }
    // A new case is one of today's; a replayed one is what its link names.
    const edition = wanted.seed === undefined ? CASES : wanted.edition;
    const seed = wanted.seed ?? `night-${crypto.randomUUID().slice(0, 12)}`;
    return {
      pattern,
      ref: null,
      puzzle: async () =>
        createPuzzle(
          { pattern, level, seed, edition },
          await generation(revision),
        ),
    };
  }
  if (wanted.source === 'campaign') {
    const { pattern, stage } = wanted;
    const puzzle = campaignPuzzle(pattern, stage);
    if (!campaignOpen(stage, await solvedStages(db, owner, pattern)))
      throw new UserError('Solve the level before this one to open it.');
    return { pattern, ref: String(stage), puzzle: async () => puzzle };
  }
  const row = await db
    .prepare(
      'SELECT id,pattern,puzzle FROM puzzle_saves WHERE id=? AND account=?',
    )
    .bind(wanted.save, owner.account)
    .first<{ id: string; pattern: Pattern; puzzle: string }>();
  if (!row)
    throw new UserError('This puzzle is not among your saved puzzles.', 404);
  return {
    pattern: row.pattern,
    ref: row.id,
    puzzle: async () => JSON.parse(row.puzzle) as StandalonePuzzle,
  };
}

/** The attempt this very request left unfinished, if any. */
function unfinished(
  db: D1Database,
  owner: Owner,
  wanted: PuzzleSource,
  { pattern, ref }: { pattern: Pattern; ref: string | null },
  now: number,
) {
  const where = `SELECT * FROM puzzle_attempts WHERE ${OWNED} AND source=?3 AND pattern=?4 AND ${UNFINISHED} AND expires>?5`;
  const order = 'ORDER BY updated DESC LIMIT 1';
  if (wanted.source === 'table')
    return db
      .prepare(`${where} AND level=?6 ${order}`)
      .bind(
        owner.account,
        owner.guest,
        wanted.source,
        pattern,
        now,
        wanted.level,
      )
      .first<AttemptRow>();
  if (wanted.source !== 'free')
    return db
      .prepare(`${where} AND ref=?6 ${order}`)
      .bind(owner.account, owner.guest, wanted.source, pattern, now, ref)
      .first<AttemptRow>();
  if (wanted.seed === undefined || wanted.replayOf) return null;
  return db
    .prepare(
      `${where} AND seed=?6 AND level=?7 AND (?8 IS NULL OR revision=?8) AND ${EDITION} IS ?9 AND ref IS ?10 ${order}`,
    )
    .bind(
      owner.account,
      owner.guest,
      wanted.source,
      pattern,
      now,
      wanted.seed,
      wanted.level,
      wanted.revision ?? null,
      wanted.edition ?? null,
      ref,
    )
    .first<AttemptRow>();
}

/**
 * Opens a puzzle. One the player left unfinished comes back as it was, its
 * clock stopped; any other starts at once.
 */
export async function startAttempt(
  db: D1Database,
  owner: Owner,
  wanted: PuzzleSource,
  {
    holder,
    flags,
    generation,
    now,
  }: {
    /** Names the open page, which alone may move the attempt on. */
    holder: string;
    flags: AnyFlags;
    generation: (revision?: number) => Promise<GenerationSnapshot>;
    now: number;
  },
): Promise<AttemptView> {
  const asked = playableSource(flags, wanted);
  const target = await opened(db, owner, asked, now, generation);
  if (!puzzleGameOn(flags, target.pattern))
    throw new UserError(PUZZLE_GAME_OFF);
  const left = await unfinished(db, owner, wanted, target, now);
  if (left) return reopenAttempt(db, owner, left.id, holder, now);
  const puzzle = await target.puzzle();
  // A challenge or a saved puzzle brings its own game and level.
  playable(flags, puzzle.pattern, puzzle.level);
  const key = await boardKey(puzzle);
  if (wanted.source === 'free')
    await settleFree(db, owner, target.pattern, now);
  const row: AttemptRow = {
    replay: 0,
    score: null,
    score_ms: null,
    id: crypto.randomUUID(),
    account: owner.account,
    source: wanted.source,
    ref: target.ref,
    pattern: puzzle.pattern,
    level: puzzle.level,
    seed: puzzle.seed,
    revision: puzzle.revision,
    board_key: key,
    puzzle: JSON.stringify(puzzle),
    steps: '',
    seq: 0,
    notes: '{}',
    moves: 0,
    checks: 0,
    active: 0,
    since: now,
    holder,
    solved: null,
    conceded: null,
    updated: now,
  };
  // Check and remember the board in the same transaction, including
  // attempts whose free-play slot will later be reused.
  await db.batch([
    db
      .prepare(
        'INSERT INTO puzzle_attempts(id,account,guest,source,ref,pattern,level,seed,revision,board_key,replay,puzzle,since,holder,created,updated,expires) VALUES (?,?,?,?,?,?,?,?,?,?,EXISTS(SELECT 1 FROM puzzle_visits WHERE (account=? OR guest=?) AND board_key=? UNION ALL SELECT 1 FROM puzzle_attempts WHERE (account=? OR guest=?) AND board_key=?),?,?,?,?,?,?)',
      )
      .bind(
        row.id,
        owner.account,
        owner.account ? null : owner.guest,
        row.source,
        row.ref,
        row.pattern,
        row.level,
        row.seed,
        row.revision,
        row.board_key,
        owner.account,
        owner.guest,
        key,
        owner.account,
        owner.guest,
        key,
        row.puzzle,
        row.since,
        row.holder,
        now,
        now,
        now + UNFINISHED_MS,
      ),
    db
      .prepare(
        'INSERT OR IGNORE INTO puzzle_visits(account,guest,board_key,attempt,expires) VALUES (?,?,?,?,?)',
      )
      .bind(
        owner.account,
        owner.guest,
        key,
        row.id,
        owner.account ? null : now + GUEST_MS,
      ),
  ]);
  return attemptView(db, row);
}

const find = (db: D1Database, owner: Owner, id: string, now: number) =>
  db
    .prepare(
      `SELECT * FROM puzzle_attempts WHERE ${OWNED} AND id=?3 AND (expires IS NULL OR expires>?4)`,
    )
    .bind(owner.account, owner.guest, id, now)
    .first<AttemptRow>();

/** How long a finished attempt is kept. */
const keptUntil = (row: AttemptRow, now: number) =>
  row.account ? null : now + GUEST_MS;

/** Matches a row that nothing has changed since it was read. */
const AS_READ = 'id=? AND holder=? AND seq=? AND active=? AND since IS ?';
const asRead = (row: AttemptRow) =>
  [row.id, row.holder, row.seq, row.active, row.since] as const;
const elsewhere = () =>
  new UserError('This puzzle is open somewhere else.', 409, ATTEMPT_ELSEWHERE);
/** Every try met a change made in between. */
const busy = () => new UserError('The puzzle is busy. Try again.', 409);

/**
 * Hands an attempt to the page that opens it, its clock stopped. A solved or
 * conceded one comes back as it ended.
 */
export async function reopenAttempt(
  db: D1Database,
  owner: Owner,
  id: string,
  holder: string,
  now: number,
) {
  for (let tries = 0; tries < 4; tries++) {
    const row = await find(db, owner, id, now);
    if (!row) throw gone();
    if (ended(row)) return attemptView(db, row);
    const clock = reopened(row, now);
    const { meta } = await db
      .prepare(
        `UPDATE puzzle_attempts SET holder=?,active=?,score_ms=?,since=NULL,updated=?,expires=? WHERE ${AS_READ} AND ${UNFINISHED}`,
      )
      .bind(
        holder,
        clock.active,
        (row.score_ms ?? row.active) + (clock.active - row.active),
        now,
        now + UNFINISHED_MS,
        ...asRead(row),
      )
      .run();
    if (meta.changes) return attemptView(db, { ...row, ...clock, holder });
  }
  throw busy();
}

/** One word from the page that is playing. */
export type AttemptWord = {
  id: string;
  holder: string;
  /** How many steps the attempt had before `steps`. */
  from: number;
  steps: string[];
  notes?: AttemptNotes;
  /** Starts or stops the clock; left out, it goes on as it was. */
  run?: boolean;
  /**
   * How much of the time since the server last heard from the page the clock
   * stood still, in milliseconds: said when a pause, or the end of one, could
   * not be sent as it happened.
   */
  idle?: number;
  /** The player goes back to the Puzzle Room. */
  leave?: boolean;
};

/**
 * Takes in what the page has done since it last got through. A request that
 * arrives twice counts once, and one from a page that no longer holds the
 * attempt changes nothing. The time is the server's own: everything since the
 * page was last heard from, while the clock ran. The page can only say that it
 * was idle for some of it, as it does when it pauses.
 */
export async function playAttempt(
  db: D1Database,
  owner: Owner,
  word: AttemptWord,
  now: number,
): Promise<AttemptState> {
  for (let tries = 0; tries < 4; tries++) {
    const row = await find(db, owner, word.id, now);
    if (!row) throw gone();
    if (row.holder !== word.holder) throw elsewhere();
    if (ended(row)) return stateOf(row);
    const next = advance(row, word, now);
    let total = null;
    if (
      next.solved !== null &&
      row.pattern !== 'ritual' &&
      row.source !== 'table'
    ) {
      const puzzle = JSON.parse(row.puzzle) as StandalonePuzzle;
      const points = scorePuzzle(
        row.level,
        next.score_ms ?? next.active,
        puzzle.board?.par ?? puzzle.lab?.par,
        next.moves,
        next.checks,
      );
      next.score = JSON.stringify({
        version: scoreVersion,
        points: {
          ...points,
          ...(next.score_ms !== next.active ? { duration: next.score_ms } : {}),
        },
      });
      total = points.total;
    }
    const { meta } = await db
      .prepare(
        `UPDATE puzzle_attempts SET score_ms=?,score=?,total=?,guest_solve=?,steps=?,seq=?,notes=?,moves=?,checks=?,active=?,since=?,solved=?,updated=?,expires=? WHERE ${AS_READ} AND ${UNFINISHED}`,
      )
      .bind(
        next.score_ms,
        next.score,
        total,
        next.score && !row.account ? 1 : null,
        next.steps,
        next.seq,
        next.notes,
        next.moves,
        next.checks,
        next.active,
        next.since,
        next.solved,
        now,
        next.solved === null ? now + UNFINISHED_MS : keptUntil(row, now),
        ...asRead(row),
      )
      .run();
    // Another request of this page got in between: take it from there.
    if (!meta.changes) continue;
    if (word.leave && row.source === 'free' && next.solved === null)
      await settleFree(db, owner, row.pattern, now);
    return stateOf(next);
  }
  throw busy();
}

/**
 * Gives a puzzle up, and answers how it is solved from where it stood. This is
 * the one way a solution leaves the server, and only for the owner's own
 * attempt once it is stored as conceded. Asked again, it says the same and
 * changes nothing; a puzzle that was solved first stays solved and says
 * nothing. The page sends its last steps before it asks (`AttemptLine`).
 *
 * The search runs here and not in the page, so that one answer serves every
 * game; `solutionFrom` bounds it.
 */
export async function concedeAttempt(
  db: D1Database,
  owner: Owner,
  { id, holder }: { id: string; holder: string },
  now: number,
): Promise<{ state: AttemptState; answer?: ConcededAnswer }> {
  for (let tries = 0; tries < 4; tries++) {
    let row = await find(db, owner, id, now);
    if (!row) throw gone();
    if (row.solved !== null) return { state: stateOf(row) };
    if (row.conceded === null) {
      if (row.holder !== holder) throw elsewhere();
      const clock = stopped(heard(row, now));
      const scoreMs =
        (row.score_ms ?? row.active) + (clock.active - row.active);
      const { meta } = await db
        .prepare(
          `UPDATE puzzle_attempts SET conceded=?,guest_solve=?,active=?,score_ms=?,since=NULL,updated=?,expires=? WHERE ${AS_READ} AND ${UNFINISHED}`,
        )
        .bind(
          now,
          // Like a guest's solve, it never counts for the account it moves to.
          row.account ? null : 1,
          clock.active,
          scoreMs,
          now,
          keptUntil(row, now),
          ...asRead(row),
        )
        .run();
      if (!meta.changes) continue;
      row = { ...row, ...clock, score_ms: scoreMs, conceded: now };
    }
    const puzzle = JSON.parse(row.puzzle) as StandalonePuzzle;
    const played = steps(row.steps);
    const at = replay(puzzle, played, row)?.position ?? startPosition(puzzle);
    return {
      state: stateOf(row),
      answer: { steps: played, solution: solutionFrom(puzzle, at) },
    };
  }
  throw busy();
}

const refused = () =>
  new UserError('That move is not allowed.', 400, ATTEMPT_STEP);

/** The attempt after a word from its page. */
function advance(row: AttemptRow, word: AttemptWord, now: number): AttemptRow {
  if (word.from > row.seq) throw refused();
  const fresh = word.steps.slice(row.seq - word.from);
  // Nothing can be played while the clock stands still. A word that starts it
  // may bring what was played before a pause and could not be sent then.
  if (fresh.length && row.since === null && !word.run) throw refused();
  const puzzle = JSON.parse(row.puzzle) as StandalonePuzzle | RoomPuzzle;
  const visible = openPuzzle(puzzle);
  const before = steps(row.steps);
  let run = replay(visible, before, row);
  for (const step of fresh) {
    run =
      run &&
      takeStep(
        visible,
        run,
        step,
        (at) => !('answer' in puzzle) && answers(puzzle, at),
      );
    if (!run) throw refused();
  }
  const kept = sinceReset([...before, ...fresh]).join(' ');
  if (kept.length > MOST_STEPS)
    throw new UserError(
      'This puzzle has all the moves it can hold. Reset it to go on.',
    );
  // The play clock reconciles delayed offline pauses. Competitive time
  // counts only intervals the server observed while the clock was running.
  const scoreMs =
    (row.score_ms ?? row.active) +
    (row.since === null ? 0 : Math.max(0, now - row.since));
  const idle = (word.idle ?? 0) <= now - row.updated ? word.idle : undefined;
  const clock = word.run
    ? started(row, now, row.updated, idle)
    : heard(row, now, idle);
  return {
    ...row,
    score_ms: scoreMs,
    ...(run?.solved || word.run === false ? stopped(clock) : clock),
    updated: now,
    steps: kept,
    seq: row.seq + fresh.length,
    notes: word.notes ? JSON.stringify(word.notes) : row.notes,
    moves: run?.moves ?? row.moves,
    checks: run?.checks ?? row.checks,
    solved: run?.solved ? now : null,
  };
}

/** What this browser played as a guest becomes the account's. */
export const claimAttempts = (db: D1Database, account: string, guest: string) =>
  db.batch([
    db
      .prepare(
        'UPDATE OR IGNORE puzzle_visits SET account=?,guest=NULL,expires=NULL WHERE guest=?',
      )
      .bind(account, guest),
    db.prepare('DELETE FROM puzzle_visits WHERE guest=?').bind(guest),
    db
      .prepare(
        'UPDATE puzzle_attempts SET replay=1 WHERE guest=? AND EXISTS (SELECT 1 FROM puzzle_visits v WHERE v.account=? AND v.board_key=puzzle_attempts.board_key AND v.attempt<>puzzle_attempts.id)',
      )
      .bind(guest, account),
    db
      .prepare(
        `UPDATE puzzle_attempts SET account=?1,guest=NULL,expires=CASE WHEN ${UNFINISHED} THEN expires ELSE NULL END WHERE account IS NULL AND guest=?2`,
      )
      .bind(account, guest),
  ]);
