// Marks from a reader outside the app: the questions that go with a download,
// the file that comes back, and what is taken of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gameZip, recordZip, summaryOf } from '../lib/ai-games/download.ts';
import { PART_IDS, PARTS, type Part } from '../lib/ai-games/enjoyment.ts';
import {
  deleteStatements,
  gameRow,
  library,
  type GameRow,
  type SeatRow,
} from '../lib/ai-games/library.ts';
import type { GameLog } from '../lib/ai-games/log.ts';
import {
  MARKS_SIZE,
  MOST_MARKED,
  questionFile,
  QUESTIONS,
  readMarks,
  READINGS,
  summed,
  type Loaded,
  type Reading,
} from '../lib/ai-games/marks.ts';
import { marksOf, placeMarks } from '../lib/ai-games/marks-store.ts';
import { UserError } from '../lib/http/response.ts';
import { all, PLAYS, stored, unzipped, type Store } from './ai-kept.ts';

const store = stored(PLAYS.slice(0, 4));

type Over = Partial<Record<Part, object | null>>;
/** A reading that gives every part `mark`, but for those in `over`. */
const reading = (mark: number, over: Over = {}): Reading =>
  Object.fromEntries(
    PART_IDS.filter((p) => over[p] !== null).map((p) => [
      p,
      { mark, event: 3, why: 'It says so.', ...over[p] },
    ]),
  ) as Reading;
const three = (...over: Over[]) =>
  [3, 4, 4].map((mark, i) => reading(mark, over[i]));
const fileOf = (games: unknown[], over: object = {}) =>
  JSON.stringify({
    format: 'fearville-ai-game-marks',
    questions: QUESTIONS,
    model: 'reader-1',
    games,
    ...over,
  });
/** Loads a file as an admin does, and says what came of it. */
async function load({ db }: Store, text: string, replace?: number[]) {
  const { loaded, statements } = await placeMarks(
    db,
    readMarks(text),
    5,
    replace,
  );
  if (statements.length) await db.batch(statements);
  return loaded;
}
const nothing: Loaded = {
  taken: [],
  replaced: [],
  same: [],
  waiting: [],
  unchecked: [],
  refused: [],
};

