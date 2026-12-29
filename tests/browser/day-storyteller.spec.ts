// The Storyteller's day. The vote page keeps each player's Y, N, A on one
// row from a 320 px phone up, under counts that stay in view; an answer can
// be entered, changed or cleared, everyone still waiting is answered for in
// one step, and a nomination can be withdrawn; the phase's next step stands
// apart from the other actions; tab labels do not overlap at 320 px, and the
// Storyteller rules on the day's outcome.
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  SMALL_PHONE,
  boxOf,
  closeNightPopups,
  expectNoOverlap,
  expectNoSidewaysScroll,
  expectWithinWidth,
  onPhone,
  openFixture,
  skipTutorials,
  viewAs,
} from './support';

/** Each tab and its label stay apart from the other tabs. */
async function expectTabsApart(page: Page) {
  // The bar's items: the tabs, and More on a phone.
  await expect(
    page.getByRole('tablist', { name: 'Game navigation' }),
  ).toBeVisible();
  const tabs = page.locator('.shell-nav > * > .shell-item');
  const boxes: [string, Awaited<ReturnType<typeof boxOf>>][] = [];
  const labels: [string, Awaited<ReturnType<typeof boxOf>>][] = [];
  for (const tab of await tabs.all()) {
    const name = (await tab.innerText()).trim();
    const box = await boxOf(tab);
    await expectWithinWidth(tab);
    boxes.push([`tab ${name}`, box]);
    // What the tab shows: its label as a range, or on a phone its icon (the
    // label is there for screen readers only).
    const text = await tab.evaluate((el) => {
      const range = document.createRange();
      const label = el.querySelector('.shell-label')!;
      range.selectNodeContents(
        label.clientWidth > 1 ? label : el.querySelector('svg')!,
      );
      const r = range.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    expect(
      text.x,
      `${name} label starts inside its tab`,
    ).toBeGreaterThanOrEqual(box.x - 1);
    expect(
      text.x + text.width,
      `${name} label ends inside its tab`,
    ).toBeLessThanOrEqual(box.x + box.width + 1);
    labels.push([`label ${name}`, text]);
  }
  expect(boxes.length).toBe(4);
  expectNoOverlap(boxes);
  expectNoOverlap(labels);
}

for (const [label, viewport] of [
  ['small phone', SMALL_PHONE],
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test(`the Storyteller sets votes from one row per player under counts that stay in view${onPhone(label === 'phone')}`, async ({
      page,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      // Twelve alive, five yes votes recorded, Player 2 nominated.
      await openFixture(page, 'voting');
      const votes = page.getByRole('region', { name: 'Live votes' });
      const bar = votes.locator('.teller-counts');
      const counts = (yes: number, no: number, abstain: number, left: number) =>
        expect(bar.getByRole('definition')).toHaveText(
          [yes, no, abstain, left].map(String),
        );
      await counts(5, 0, 0, 6);
      await expect(bar).toContainText('1 more to execute');

      // Each player's name and control share one row, on screen.
      const rows = votes.locator('.teller-voter');
      await expect(rows).toHaveCount(12);
      await expect(rows.filter({ hasText: /Player 2/ })).toContainText(
        'Nominee',
      );
      await expect(async () => {
        const rowBoxes: [string, Awaited<ReturnType<typeof boxOf>>][] = [];
        for (const row of await rows.all()) {
          const nameBox = row.locator('.teller-voter-name strong');
          const name = (await nameBox.innerText()).trim();
          rowBoxes.push([name, await boxOf(row)]);
          // The nominee does not vote on their own execution.
          if (name === 'Player 2') {
            await expect(row.getByRole('button')).toHaveCount(0);
            continue;
          }
          const control = row.getByRole('group', {
            name: `Vote for ${name}`,
            exact: true,
          });
          const [text, box] = [await boxOf(nameBox), await boxOf(control)];
          await expectWithinWidth(control);
          expectNoOverlap([
            [`${name} name`, text],
            [`${name} control`, box],
          ]);
          // One row: the control sits beside the name, not under it.
          expect(box.y, `${name} control beside its name`).toBeLessThan(
            text.y + text.height,
          );
          for (const choice of ['Yes', 'No', 'Abstain']) {
            const button = row.getByRole('button', {
              name: choice,
              exact: true,
            });
            const b = await boxOf(button);
            expect(b.width).toBeGreaterThanOrEqual(44);
            expect(b.height).toBeGreaterThanOrEqual(44);
          }
        }
        expectNoOverlap(rowBoxes);
      }).toPass({ timeout: 10_000 });
      await expectNoSidewaysScroll(page);

      // The Storyteller records Player 7's no; the bar counts it at once.
      const row7 = rows.filter({ hasText: 'Player 7' });
      await row7.getByRole('button', { name: 'No', exact: true }).click();
      await expect(
        row7.getByRole('button', { name: 'No', exact: true }),
      ).toHaveAttribute('aria-pressed', 'true');
      await counts(5, 1, 0, 5);
      await row7.getByRole('button', { name: 'Yes', exact: true }).click();
      await counts(6, 0, 0, 5);
      await expect(bar).toContainText('Enough to execute');
      // The pressed letter again clears the answer: Player 7 is waiting.
      await row7.getByRole('button', { name: 'Yes', exact: true }).click();
      await counts(5, 0, 0, 6);
      await expect(
        row7.getByRole('button', { name: 'Yes', exact: true }),
      ).toHaveAttribute('aria-pressed', 'false');

      // Scrolled to the last row, the count bar is still in view, clear of a
      // phone's navigation bar.
      await rows.last().scrollIntoViewIfNeeded();
      await expect(async () => {
        const box = await boxOf(bar);
        expect(box.y).toBeGreaterThanOrEqual(-1);
        const bottom =
          viewport.width <= 800
            ? (await boxOf(page.locator('.shell-nav'))).y
            : viewport.height;
        expect(box.y + box.height).toBeLessThanOrEqual(bottom);
      }).toPass({ timeout: 5_000 });

      // The step waits while players do; answering for all of them in one
      // step makes it the page's one primary button. The rows replace the
      // Storyteller's own vote dialog.
      const step = page.getByRole('button', { name: 'Close the vote' });
      const primary = page.locator('button.primary:visible');
      await expect(step).toBeEnabled();
      await expect(primary).toHaveCount(0);
      await expect(
        page.getByRole('button', { name: 'Cast your vote' }),
      ).toHaveCount(0);
      await votes.getByRole('button', { name: 'Everyone waiting: No' }).click();
      await counts(5, 6, 0, 0);
      await expect(primary).toHaveText(['Close the vote']);
      await expect(
        votes.getByRole('button', { name: /^Everyone waiting/ }),
      ).toHaveCount(0);
      // Voting stays open until the Storyteller closes it.
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'Execute Player 2?',
      );
    });

    test('a withdrawn nomination leaves the day, after a question', async ({
      page,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'voting');
      const ask = page.getByRole('button', { name: 'Withdraw the nomination' });
      const question = page.getByRole('dialog', {
        name: 'Withdraw this nomination?',
      });
      await ask.click();
      await question.getByRole('button', { name: 'Keep it' }).click();
      await expect(question).toBeHidden();
      await ask.click();
      await expectWithinWidth(question);
      await question.getByRole('button', { name: 'Withdraw' }).click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'Nominations',
      );
      await expect(
        page.getByRole('region', { name: 'Today’s votes' }),
      ).toHaveCount(0);

      // Both players have their nomination back.
      await page.getByRole('button', { name: 'Enter a nomination' }).click();
      const enter = page.getByRole('dialog', { name: 'Enter a nomination' });
      await enter
        .getByRole('radiogroup', { name: 'Nominator' })
        .getByRole('radio', { name: 'Player 1', exact: true })
        .click();
      await enter
        .getByRole('radiogroup', { name: 'Nominee' })
        .getByRole('radio', { name: 'Player 2', exact: true })
        .click();
      await enter.getByRole('button', { name: 'Enter a nomination' }).click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'Defense',
      );
    });
  });

