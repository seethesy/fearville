import { UserError } from '../http/response.ts';
import { MOST_MARKS, STORED_MARK } from '../rite/case-notes.ts';
import { requestFor } from '../rite/puzzle.ts';
import type { AttemptWord } from './attempts.ts';
import { requireLevel } from './gate.ts';
import { GAME_NAMES, isGame, isTableGame } from './games.ts';
import type { AttemptNotes, PuzzleSource } from './types.ts';

/** The most steps one request may carry; a page sends the rest after it. */
export const STEPS_AT_ONCE = 300;
const CLUES = 60;

type Body = Record<string, unknown>;
const bad = () => new UserError('That puzzle request is not valid.');
/** An id, a holder's name or a clue's: short and plain. */
export function idFrom(value: unknown): string {
  if (typeof value !== 'string' || !/^[\w:.-]{1,64}$/.test(value)) throw bad();
  return value;
}
const count = (value: unknown) => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    throw bad();
  return value;
};
const choice = (value: unknown) => {
  if (value === undefined) return undefined;
  if (typeof value !== 'boolean') throw bad();
  return value;
};

/** A named puzzle of any game of the Puzzle Room, at a level the game has. */
export function roomRequest(raw: unknown) {
  const request = requestFor(raw, GAME_NAMES);
  requireLevel(request.pattern, request.level);
  return request;
}

/** Which puzzle a request asks to open. */
export function sourceFrom(body: Body): PuzzleSource {
  if (body.source === 'challenge')
    return { source: 'challenge', challenge: idFrom(body.challenge) };
  if (body.source === 'saved')
    return { source: 'saved', save: idFrom(body.save) };
  if (body.source === 'campaign') {
    if (!isGame(body.pattern)) throw bad();
    return {
      source: 'campaign',
      pattern: body.pattern,
      stage: count(body.stage),
    };
  }
  if (body.source === 'table') {
    const { pattern, level } = roomRequest({
      pattern: body.pattern,
      level: body.level,
      seed: 'new',
    });
    if (!isTableGame(pattern)) throw bad();
    return { source: 'table', pattern, level };
  }
  if (body.source !== 'free') throw bad();
  // A new puzzle gets its seed from the server.
  const { seed, ...request } = roomRequest(
    body.seed === undefined ? { ...body, seed: 'new' } : body,
  );
  return {
    source: 'free',
    ...request,
    ...(body.practice === true ? { practice: true } : {}),
    ...(body.replayOf === undefined ? {} : { replayOf: idFrom(body.replayOf) }),
    ...(body.seed === undefined ? {} : { seed }),
  };
}

function notesFrom(value: unknown): AttemptNotes | undefined {
  if (value === undefined) return undefined;
  const { marked, squares = [] } = (value ?? {}) as AttemptNotes;
  if (
    !Array.isArray(marked) ||
    marked.length > CLUES ||
    !Array.isArray(squares) ||
    squares.length > MOST_MARKS ||
    !squares.every((mark) => STORED_MARK.test(idFrom(mark)))
  )
    throw bad();
  return { marked: marked.map(idFrom), ...(squares.length ? { squares } : {}) };
}

/** What a page in play reports. */
export function wordFrom(body: Body): AttemptWord {
  const { steps } = body;
  if (
    !Array.isArray(steps) ||
    steps.length > STEPS_AT_ONCE ||
    !steps.every(
      (step): step is string =>
        typeof step === 'string' && /^\S{1,16}$/.test(step),
    )
  )
    throw bad();
  return {
    id: idFrom(body.id),
    holder: idFrom(body.holder),
    from: count(body.from),
    steps,
    notes: notesFrom(body.notes),
    run: choice(body.run),
    idle: body.idle === undefined ? undefined : count(body.idle),
    leave: choice(body.leave),
  };
}