void test('the questions say all a reader needs, and what they show as an answer is one', async () => {
  const text = questionFile();
  for (const p of PART_IDS) {
    assert.ok(text.includes(`\`${p}\``), p);
    assert.ok(text.includes(PARTS[p].name), p);
  }
  assert.match(text, new RegExp(`version ${QUESTIONS}`));
  const example = /```json\n([^]*?)\n```/.exec(text)![1];
  const [game] = readMarks(example).games;
  assert.ok('readings' in game);
  assert.equal(game.readings.length, READINGS);
  assert.deepEqual(readMarks('```json\n' + example + '\n```').games, [game]);

  // What it tells the reader about the log is so: the number at the top, the
  // number of an event in both files, and where the app's own estimate is.
  const { db } = await store;
  const files = await unzipped(
    gameZip(db, (await gameRow(db, 2))!, new Date(), true),
  );
  assert.deepEqual([...files.keys()].toSorted(), [
    'game-2.json',
    'game-2.md',
    'questions.md',
  ]);
  assert.equal(files.get('questions.md'), text);
  const markdown = files.get('game-2.md')!;
  assert.match(markdown, /^# AI game 2: /);
  const log = JSON.parse(files.get('game-2.json')!) as GameLog;
  const known = new Set(log.events.map((e) => e.n));
  const named = [...markdown.matchAll(/^\*\*#(\d+) · /gm)].map((m) =>
    Number(m[1]),
  );
  assert.ok(named.length > 20);
  for (const n of named) assert.ok(known.has(n));
  assert.ok(markdown.lastIndexOf('**#') < markdown.indexOf('an estimate: 70%'));
});

void test('the questions are in a download only when they are asked for', async () => {
  const { db } = await store;
  const has = async (stream: ReadableStream<Uint8Array>) =>
    (await unzipped(stream)).has('questions.md');
  assert.equal(await has(recordZip(db, {}, new Date(), true)), true);
  assert.equal(await has(recordZip(db, {}, new Date())), false);
  assert.equal(
    await has(gameZip(db, (await gameRow(db, 2))!, new Date())),
    false,
  );
});

void test('a mixed file: what is right is taken, and each other game is refused with the reason', async () => {
  const own = await stored(PLAYS.slice(0, 4));
  const last = (
    JSON.parse(
      (
        await unzipped(gameZip(own.db, (await gameRow(own.db, 4))!, new Date()))
      ).get('game-4.json')!,
    ) as GameLog
  ).events.at(-1)!.n;
  const loaded = await load(
    own,
    fileOf([
      { game: 1, readings: three() },
      { game: 2, readings: three({}, { agency: null }) },
      { game: 3, readings: three({ mastery: { mark: 6 } }) },
      { game: 4, readings: three({}, {}, { social: { event: last + 1 } }) },
      { game: 999, readings: three() },
      { game: 1, readings: three() },
      { game: 'last', readings: three() },
      { readings: three() },
      'nonsense',
    ]),
  );
  assert.deepEqual(loaded, {
    ...nothing,
    taken: [1],
    refused: [
      { game: '2', why: 'Reading 2 has no mark for Agency.' },
      {
        game: '3',
        why: 'Reading 1 has no whole number from 0 to 5 for Mastery.',
      },
      { game: '1', why: 'It is in the file twice.' },
      { game: 'last', why: 'It has no game number.' },
      { game: '', why: 'It has no game number.' },
      { game: '', why: 'It has no game number.' },
      {
        game: '4',
        why: `Reading 3 names event ${last + 1} for Social spark, which is not in its log.`,
      },
      { game: '999', why: 'There is no such game.' },
    ],
  });
  assert.deepEqual(
    all<{ game: number }>(own, 'ai_game_marks').map((m) => m.game),
    [1],
  );
});

void test('a mark is a whole number from 0 to 5 with an event and a reason, three times over', () => {
  const why = (readings: unknown) => {
    const [game] = readMarks(fileOf([{ game: 1, readings }])).games;
    return 'why' in game ? game.why : '';
  };
  assert.equal(why(three()), '');
  assert.equal(why([reading(0), reading(5), reading(5)]), '');
  for (const mark of [-1, 6, 2.5, '4', null, NaN])
    assert.match(why(three({ suspense: { mark } })), /Suspense/, String(mark));
  for (const event of [0, 1.5, '3', null])
    assert.match(why(three({ suspense: { event } })), /names no event/);
  for (const reason of ['', '  ', 7])
    assert.match(why(three({ suspense: { why: reason } })), /does not say why/);
  assert.match(
    why(three({ suspense: { why: 'x'.repeat(1001) } })),
    /more than 1000/,
  );
  assert.match(why([reading(1), reading(2)]), /needs 3 readings and has 2/);
  assert.match(why([...three(), reading(2)]), /has 4/);
  assert.match(why(undefined), /has 0/);
  assert.match(why([reading(1), null, reading(2)]), /Reading 2 has no mark/);
});

void test('a file that is too large or not in the format is refused as a whole', () => {
  const refuses = (text: string, message: RegExp) =>
    assert.throws(
      () => readMarks(text),
      (e) => e instanceof UserError && message.test(e.message),
    );
  refuses('x'.repeat(MARKS_SIZE + 1), /too large/);
  refuses('the marks are good', /not JSON/);
  for (const text of ['null', '[]', '{}', '"text"'])
    refuses(text, /not a file of marks/);
  const game = { game: 1, readings: three() };
  refuses(fileOf([game], { questions: QUESTIONS + 1 }), /version/);
  refuses(fileOf([game], { questions: 0 }), /version/);
  refuses(fileOf([game], { model: '' }), /name the model/);
  refuses(fileOf([game], { model: 'm'.repeat(101) }), /name the model/);
  refuses(fileOf([]), /no games/);
  refuses(fileOf(Array(MOST_MARKED + 1).fill(game)), /100 games at a time/);
});

void test('the same file again changes nothing, and other marks replace the old ones only once an admin agrees', async () => {
  const own = await stored(PLAYS.slice(0, 2));
  const first = fileOf([
    { game: 1, readings: three() },
    { game: 2, readings: three() },
  ]);
  assert.deepEqual(await load(own, first), { ...nothing, taken: [1, 2] });
  const before = all(own, 'ai_game_marks');
  assert.deepEqual(await load(own, first), { ...nothing, same: [1, 2] });
  assert.deepEqual(all(own, 'ai_game_marks'), before);

  const next = fileOf([
    { game: 1, readings: [reading(1), reading(1), reading(2)] },
    { game: 2, readings: three() },
  ]);
  assert.deepEqual(await load(own, next), {
    ...nothing,
    waiting: [1],
    same: [2],
  });
  assert.deepEqual(all(own, 'ai_game_marks'), before);
  assert.deepEqual(await load(own, next, [1]), { ...nothing, replaced: [1] });
  const marks = (await marksOf(own.db, 1))!;
  assert.deepEqual(marks.readings[2].agency.mark, 2);
  assert.deepEqual((await marksOf(own.db, 2))!.readings, three());
  // The same words from another model are other marks.
  assert.deepEqual(
    await load(
      own,
      fileOf([{ game: 2, readings: three() }], { model: 'reader-2' }),
    ),
    { ...nothing, waiting: [2] },
  );
});

void test('marks for a game without its log are taken and say that nothing checked them, and stay when a log goes', async () => {
  const own = await stored(PLAYS.slice(0, 2));
  const { db, sqlite } = own;
  await load(own, fileOf([{ game: 1, readings: three() }]));
  sqlite.exec('DELETE FROM ai_game_logs');
  assert.equal((await marksOf(db, 1))!.checked, true);
  assert.deepEqual(
    await load(
      own,
      fileOf([{ game: 2, readings: three({ social: { event: 99_999 } }) }]),
    ),
    { ...nothing, taken: [2], unchecked: [2] },
  );
  assert.equal((await marksOf(db, 2))!.checked, false);
  const [line] = (await library(db, {})).figures.marks;
  assert.equal(line.unchecked, 1);
});

void test('a deleted game takes its marks with it, and one that is being played takes none', async () => {
  const own = await stored(PLAYS.slice(0, 2));
  const { db, sqlite } = own;
  const file = fileOf([
    { game: 1, readings: three() },
    { game: 2, readings: three() },
  ]);
  await load(own, file);
  await db.batch(deleteStatements(db, (await gameRow(db, 1))!));
  assert.equal(await marksOf(db, 1), null);
  assert.ok(await marksOf(db, 2));
  sqlite.exec("UPDATE ai_games SET state='running' WHERE id=2");
  const { refused } = await load(own, file);
  assert.deepEqual(refused, [
    { game: '1', why: 'There is no such game.' },
    { game: '2', why: 'It is still being played.' },
  ]);
  // Deleted after the file was checked, it takes no marks either.
  sqlite.exec("UPDATE ai_games SET state='won'; DELETE FROM ai_game_marks");
  const { statements } = await placeMarks(db, readMarks(file), 5);
  await db.batch(deleteStatements(db, (await gameRow(db, 2))!));
  await db.batch(statements);
  assert.deepEqual(all(own, 'ai_game_marks'), []);
});

void test('three readings come to their average and their spread, and no score moves', async () => {
  const own = await stored(PLAYS.slice(0, 3));
  const { db } = own;
  const scores = () =>
    JSON.stringify([
      all<GameRow>(own, 'ai_games'),
      all<SeatRow>(own, 'ai_game_seats'),
    ]);
  const before = scores();
  const { marks: _, ...figures } = (await library(db, {})).figures;
  await load(
    own,
    fileOf([
      { game: 1, readings: three({ suspense: { mark: 0 } }) },
      { game: 2, readings: [reading(5), reading(5), reading(5)] },
    ]),
  );
  await load(
    own,
    fileOf([{ game: 3, readings: three() }], { model: 'reader-2' }),
  );
  assert.equal(scores(), before);
  const { marks, ...after } = (await library(db, {})).figures;
  assert.deepEqual(after, figures);

  const one = summed(three({ suspense: { mark: 0 } }));
  // 0, 4 and 4, and 3, 4 and 4 for the six others.
  assert.equal(one.parts.suspense, 2.67);
  assert.equal(one.parts.agency, 3.67);
  assert.equal(one.spread, 1.43);
  // Two models are two lines. Neither is mixed into the other.
  assert.deepEqual(
    marks.map((m) => [m.model, m.questions, m.games, m.suspense, m.agency]),
    [
      ['reader-1', QUESTIONS, 2, 3.8, 4.3],
      ['reader-2', QUESTIONS, 1, 3.7, 3.7],
    ],
  );
  assert.match(
    summaryOf((await library(db, {})).figures, {}, new Date()),
    /\| reader-1 \| 1 \| 2 \| 3\.8 \| 4\.3 \|/,
  );
  // Nor are two versions of the questions, whatever the model.
  own.sqlite.exec('UPDATE ai_game_marks SET questions=2 WHERE game=2');
  assert.equal((await library(db, {})).figures.marks.length, 3);
});
