import type { SoulsBoard, SealBoard } from './boards/boards.ts';
import {
  startSouls,
  moveSouls,
  soulsSolved,
  type SoulsPlay,
} from './souls/play.ts';
import {
  startSeal,
  moveSeal,
  sealSolved,
  liftedWards,
  type SealPlay,
} from './seal/play.ts';
import { boardSize, boardSolved, slide } from '../rite/board.ts';
import { LOCATIONS, openStreet, validPlacements } from '../rite/grid.ts';
import { labSolved, pour } from '../rite/lab.ts';
import type { StandalonePuzzle } from '../rite/puzzle.ts';
import {
  castSpell,
  spellSolved,
  startSpell,
  type SpellPlay,
  type SpellView,
} from './spell/play.ts';
import { CONTROL_COUNTS } from '../rite/ritual.ts';
import type { Altar, Block, CaseScope, Triple, Vial } from '../rite/types.ts';

/** A puzzle as a player's browser may hold it: no answer, no fewest moves. */
export type OpenPuzzle = {
  souls?: SoulsBoard;
  seal?: SealBoard;
  spell?: SpellView;
  board?: Omit<NonNullable<StandalonePuzzle['board']>, 'par'>;
  lab?: Omit<NonNullable<StandalonePuzzle['lab']>, 'par'>;
  grid?: Omit<NonNullable<StandalonePuzzle['grid']>, 'solution'>;
  ritual?: Omit<NonNullable<StandalonePuzzle['ritual']>, 'target'>;
};
export type Position = {
  souls?: SoulsPlay;
  seal?: SealPlay;
  spell?: SpellPlay;
  blocks: Block[];
  vials: Vial[];
  placements: Triple[];
  altar: Altar;
};
export const startPosition = (puzzle: OpenPuzzle): Position => ({
  ...(puzzle.souls && { souls: startSouls(puzzle.souls) }),
  ...(puzzle.seal && { seal: startSeal(puzzle.seal) }),
  ...(puzzle.spell && { spell: startSpell(puzzle.spell) }),
  blocks: puzzle.board?.blocks ?? [],
  vials: puzzle.lab?.vials ?? [],
  placements: openStreet(puzzle.grid?.scope),
  altar: puzzle.ritual?.altar ?? [],
});

/*
 * What a player does, one short word a step, so that an attempt is stored and
 * sent as its moves and never as positions:
 *   b3:2       Escape: block b3 comes to rest at 2 along its line
 *   v1>v5      Laboratory: vial v1 is poured into v5
 *   =0-3f...   Cases: a pair for each of the five places, west to east, the
 *              suspect and then the activity as one digit in base 36
 *   =4021      Ritual: each control's setting
 *   candle     Spellcaster: a word that is cast, wrong ones left out
 *   u          undo the last move
 *   r          put the puzzle back as it was dealt
 *   c          ask whether the answer is right
 */
export const UNDO = 'u';
export const RESET = 'r';
export const CHECK = 'c';
export const slideStep = (block: Block, to: { x: number; y: number }) =>
  `${block.id}:${block.horiz ? to.x : to.y}`;
export const pourStep = (from: string, to: string) => `${from}>${to}`;
const digit = (value: number) => (value < 0 ? '-' : value.toString(36));
export const placeStep = (placements: Triple[]) =>
  '=' +
  LOCATIONS.map((_, place) => {
    const row = placements.find(({ location }) => location === place);
    return digit(row?.character ?? -1) + digit(row?.activity ?? -1);
  }).join('');
export const altarStep = (altar: Altar) =>
  '=' + altar.map((entry) => entry.value).join('');

/** Where every piece stands, as text: two positions of a puzzle compare by it. */
const written = ({ blocks, vials, placements, altar }: Position) =>
  [
    blocks.map((block) => slideStep(block, block)),
    vials.map((vial) => vial.layers.join('.')),
    placeStep(placements),
    altarStep(altar),
  ].join(' ');
