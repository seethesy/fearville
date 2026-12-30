// The marks of an LLM on the AI games page: loading a file of them, and where
// they stand beside the score.
import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { PART_IDS, PARTS } from '@/lib/ai-games/enjoyment';
import type { Loaded, Reading } from '@/lib/ai-games/marks';
import {
  button,
  events,
  felt,
  fits,
  heading,
  open,
  posted,
  rowOf,
  server,
  standIn,
} from './ai-console';

standIn();

const nothing: Loaded = {
  taken: [],
  replaced: [],
  same: [],
  waiting: [],
  unchecked: [],
  refused: [],
};
const file = (text: string) =>
  new File([text], 'marks.json', { type: 'application/json' });
const choose = (text: string) =>
  userEvent.upload(page.getByLabelText(/The file an LLM made/), file(text));
const said = () =>
  [...document.querySelectorAll('.ai-dialog output :is(p, li)')].map(
    (e) => e.textContent,
  );

test('a file with some of everything says what came of each game, and replaces nothing before it is told to', async () => {
  server.games = [rowOf(12)];
  await open();
  await button('Load marks').click();
  await expect.element(heading('Load marks')).toBeVisible();
  server.loaded = [
    {
      ...nothing,
      taken: [146, 147, 148],
      same: [140],
      waiting: [141, 142],
      unchecked: [148],
      refused: [
        { game: '999', why: 'There is no such game.' },
        { game: '150', why: 'Reading 2 has no mark for Agency.' },
        { game: '', why: 'It has no game number.' },
      ],
    },
    { ...nothing, replaced: [141, 142] },
  ];
  await choose('the marks');
  await expect
    .poll(said)
    .toEqual([
      'Games marked: 3 (146, 147 and 148).',
      'Loaded before, and the same: 1 (140).',
      'Not checked against a log, which is no longer here: 1 (148).',
      'Refused: 3.',
      'Game 999: There is no such game.',
      'Game 150: Reading 2 has no mark for Agency.',
      'A game: It has no game number.',
    ]);
  fits();
  await expect
    .element(page.getByText(/kept already for 2 \(141 and 142\)/))
    .toBeVisible();
  expect(posted()).toEqual([{ text: 'the marks' }]);
  await button('Replace').click();
  await expect.poll(said).toContain('Marks replaced: 2 (141 and 142).');
  // What the first round came to still stands.
  expect(said()).toContain('Refused: 3.');
  expect(posted()[1]).toEqual({ text: 'the marks', replace: [141, 142] });
  await expect.element(button('Replace')).not.toBeInTheDocument();
});

test('a file the server refuses, or one that is too large to send, says why', async () => {
  server.games = [rowOf(12)];
  await open();
  await button('Load marks').click();
  server.fails = 'This is not a file of marks: it is not JSON.';
  await choose('hello');
  await expect
    .element(page.getByRole('alert'))
    .toHaveTextContent('it is not JSON');
  await choose('x'.repeat(1_000_001));
  await expect.element(page.getByRole('alert')).toHaveTextContent('too large');
  expect(posted()).toHaveLength(1);
});

const HTML = '<img src=x onerror="document.title=1"> <b>great</b>';
const visit = events.find((e) => e.type === 'visit')!;
const reading = (mark: number): Reading =>
  Object.fromEntries(
    PART_IDS.map((p) => [p, { mark, event: visit.n, why: HTML }]),
  ) as Reading;

test('the marks stand beside the score of a game, with the spread and the reasons, as plain text', async () => {
  server.games = [rowOf(147)];
  server.marks = {
    game: 147,
    questions: 1,
    model: '<i>reader</i>',
    checked: false,
    loaded: 1,
    readings: [reading(3), reading(4), reading(5)],
  };
  await open();
  await button('View game 147').click();
  await expect.element(heading('LLM marks')).toBeVisible();
  await expect
    .element(
      page.getByText(
        'By <i>reader</i>, questions version 1. Out of 5, and no part of the score.',
      ),
    )
    .toBeVisible();
  await expect
    .element(
      page.getByText('Not checked against the log, which was gone when they'),
    )
    .toBeVisible();
  const table = [...document.querySelectorAll('.statistics-table')].find((t) =>
    t.textContent!.includes('Readings'),
  )!;
  expect(
    [...table.querySelectorAll('tbody tr')].map((r) =>
      [...r.children].map((c) => c.textContent),
    ),
  ).toEqual(
    PART_IDS.map((p, i) => [PARTS[p].name, felt[i + 1], '4.0', '3, 4, 5', '2']),
  );
  await page.getByText('The reasons', { exact: true }).click();
  const why = document.querySelector('.ai-reasons dd')!;
  expect(why.textContent).toContain(HTML);
  // The event it names is told as the log tells it.
  expect(why.textContent).toMatch(
    new RegExp(`#${visit.n}, \\d+:\\d+: .*visits`),
  );
  expect(why.querySelector('img, b + b')).toBeNull();
  fits();
});

test('the record has a line for each model and set of questions, and none before there are marks', async () => {
  server.games = [rowOf(12)];
  const screen = await open();
  await expect.element(heading('Win rates')).toBeVisible();
  await expect.element(heading('LLM marks')).not.toBeInTheDocument();
  await screen.unmount();
  const parts = Object.fromEntries(PART_IDS.map((p) => [p, 3.4])) as Record<
    (typeof PART_IDS)[number],
    number
  >;
  server.marked = [
    {
      questions: 1,
      model: 'reader-1',
      games: 9,
      unchecked: 2,
      spread: 0.5,
      ...parts,
    },
    {
      questions: 1,
      model: 'reader-2',
      games: 4,
      unchecked: 0,
      spread: 1,
      ...parts,
    },
  ];
  await open();
  await expect.element(heading('LLM marks')).toBeVisible();
  await expect
    .element(page.getByRole('row', { name: 'reader-1 1 9 3.4' }))
    .toBeVisible();
  await expect
    .element(page.getByRole('row', { name: 'reader-2 1 4 3.4' }))
    .toBeVisible();
  await expect.element(page.getByText(/gone by then: 2 games/)).toBeVisible();
  fits();
});
