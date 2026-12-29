// The count of a vote that has just closed, with animations on, at phone
// and desktop width: the answers appear one at a time and the verdict lands
// within about five seconds, a tap shows the final count at once, the
// Storyteller's next step waits for the verdict and puts the result away, a
// reload does not replay it, and Reduce motion shows the final count with
// nothing moving.
// `voting-no-rite`: Day 1 voting with half the table still to vote.
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  closeNightPopups,
  controlTime,
  motionOn,
  openFixture,
  openSizedFixture,
  passTime,
  skipTutorials,
  viewAs,
  withTimer,
} from './support';

type View = {
  version: number;
  ballots: {
    id: string;
    count: number;
    threshold: number;
    votes: Record<string, boolean | null>;
  }[];
};

const result = (page: Page) =>
  page.getByRole('region', { name: 'Vote result' });
const answers = (page: Page) => result(page).locator('li[data-shown]');
const verdict = (page: Page) => result(page).locator('.vote-result-verdict');
const dayVotes = (page: Page) => page.locator('.day-nominations');
const nextStep = (page: Page) =>
  page.locator('.next-action').getByRole('button').first();

/**
 * Records, in the page's own time, how long the verdict comes after the
 * count opens, so a slow test runner cannot stretch it.
 */
async function timeVerdict(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { verdictAfter?: number };
    let opened = 0;
    new MutationObserver(() => {
      const panel = document.querySelector('.vote-result');
      if (!panel) return;
      opened ||= performance.now();
      if (panel.querySelector('.vote-result-verdict')?.textContent)
        w.verdictAfter ??= performance.now() - opened;
    }).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
}
const verdictAfter = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { verdictAfter?: number }).verdictAfter ?? NaN,
  );

