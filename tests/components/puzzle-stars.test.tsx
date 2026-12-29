import '../../app/hub.css';
import '../../app/styles/puzzles.css';
import '../../app/styles/puzzle-stars.css';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { AccountProvider } from '@/components/hub/account-context';
import { CampaignTab } from '@/components/puzzles/campaign-tab';
import { ScoreCard } from '@/components/puzzles/score-card';
import type {
  AttemptState,
  AttemptView,
  PuzzleScore,
} from '@/lib/puzzles/types';

const SCORE: PuzzleScore = {
  time: 20000,
  effort: 30000,
  modifier: 1.5,
  stars: 2,
  total: 75000,
  next: 96000,
};
const solved: AttemptState = {
  seq: 4,
  moves: 4,
  checks: 0,
  active: 41000,
  running: false,
  solved: true,
  score: SCORE,
};
const view = (from: Partial<AttemptView>) =>
  ({
    ...solved,
    id: 'a',
    source: 'free',
    pattern: 'board',
    level: 2,
    ...from,
  }) as AttemptView;
const card = (from: Partial<AttemptView>, result = solved) =>
  render(<ScoreCard view={view(from)} result={result} retry={() => {}} />);

afterEach(async () => {
  vi.unstubAllGlobals();
  await page.viewport(390, 844);
});
/** Which of a level's places are won, from left to right. */
const earned = (arc: Element) =>
  [...arc.querySelectorAll<SVGElement>('.star')].map(
    (star) => star.dataset.won === 'true',
  );