/** Whether the puzzle stands as it was dealt, so that a reset changes nothing. */
export const atStart = (puzzle: OpenPuzzle, at: Position) =>
  at.seal
    ? !at.seal.groups.length
    : at.souls
      ? !at.souls.paths.routes.some(Boolean) &&
        !at.souls.drafts.some((draft) => draft.length)
      : written(at) === written(startPosition(puzzle));

/** An attempt in play: where it stands, and what brought it there. */
export type Run = {
  position: Position;
  /** The positions Undo goes back through, oldest first. */
  trail: Position[];
  moves: number;
  /** Explicit checks; the mistakes on a board that judges itself; the extra
      words of Spellcaster. */
  checks: number;
  /** Only the transition just taken, never an accumulated list to play again. */
  lifted?: string[];
  incorrect?: 'partner' | 'sealed';
  solved: boolean;
};
export const startRun = (puzzle: OpenPuzzle, moves = 0, checks = 0): Run => ({
  position: startPosition(puzzle),
  trail: [],
  moves,
  checks,
  solved: false,
});

function placements(text: string, scope?: CaseScope): Triple[] | null {
  if (!/^=([\da-z-]{2}){5}$/.test(text)) return null;
  const value = (at: number) =>
    text[at] === '-' ? -1 : parseInt(text[at], 36);
  const rows = Array.from({ length: 5 }, (_, location) => ({
    location,
    character: value(1 + location * 2),
    activity: value(2 + location * 2),
  }));
  return validPlacements(rows, scope) ? rows : null;
}
function altar(text: string, now: Altar): Altar | null {
  if (text[0] !== '=' || text.length !== now.length + 1) return null;
  const next = now.map((entry, i) => ({
    ...entry,
    value: Number(text[i + 1]),
  }));
  return next.every(
    ({ control, value }) =>
      Number.isInteger(value) && value >= 0 && value < CONTROL_COUNTS[control],
  )
    ? next
    : null;
}
/** The position after one move, or null when the puzzle does not allow it. */
function moved(puzzle: OpenPuzzle, at: Position, step: string) {
  if (puzzle.board) {
    const [id, to, rest] = step.split(':');
    const block = at.blocks.find((b) => b.id === id);
    if (!block || !/^\d$/.test(to ?? '') || rest !== undefined) return null;
    const move = block.horiz
      ? { block: id, x: Number(to), y: block.y }
      : { block: id, x: block.x, y: Number(to) };
    const blocks = slide(at.blocks, move, boardSize(puzzle.board));
    return blocks && { ...at, blocks };
  }
  if (puzzle.lab) {
    const [from, to, rest] = step.split('>');
    if (!to || rest !== undefined) return null;
    const vials = pour(at.vials, { from, to });
    return vials && { ...at, vials };
  }
  if (puzzle.grid) {
    const next = placements(step, puzzle.grid.scope);
    return next && { ...at, placements: next };
  }
  const next = altar(step, at.altar);
  return next && { ...at, altar: next };
}
/** Solved by where the pieces stand; the other two puzzles are checked. */
const clear = (puzzle: OpenPuzzle, at: Position) =>
  puzzle.board ? boardSolved(at.blocks) : !!puzzle.lab && labSolved(at.vials);
export const canUndo = (puzzle: OpenPuzzle) =>
  !!(puzzle.board || puzzle.lab || puzzle.souls || puzzle.seal);

/** Focus travels with a save, but Undo goes straight to the last edit.
 * Rejections leave the editable prefix where it was. Count each deliberate
 * attempt once, independent of how many times its transcript is replayed. */