/** The Storyteller closes voting, as the Close the vote button does. */
async function closeVoting(request: APIRequestContext) {
  const now = (await (await request.get('/api/game')).json()) as View;
  const response = await request.post('/api/game', {
    data: { action: 'advance', version: now.version },
    headers: {
      'cf-connecting-ip': `vote-result-${Math.random().toString(36).slice(2)}`,
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const after = (await (await request.get('/api/game')).json()) as View;
  const ballot = after.ballots.at(-1)!;
  const votes = Object.values(ballot.votes);
  return {
    ...ballot,
    yes: ballot.count,
    no: votes.filter((v) => v === false).length,
    voters: votes.length,
  };
}

/** The Yes and No counts the panel shows. */
async function shownCounts(page: Page) {
  const text = await result(page).locator('.vote-count').innerText();
  return {
    yes: Number(/(\d+)\s*yes/.exec(text)?.[1]),
    no: Number(/(\d+)\s*no/.exec(text)?.[1]),
  };
}

async function openVote(page: Page, seats?: number) {
  await motionOn(page);
  await controlTime(page);
  await timeVerdict(page);
  await skipTutorials(page);
  await closeNightPopups(page);
  if (seats) await openSizedFixture(page, 'voting-no-rite', { seats });
  else await openFixture(page, 'voting-no-rite');
  await expect(page.getByRole('region', { name: 'Live votes' })).toBeVisible();
}

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test('the Storyteller watches the answers appear one at a time, the verdict lands within five seconds, then the step leads back to nominations', async ({
      page,
    }) => {
      await openVote(page);
      const final = await closeVoting(page.request);
      await expect(result(page)).toBeVisible();
      // The step that acts on the result waits for the verdict.
      await expect(nextStep(page)).toBeDisabled();
      await expect(
        page.getByText('The vote is still being counted.'),
      ).toBeVisible();
      // Part way through, some answers are out and some are still to come.
      await expect(answers(page).first()).toBeAttached();
      expect(await answers(page).count()).toBeLessThan(final.voters);
      await passTime(page, 5_000);
      await expect(verdict(page)).toContainText(
        final.yes >= final.threshold
          ? 'Qualifies for execution.'
          : 'Does not qualify for execution.',
      );
      expect(await verdictAfter(page)).toBeLessThan(5_000);
      expect(await shownCounts(page)).toEqual({
        yes: final.yes,
        no: final.no,
      });
      await expect(answers(page)).toHaveCount(final.voters);
      // The bar fills by transform, never by width.
      const fill = await result(page)
        .locator('.vote-result-fill')
        .evaluate((el) => getComputedStyle(el).transform);
      expect(fill).toMatch(/^matrix/);
      await expect(nextStep(page)).toBeEnabled();
      // The result stays until the Storyteller goes on; the day's votes
      // stand on the page after it.
      await passTime(page, 2_000);
      await expect(result(page)).toBeVisible();
      await expect(nextStep(page)).toHaveAccessibleName('Back to nominations');
      await nextStep(page).click();
      await expect(result(page)).toBeHidden();
      await expect(dayVotes(page)).toContainText(`${final.yes} Yes`);
    });

    test('a tap shows the final count and verdict at once, on that tab only, and the timer reads the same', async ({
      page,
      context,
    }) => {
      await withTimer(page, () => ({ deadline: 0, remaining: 75 }));
      await openVote(page);
      const watcher = await context.newPage();
      await withTimer(watcher, () => ({ deadline: 0, remaining: 75 }));
      await motionOn(watcher);
      await watcher.goto('/table');
      await expect(
        watcher.getByRole('region', { name: 'Live votes' }),
      ).toBeVisible();

      const final = await closeVoting(page.request);
      await expect(result(page)).toBeVisible();
      await expect(result(watcher)).toBeVisible();
      await result(page).click({ position: { x: 8, y: 8 } });
      expect(await shownCounts(page)).toEqual({
        yes: final.yes,
        no: final.no,
      });
      await expect(verdict(page)).toContainText('qualify for execution.');
      await expect(nextStep(page)).toBeEnabled();
      // The other tab is still counting.
      expect(await answers(watcher).count()).toBeLessThan(final.voters);
      await expect(nextStep(watcher)).toBeDisabled();
      // The table's clock is the same on both.
      const clock = async (p: Page) => {
        const [m, s] = /(\d+):(\d\d)/
          .exec(await p.getByRole('timer').innerText())!
          .slice(1)
          .map(Number);
        return m * 60 + s;
      };
      const [a, b] = await Promise.all([clock(page), clock(watcher)]);
      expect(a).toBe(b);
      // The step puts the result away on that tab only.
      await nextStep(page).click();
      await expect(result(page)).toBeHidden();
      await expect(result(watcher)).toBeVisible();
      await watcher.close();
    });

    test('a reload after voting closed shows the page after the vote, not the count', async ({
      page,
    }) => {
      await openVote(page);
      await closeVoting(page.request);
      await expect(result(page)).toBeVisible();
      await page.reload();
      await expect(dayVotes(page)).toBeVisible();
      await expect(result(page)).toHaveCount(0);
    });

    test('a player watching the vote sees the count on their vote panel', async ({
      page,
    }) => {
      await openVote(page);
      await viewAs(page, 'Player 7');
      await expect(page.locator('.player-vote')).toBeVisible();
      const final = await closeVoting(page.request);
      await expect(
        page.getByRole('heading', { name: 'Execute Player 2?' }),
      ).toBeVisible();
      await expect(result(page)).toBeVisible();
      await passTime(page, 5_000);
      await expect(verdict(page)).toContainText('qualify for execution.');
      await expect(verdict(page)).toContainText('Nominations go on.');
      expect(await shownCounts(page)).toEqual({
        yes: final.yes,
        no: final.no,
      });
      await expect(result(page).locator('.lantern[data-lit]')).toHaveCount(
        Math.min(final.yes, final.threshold),
      );
    });

    test('Reduce motion shows the final count and verdict with nothing moving', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await openVote(page);
      const final = await closeVoting(page.request);
      await expect(result(page)).toBeVisible();
      await expect(verdict(page)).toContainText('qualify for execution.');
      await expect(answers(page)).toHaveCount(final.voters);
      expect(
        await result(page).evaluate(
          (el) =>
            el
              .getAnimations({ subtree: true })
              .filter((a) => a.playState === 'running').length,
        ),
      ).toBe(0);
      await expect(nextStep(page)).toBeEnabled();
    });
  });

test.describe('twenty seats', () => {
  test.use({ viewport: PHONE });

  test('nineteen voters still land the verdict within five seconds', async ({
    page,
  }) => {
    await openVote(page, 20);
    const final = await closeVoting(page.request);
    expect(final.voters).toBe(19);
    await expect(result(page)).toBeVisible();
    await passTime(page, 5_000);
    await expect(verdict(page)).toContainText('qualify for execution.');
    expect(await verdictAfter(page)).toBeLessThan(5_000);
    expect(await shownCounts(page)).toEqual({ yes: final.yes, no: final.no });
  });
});
