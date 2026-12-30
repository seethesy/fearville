// A second opinion on enjoyment, from outside the app: the questions that can
// go with a download, and the file of marks a reader makes of them. The app
// asks no language model anything. An admin has one read the logs and loads
// what it returns. A mark is shown beside the score and never counts in it.
import { UserError } from '../http/response.ts';
import { PART_IDS, PARTS, type Part } from './enjoyment.ts';

/**
 * The version of the questions below. Raise it with any change to what they
 * ask. The marks of two versions answer two things, so no average takes both.
 */
export const QUESTIONS = 1;
/** How often a reader marks each game, to see how steady the marks are. */
export const READINGS = 3;
export const MOST_MARK = 5;
/** What one file may hold. */
export const MOST_MARKED = 100;
export const MARKS_SIZE = 1_000_000;
const WHY = 1000;
const MODEL = 100;
const FORMAT = 'fearville-ai-game-marks';

/** What is asked about each part of the score. */
const ASKS: Record<Part, string> = {
  suspense:
    'Could the next night or the next vote still change everything, and for how long did that stay so?',
  surprise:
    'Did something come out that turned what the players had believed until then?',
  agency:
    'Did the choices of the players decide the game, and not chance or the rules alone?',
  social:
    'Did the talk matter: claims that were believed, lies that worked, accusations that landed?',
  presence:
    'Did most players have something to do until the end, the dead among them too?',
  mastery:
    'Did it pay off to read clues, votes and players well, and to use an ability well?',
  fairness: 'Did both sides still have a real chance late in the game?',
};
const SCALE = [
  'not at all',
  'hardly',
  'a little',
  'a fair amount',
  'a lot',
  'as much as a game can',
];

export type Mark = {
  mark: number;
  /** The event of the log that earned it. */
  event: number;
  why: string;
};
export type Reading = Record<Part, Mark>;
/** One game of a file: its readings, or why it is refused. */
export type Marked = { game: number; readings: Reading[] };
export type MarksFile = {
  questions: number;
  model: string;
  games: (Marked | Refusal)[];
};
export type Refusal = { game: string; why: string };

/** The file that goes with the logs, for a reader who knows nothing else. */
export function questionFile(): string {
  const example = {
    format: FORMAT,
    questions: QUESTIONS,
    model: 'the name of the model that read the logs',
    games: [
      {
        game: 146,
        readings: Array.from({ length: READINGS }, (_, i) =>
          Object.fromEntries(
            PART_IDS.map((p, j) => [
              p,
              {
                mark: (i + j) % (MOST_MARK + 1),
                event: 12 + j * 9,
                why: 'One sentence.',
              },
            ]),
          ),
        ),
      },
    ],
  };
  return `# How much would people have enjoyed these games? Questions, version ${QUESTIONS}

You have this file and the log of one or more games of Fearville. Read each game and mark it, then return one file. Nothing else is needed.

## The game

Fearville is played by 5 to 20 people around a table, each with a secret role. The Good side has to find the Horror and execute it by vote. The Evil side is the Horror and its helpers: they know each other, lie, and win when too few Good players are left. At night, roles with an ability use it and people die. By day everybody talks, accuses and votes. An AI Storyteller runs the game and answers each ability. An ability that is not working can be told something false.

Every player in these logs was a computer player. Mark how much people would have enjoyed playing the game that the log tells.

## What to do

1. Read the whole log of a game, from the first night to the result.
2. Give each of the ${PART_IDS.length} parts below a mark for the table as a whole: a whole number from 0 to ${MOST_MARK}.
3. With each mark, name the one event that shows best why. Every event has a number. In \`game-146.md\` it stands at the start of the line, such as #212. In \`game-146.json\` it is the \`n\` of the event. It has to be in the log of that same game. For a low mark, name an event that shows what was missing.
4. Say why in one sentence of at most 300 characters.
5. Then read the game again from the start and mark it anew, without looking at the marks you gave before. Do so until you have ${READINGS} readings of each game. They may differ. Do not make them agree, and do not average them.
6. A log may end with an estimate of enjoyment that the app worked out by itself. Leave it out of account.

## The marks

${SCALE.map((says, i) => `- ${i}: ${says}`).join('\n')}

## The parts

${PART_IDS.map((p) => `- \`${p}\` (${PARTS[p].name}): ${ASKS[p]}`).join('\n')}

## What to return

Return one JSON file, and no text around it. It holds every game you read, at most ${MOST_MARKED} of them, by its number: that of "AI game 146" at the top of its log. Each game has ${READINGS} readings and each reading has all ${PART_IDS.length} parts. Keep \`format\` and \`questions\` as they are here, and put the name of the model that read the logs in \`model\`. The marks, events and reasons below only show the form.

\`\`\`json
${JSON.stringify(example, null, 1)}
\`\`\`
`;
}

// -------------------------------------------------------------- reading it

type Fields = Record<string, unknown>;
const fields = (v: unknown): Fields | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Fields) : null;
const whole = (v: unknown, least: number, most: number): v is number =>
  Number.isSafeInteger(v) && Number(v) >= least && Number(v) <= most;