function boardStep(puzzle: OpenPuzzle, run: Run, step: string): Run | null {
  const before = run.position;
  let position: Position;
  let history = run.trail;
  let solved = false;
  let edit = false;
  let incorrect: Run['incorrect'];
  if (step === RESET) {
    position = startPosition(puzzle);
    history = [];
  } else if (step === UNDO) {
    const previous = history.at(-1);
    if (!previous) return null;
    position = previous;
    history = history.slice(0, -1);
  } else if (puzzle.souls && before.souls) {
    const souls = moveSouls(puzzle.souls, before.souls, step);
    if (!souls) return null;
    position = { ...before, souls };
    edit =
      souls.drafts !== before.souls.drafts ||
      souls.paths !== before.souls.paths;
    if (souls.warning !== 'unsure') incorrect = souls.warning;
    solved = soulsSolved(souls);
  } else if (puzzle.seal && before.seal) {
    const seal = moveSeal(puzzle.seal, before.seal, step);
    if (!seal) return null;
    position = { ...before, seal };
    edit = seal.groups !== before.seal.groups;
    solved = sealSolved(puzzle.seal, seal);
  } else return null;
  if (edit) {
    const prior = before.souls?.warning
      ? { ...before, souls: { ...before.souls, warning: undefined } }
      : before;
    history = [...history, prior];
  }
  const lifted =
    before.seal && position.seal ? liftedWards(before.seal, position.seal) : [];
  return {
    position,
    trail: history,
    solved,
    lifted,
    incorrect,
    moves: run.moves + Number(edit || step === UNDO),
    checks: run.checks + lifted.length + Number(!!incorrect),
  };
}

/** Only a cast that found something, or a placed word cast again, is a step. */
function cast(view: SpellView, run: Run, word: string): Run | null {
  const before = run.position.spell!;
  const result = castSpell(view, before, word);
  if (result.outcome === 'wrong' || result.play === before) return null;
  return {
    ...run,
    position: { ...run.position, spell: result.play },
    moves: run.moves + Number(result.outcome === 'right'),
    checks: run.checks + Number(result.outcome === 'extra'),
    solved: spellSolved(result.play),
  };
}

/**
 * The attempt after one step, or null when it is not allowed. Every move and
 * every Undo counts as a move; a reset keeps the counts. `right` answers a
 * check: only a server that knows the solution can.
 */
export function takeStep(
  puzzle: OpenPuzzle,
  run: Run,
  step: string,
  right: (at: Position) => boolean = () => false,
): Run | null {
  if (run.solved) return null;
  if (puzzle.souls || puzzle.seal) return boardStep(puzzle, run, step);
  // No Undo, Reset or check: a found word stays where it is.
  if (puzzle.spell) return cast(puzzle.spell, run, step);
  if (step === RESET)
    return { ...run, position: startPosition(puzzle), trail: [] };
  if (step === CHECK)
    return canUndo(puzzle)
      ? null
      : { ...run, checks: run.checks + 1, solved: right(run.position) };
  if (step === UNDO) {
    const position = run.trail.at(-1);
    if (!position || !canUndo(puzzle)) return null;
    return {
      ...run,
      position,
      trail: run.trail.slice(0, -1),
      moves: run.moves + 1,
    };
  }
  const position = moved(puzzle, run.position, step);
  return (
    position && {
      position,
      trail: [...run.trail, run.position],
      moves: run.moves + 1,
      checks: run.checks,
      solved: clear(puzzle, position),
    }
  );
}

/** The steps since the last reset: all that a position and its Undo need. */
export const sinceReset = (steps: readonly string[]) =>
  steps.slice(steps.lastIndexOf(RESET) + 1);

/** An attempt put back from its steps since the last reset and its counts. */
export function replay(
  puzzle: OpenPuzzle,
  steps: readonly string[],
  counts: { moves: number; checks: number },
): Run | null {
  let run: Run | null = startRun(puzzle);
  for (const step of steps) run = run && takeStep(puzzle, run, step);
  return run && { ...run, moves: counts.moves, checks: counts.checks };
}

/** Whether an answer is the puzzle's own. */
export function answers(puzzle: StandalonePuzzle, at: Position) {
  if (puzzle.grid)
    return puzzle.grid.solution.every((right) =>
      at.placements.some(
        (row) =>
          row.location === right.location &&
          row.character === right.character &&
          row.activity === right.activity,
      ),
    );
  return !!puzzle.ritual?.target.every((right) =>
    at.altar.some(
      (entry) => entry.control === right.control && entry.value === right.value,
    ),
  );
}