/** The middle of an element, and its box. */
const spot = (el: Element) => {
  const box = el.getBoundingClientRect();
  return { box, x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
const apart = (a: DOMRect, b: DOMRect) =>
  a.right <= b.left ||
  b.right <= a.left ||
  a.bottom <= b.top ||
  b.bottom <= a.top;

test('the Solved card of a campaign level shows its stars and what the next one takes', async () => {
  // The server marks every campaign board as practice, a level's own too.
  await card({ source: 'campaign', stage: 2, practice: true });
  await expect
    .element(page.getByRole('status'))
    .toHaveTextContent('Score 75000, 2 of 3 stars');
  await expect.element(page.getByText('Next star at 96,000')).toBeVisible();
  expect(earned(document.querySelector('.star-arc')!)).toEqual([
    true,
    true,
    false,
  ]);
});

test('a puzzle outside the campaign shows its score and no star, for a screen reader too', async () => {
  for (const from of [
    { source: 'free' },
    { source: 'free', replayed: true },
    // A campaign level opened from a shared link.
    { source: 'free', practice: true },
    { source: 'saved' },
    { source: 'challenge' },
  ] as Partial<AttemptView>[]) {
    const { unmount } = await card(from);
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Score 75000');
    expect(document.body.textContent).toContain('75,000');
    expect(document.body.textContent).not.toMatch(/star/i);
    expect(document.querySelector('.star')).toBeNull();
    await unmount();
  }
});

/** The map with levels 1 to 6 solved: 1, 2, 3, 1, 2 and 3 stars. */
async function openMap() {
  vi.stubGlobal('fetch', () =>
    Promise.resolve(Response.json({ account: null })),
  );
  const best = Object.fromEntries(
    [1, 2, 3, 4, 5, 6].map((level) => [
      level,
      { ...SCORE, stars: ((level - 1) % 3) + 1 },
    ]),
  );
  const onPlay = vi.fn();
  const view = await render(
    <AccountProvider>
      <CampaignTab
        game="board"
        others={[]}
        progress={{
          pattern: 'board',
          levels: 10,
          solved: [1, 2, 3, 4, 5, 6],
          best,
          unfinished: [],
        }}
        busy={false}
        error=""
        back={{ current: null }}
        onGame={() => {}}
        onPlay={onPlay}
      />
    </AccountProvider>,
  );
  await Promise.all(
    [...document.querySelectorAll('img')].map((img) => img.decode()),
  );
  return { ...view, onPlay };
}

test('each played level has its three places in one arc over its own stone', async () => {
  for (const width of [320, 390, 1280]) {
    await page.viewport(width, 844);
    const { unmount } = await openMap();
    const u =
      document.querySelector('.campaign-map')!.getBoundingClientRect().width /
      390;
    const levels = [...document.querySelectorAll('.campaign-level')];
    levels.forEach((level, i) => {
      const arc = level.querySelector('.star-arc');
      expect(!!arc, `level ${i + 1}`).toBe(i < 6);
      if (!arc) return;
      expect(earned(arc)).toEqual([0, 1, 2].map((place) => place <= i % 3));
      const stone = spot(level.querySelector('img')!);
      const [left, middle, right] = [...arc.children].map(spot);
      expect(middle.x).toBeCloseTo(stone.x, 0);
      expect(Math.abs(middle.y - stone.box.top)).toBeLessThan(4 * u);
      for (const [outer, side] of [
        [left, -1],
        [right, 1],
      ] as const) {
        expect((outer.x - middle.x) / u).toBeCloseTo(17.2 * side, 0);
        expect((outer.y - middle.y) / u).toBeCloseTo(3.3, 0);
      }
      for (const star of [left, middle, right]) {
        for (const part of ['.campaign-number', '.campaign-slab'])
          expect(
            apart(star.box, spot(level.querySelector(part)!).box),
            `level ${i + 1} ${part} at ${width}`,
          ).toBe(true);
        for (const other of levels)
          if (other !== level)
            expect(
              apart(star.box, spot(other.querySelector('img')!).box),
              `level ${i + 1} at ${width}`,
            ).toBe(true);
      }
    });
    await unmount();
  }
});

test('a screen reader hears a level’s stars once, and the total of the map', async () => {
  await openMap();
  const level = page
    .getByRole('button', { name: 'Level 2, solved', exact: true })
    .element();
  const said = document.getElementById(
    level.getAttribute('aria-describedby')!,
  )!;
  expect(said.getAttribute('aria-label')).toBe('2 of 3 stars');
  expect(level.contains(said)).toBe(true);
  expect(level.textContent).not.toMatch(/star/i);
  await expect
    .element(page.getByRole('img', { name: '12 of 30 stars' }))
    .toBeVisible();
  // A level that is next or closed says nothing of stars.
  for (const other of document.querySelectorAll(
    '.campaign-level:not([data-state="solved"])',
  ))
    expect(other.hasAttribute('aria-describedby')).toBe(false);
});

test('a solved level’s popup shows its stars, its score and what the next one takes', async () => {
  await page.viewport(320, 640);
  const { onPlay } = await openMap();
  await page.getByRole('button', { name: 'Level 2, solved' }).click();
  const popup = page.getByRole('dialog', { name: 'Level 2' });
  await expect
    .element(popup.getByRole('img', { name: '2 of 3 stars' }))
    .toBeVisible();
  await expect.element(popup.getByText('75,000')).toBeVisible();
  await expect
    .element(popup.getByText('Next star at 96,000'))
    .toBeInTheDocument();
  const element = popup.element();
  const [left, middle, right] = [
    ...element.querySelectorAll('.star-arc > i'),
  ].map(spot);
  expect((right.x - left.x) / 2).toBeCloseTo(68.5, 0);
  expect(left.y - middle.y).toBeCloseTo(7.9, 0);
  // The thresholds count the level's difficulty, as the score does.
  const marks = [...element.querySelectorAll('.star-meter small')];
  expect(marks.map((mark) => mark.textContent)).toEqual(['66,000', '96,000']);
  expect(apart(spot(marks[0]).box, spot(marks[1]).box)).toBe(true);
  expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth);
  await popup.getByRole('button', { name: 'Replay' }).click();
  expect(onPlay).toHaveBeenCalledExactlyOnceWith(2);
});

test('on the Solved card the earned stars arrive one after the other, or stand at once', async () => {
  const delays = () =>
    document
      .querySelector('.score-card .star-arc')!
      .getAnimations({ subtree: true })
      .map((animation) => animation.effect!.getTiming().delay);
  localStorage.removeItem('fearville-motion');
  delete document.documentElement.dataset.reducedMotion;
  const moving = await card({ source: 'campaign', stage: 2 });
  const [first, second, ...rest] = delays();
  expect(rest).toEqual([]);
  expect(second).toBeGreaterThan(Number(first));
  await moving.unmount();
  document.documentElement.classList.add('reduce-motion');
  await card({ source: 'campaign', stage: 2 });
  expect(delays()).toEqual([]);
  document.documentElement.classList.remove('reduce-motion');
  localStorage.setItem('fearville-motion', 'off');
});