test.describe('small phone', () => {
  test.use({ viewport: SMALL_PHONE });

  test('the Storyteller’s tabs fit, and the day outcome is confirmed', async ({
    page,
  }) => {
    await skipTutorials(page);
    await closeNightPopups(page);
    await openFixture(page, 'voting');
    await expect(
      page.getByRole('region', { name: 'Live votes' }),
    ).toBeVisible();
    await expect(() => expectTabsApart(page)).toPass({ timeout: 10_000 });

    // Votes tallied (QAREVW): the Storyteller rules on the vote's leader,
    // the death is done with that, and the next night begins.
    await openFixture(page, 'day-review');
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText('Enough votes');
    await expect(() => expectTabsApart(page)).toPass({ timeout: 10_000 });
    await expect(
      page.getByRole('button', { name: 'No execution' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Execute Player 2' }).click();
    await expect(heading).toHaveText('Player 2 is dead');
    await page.getByRole('button', { name: 'Start night 2' }).click();
    await expect(heading).toHaveText('Night 2');
  });

  test('executing somebody the votes did not choose asks first, and the player pages say only what happened', async ({
    page,
  }) => {
    await skipTutorials(page);
    await closeNightPopups(page);
    await openFixture(page, 'day-review');
    await page.getByRole('button', { name: 'Execute someone else' }).click();
    const pick = page.getByRole('dialog', { name: 'Execute someone else' });
    await pick.getByRole('button', { name: 'Player 5' }).click();
    const question = page.getByRole('dialog', { name: 'Execute Player 5?' });
    await expect(question).toContainText('The votes did not decide this.');
    await page.keyboard.press('Escape');

    // Sparing the leader reads as a day without an execution.
    await page.getByRole('button', { name: 'No execution' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'No execution',
    );
    await viewAs(page, 'Player 3');
    await expect(
      page.getByRole('heading', { name: 'No one was executed' }),
    ).toBeVisible();
    await expect(page.locator('main')).not.toContainText(/spare/i);
  });
});
