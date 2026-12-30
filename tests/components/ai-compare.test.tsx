// Comparing pairs of games: answering, going back, carrying on elsewhere, and
// what the page says of the score.
import { beforeEach, expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { PART_IDS, WEIGHTS, type Weights } from '@/lib/ai-games/enjoyment';
import type { Answer, Verdict } from '@/lib/ai-games/pairs';
import type { Asked, Pairs, Results } from '@/lib/ai-games/pairs-store';
import { summaryOfGame } from '@/lib/ai-games/summary';
import {
  button,
  felt,
  fits,
  heading,
  log,
  open,
  posted,
  rowOf,
  server,
  standIn,
} from './ai-console';

standIn();

const told = summaryOfGame(log);
/** The answers the server keeps for this admin, pair after pair. */
let kept: Answer[] = [];
let results: Results;
const asked = (n: number): Asked => ({
  n,
  first: n * 2,
  second: n * 2 + 1,
  answer: kept[n - 1] ?? null,
  games: [
    { ...told, result: `Good wins game ${n * 2}` },
    { ...told, result: `Good wins game ${n * 2 + 1}` },
  ],
});
beforeEach(() => {
  kept = [];
  results = { answered: 0, admins: 0, left: 30, verdict: null };
  server.games = [rowOf(12), rowOf(13)];
  server.more = (at, query, { body }): Pairs | Results | null => {
    if (at !== '/pairs') return null;
    if (query.get('results')) return results;
    if (body) kept[Number(body.n) - 1] = body.answer as Answer;
    return {
      answered: kept.filter((a) => a !== 'skip').length,
      last: kept.length,
      pair: asked(Number(query.get('n')) || kept.length + 1),
      missing: '',
    };
  };
});
const place = () => document.querySelector('.ai-place')?.textContent;
const compare = async () => {
  const screen = await open();
  await button('Compare pairs').click();
  await expect.element(heading('Compare pairs')).toBeVisible();
  return screen;
};

test('pairs are answered one after another, a last one can be changed, and another device carries on', async () => {
  const screen = await compare();
  await expect.element(page.getByText('Good wins game 2')).toBeVisible();
  expect(place()).toBe('Pair 1. 0 of 30 answered');
  // The two games, and no word of what the score made of them.
  const shown = document.querySelector('.ai-pair')!.textContent;
  for (const { name } of log.seats) expect(shown).toContain(name);
  expect(shown).toMatch(/Night 1.*Day 1/);
  expect(document.querySelector('.ai-games')!.textContent).not.toMatch(
    /enjoyment|estimate|score/i,
  );
  for (const n of felt) expect(shown).not.toContain(n);
  await expect.element(button('Back')).not.toBeInTheDocument();
  fits();

  await button('The second').click();
  await expect.element(page.getByText('Good wins game 4')).toBeVisible();
  expect(place()).toBe('Pair 2. 1 of 30 answered');
  expect(document.activeElement?.className).toBe('ai-place');
  await button('Skip').click();
  await expect.poll(place).toBe('Pair 3. 1 of 30 answered');

  await button('Back').click();
  await expect.poll(place).toBe('Pair 2. 1 of 30 answered');
  await expect.element(button('Skip')).toHaveAttribute('aria-pressed', 'true');
  await button('About the same').click();
  await expect.poll(place).toBe('Pair 3. 2 of 30 answered');
  expect(posted()).toEqual([
    { n: 1, first: 2, second: 3, answer: 'second' },
    { n: 2, first: 4, second: 5, answer: 'skip' },
    { n: 2, first: 4, second: 5, answer: 'same' },
  ]);

  await screen.unmount();
  await compare();
  await expect.poll(place).toBe('Pair 3. 2 of 30 answered');
});

test('the results say how many pairs are left, and show no weights before there are enough', async () => {
  results = { answered: 12, admins: 1, left: 18, verdict: null };
  await compare();
  await page.getByText('Results', { exact: true }).click();
  await expect
    .element(page.getByText(/12 pairs answered\. 18 more to go/))
    .toBeVisible();
  await expect.element(page.getByRole('table')).not.toBeInTheDocument();
});

const verdict: Verdict = {
  decided: 31,
  agreed: 23.5,
  low: 0.58,
  high: 0.874,
  same: 4,
  twice: 6,
  alike: 5,
  weights: Object.fromEntries(
    PART_IDS.map((p, i) => [p, i < 2 ? 15 : 14]),
  ) as Weights,
  unseen: { today: 23.5, proposed: 24 },
  better: false,
};
test('with enough answers the results show how often the score agreed and the weights, and whether those are better', async () => {
  results = { answered: 35, admins: 1, left: 0, verdict };
  await compare();
  await page.getByText('Results', { exact: true }).click();
  await expect
    .element(page.getByText(/are not clearly better than today’s/))
    .toHaveTextContent('they agreed in 24 of 31, and today’s in 23.5.');
  const figures = document.querySelector('.ai-stats')!.textContent;
  expect(figures).toContain('The score agreed76%');
  expect(figures).toContain('58% and 87%');
  expect(figures).toContain('5 of 6');
  await expect
    .element(
      page.getByRole('row', { name: `Suspense ${WEIGHTS.suspense}% 15%` }),
    )
    .toBeVisible();
  await expect
    .element(page.getByText('Nothing changes by itself.'))
    .toBeVisible();
  fits();
  results = {
    answered: 90,
    admins: 2,
    left: 0,
    verdict: { ...verdict, better: true },
  };
  await page.getByText('All admins', { exact: true }).click();
  await expect
    .element(page.getByText('90 pairs answered by 2 admins.'))
    .toBeVisible();
  await expect
    .element(page.getByText(/The new weights are better than today’s/))
    .toBeVisible();
});

test('with too few games the page says what is missing, and a pair whose log is gone keeps its answer', async () => {
  const missing =
    'Comparing takes two finished games that have a winner and a log. There is one.';
  server.more = (at) =>
    at === '/pairs' && { answered: 0, last: 0, pair: null, missing };
  const screen = await compare();
  await expect.element(page.getByText(missing)).toBeVisible();
  await expect.element(button('The first')).not.toBeInTheDocument();
  await screen.unmount();
  server.more = (at) =>
    at === '/pairs' && {
      answered: 3,
      last: 3,
      pair: { ...asked(3), answer: 'first', games: null },
      missing: '',
    };
  await compare();
  await expect
    .element(page.getByText(/no longer here.*Your answer is kept/))
    .toBeVisible();
});
