import { PATTERNS, type Pattern } from '@/lib/rite/types';
import {
  DIFFICULTIES,
  DIFFICULTY_LEVEL,
  isLevel,
  type Level,
  type PuzzleDifficulty,
} from '@/lib/rite/levels';
import { CASES } from '@/lib/rite/edition';
import type { AttemptView, PuzzleSource } from '@/lib/puzzles/types';

/** The puzzle an address asks to play; a free one is named by its seed. */
export type PuzzleAddress =
  | (Extract<PuzzleSource, { source: 'free' }> & { seed: string })
  // A puzzle at a table has no address: it opens over the table's own page.
  | Exclude<PuzzleSource, { source: 'free' | 'table' }>;

/** A level from a link or the browser's memory: a number or an old name. */
export const levelFrom = (level: string | null, name: string | null) => {
  if (isLevel(Number(level))) return Number(level) as Level;
  return DIFFICULTIES.includes(name as PuzzleDifficulty)
    ? DIFFICULTY_LEVEL[name as PuzzleDifficulty]
    : undefined;
};
/** A game from a link or the browser's memory. */
export const gameFrom = (pattern: string | null) =>
  pattern && Object.hasOwn(PATTERNS, pattern)
    ? (pattern as Pattern)
    : undefined;
const whole = (text: string | null) => {
  const value = Number(text ?? undefined);
  return Number.isSafeInteger(value) && value >= 0 ? value : undefined;
};

/** The puzzle an address names, or null for the Puzzle Room itself. */
export function readAddress(search: string): PuzzleAddress | null {
  const query = new URLSearchParams(search);
  const challenge = query.get('challenge');
  if (challenge) return { source: 'challenge', challenge };
  const save = query.get('saved');
  if (save) return { source: 'saved', save };
  const campaign = gameFrom(query.get('campaign'));
  if (campaign)
    return {
      source: 'campaign',
      pattern: campaign,
      stage: whole(query.get('stage')) ?? 1,
    };
  const seed = query.get('seed')?.trim();
  if (!seed) return null;
  return {
    source: 'free',
    pattern: gameFrom(query.get('pattern')) ?? 'board',
    level: levelFrom(query.get('level'), query.get('difficulty')) ?? 1,
    seed,
    ...(query.has('practice') ? { practice: true } : {}),
    revision: whole(query.get('revision')),
    ...(whole(query.get('edition')) === CASES ? { edition: CASES } : {}),
  };
}

/** The address of a puzzle: a free one's is its replay link. */
export function puzzleUrl(address: PuzzleAddress) {
  const url = new URL('/puzzles', window.location.origin);
  const query: Record<string, string> =
    address.source === 'challenge'
      ? { challenge: address.challenge }
      : address.source === 'saved'
        ? { saved: address.save }
        : address.source === 'campaign'
          ? { campaign: address.pattern, stage: String(address.stage) }
          : {
              pattern: address.pattern,
              level: String(address.level),
              seed: address.seed,
              ...(address.practice ? { practice: '1' } : {}),
              ...(address.revision === undefined
                ? {}
                : { revision: String(address.revision) }),
              ...(address.edition === undefined
                ? {}
                : { edition: String(address.edition) }),
            };
  url.search = new URLSearchParams(query).toString();
  return url;
}

/** Where an attempt's puzzle is found again. */
export function addressOf(attempt: AttemptView): PuzzleAddress {
  const { pattern, level, seed, revision, edition, stage, save } = attempt;
  if (attempt.source === 'challenge' && attempt.challenge)
    return { source: 'challenge', challenge: attempt.challenge };
  if (attempt.source === 'campaign')
    return { source: 'campaign', pattern, stage: stage ?? 1 };
  if (attempt.source === 'saved' && save) return { source: 'saved', save };
  return {
    source: 'free',
    pattern,
    level,
    seed,
    revision,
    ...(attempt.practice ? { practice: true } : {}),
    ...(edition ? { edition } : {}),
  };
}