/** The mark a reading gives a part, or what is wrong with it. */
function readMark(given: unknown, part: Part, reading: number): Mark | string {
  const at = `Reading ${reading}`;
  const { name } = PARTS[part];
  const m = fields(given);
  if (!m) return `${at} has no mark for ${name}.`;
  if (!whole(m.mark, 0, MOST_MARK))
    return `${at} has no whole number from 0 to ${MOST_MARK} for ${name}.`;
  if (!whole(m.event, 1, Number.MAX_SAFE_INTEGER))
    return `${at} names no event for ${name}.`;
  if (typeof m.why !== 'string' || !m.why.trim())
    return `${at} does not say why for ${name}.`;
  if (m.why.length > WHY)
    return `${at} says why for ${name} in more than ${WHY} characters.`;
  return { mark: m.mark, event: m.event, why: m.why.trim() };
}
/** One game of the file. `seen` are the ones before it. */
function readGame(v: unknown, seen: Set<number>): Marked | Refusal {
  const g = fields(v);
  const id = g?.game;
  if (!g || !whole(id, 1, Number.MAX_SAFE_INTEGER))
    return {
      game:
        typeof id === 'string' || typeof id === 'number'
          ? String(id).slice(0, 20)
          : '',
      why: 'It has no game number.',
    };
  const refused = (why: string) => ({ game: String(id), why });
  if (seen.has(id)) return refused('It is in the file twice.');
  seen.add(id);
  if (!Array.isArray(g.readings) || g.readings.length !== READINGS)
    return refused(
      `It needs ${READINGS} readings and has ${Array.isArray(g.readings) ? g.readings.length : 0}.`,
    );
  const readings: Reading[] = [];
  for (const [i, given] of (g.readings as unknown[]).entries()) {
    const reading = {} as Reading;
    for (const p of PART_IDS) {
      const mark = readMark(fields(given)?.[p], p, i + 1);
      if (typeof mark === 'string') return refused(mark);
      reading[p] = mark;
    }
    readings.push(reading);
  }
  return { game: id, readings };
}
const notMarks = (why: string) =>
  new UserError(`This is not a file of marks: ${why}`);
/**
 * The marks in a file. One that is not in the format is refused as a whole;
 * a game with something wrong in it is refused by itself.
 */
export function readMarks(text: string): MarksFile {
  if (text.length > MARKS_SIZE)
    throw new UserError('The file is too large. Load at most 1 MB at a time.');
  let file: Fields | null;
  try {
    // A reader may put it between the marks of a code block.
    file = fields(
      JSON.parse(
        text.trim().replace(/^```\w*\s*\n([^]*?)\n\s*```$/, '$1'),
      ) as unknown,
    );
  } catch {
    throw notMarks('it is not JSON.');
  }
  if (file?.format !== FORMAT)
    throw notMarks('it does not say that it is one.');
  if (!whole(file.questions, 1, QUESTIONS))
    throw notMarks('it answers no version of the questions known here.');
  const model = typeof file.model === 'string' ? file.model.trim() : '';
  if (!model || model.length > MODEL)
    throw notMarks('it does not name the model that read the logs.');
  if (!Array.isArray(file.games) || !file.games.length)
    throw notMarks('it has no games.');
  if (file.games.length > MOST_MARKED)
    throw new UserError(`Load the marks of ${MOST_MARKED} games at a time.`);
  const seen = new Set<number>();
  return {
    questions: file.questions,
    model,
    games: (file.games as unknown[]).map((g) => readGame(g, seen)),
  };
}

/** The mark that names an event which is not in the log, or ''. */
export function strayEvent(
  readings: readonly Reading[],
  known: ReadonlySet<number>,
): string {
  for (const [i, reading] of readings.entries())
    for (const p of PART_IDS)
      if (!known.has(reading[p].event))
        return `Reading ${i + 1} names event ${reading[p].event} for ${PARTS[p].name}, which is not in its log.`;
  return '';
}

// ---------------------------------------------------------- what they come to

export type Spread = { mean: number; low: number; high: number };
/** What the readings gave a part: on average, and from the least to the most. */
export function spreadOf(readings: readonly Reading[], part: Part): Spread {
  const marks = readings.map((r) => r[part].mark);
  return {
    mean: marks.reduce((a, b) => a + b, 0) / marks.length,
    low: Math.min(...marks),
    high: Math.max(...marks),
  };
}
const hundredth = (n: number) => Math.round(n * 100) / 100;
/** The average of each part, and how far apart its readings were on average. */
export function summed(readings: readonly Reading[]): {
  parts: Record<Part, number>;
  spread: number;
} {
  const all = PART_IDS.map((p) => spreadOf(readings, p));
  return {
    parts: Object.fromEntries(
      PART_IDS.map((p, i) => [p, hundredth(all[i].mean)]),
    ) as Record<Part, number>,
    spread: hundredth(
      all.reduce((n, s) => n + s.high - s.low, 0) / PART_IDS.length,
    ),
  };
}

/** What came of loading a file. */
export type Loaded = {
  taken: number[];
  replaced: number[];
  /** Loaded before, word for word. */
  same: number[];
  /** They have other marks, which an admin has to agree to replace. */
  waiting: number[];
  /** Taken or replaced without a log to check their events against. */
  unchecked: number[];
  refused: Refusal[];
};
