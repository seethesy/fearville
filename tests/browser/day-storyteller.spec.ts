// The Storyteller's day on the smallest phone. Vote rows
// and tab labels do not overlap at 320 px, and the Storyteller
// confirms the day's outcome.
import { expect, test, type Page } from '@playwright/test';
import {
  SMALL_PHONE,
  boxOf,
  closeNightPopups,
  expectNoOverlap,
  expectNoSidewaysScroll,
  expectWithinWidth,
  openFixture,
  skipTutorials,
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
    // The visible label text (icons are aria-hidden), measured as a range.
    const text = await tab.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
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

test.describe('small phone', () => {
  test.use({ viewport: SMALL_PHONE });

  test('the Storyteller’s vote rows and tabs fit, and the day outcome is confirmed', async ({
    page,
  }) => {
    await skipTutorials(page);
    await closeNightPopups(page);
    await openFixture(page, 'voting');
    const votes = page.getByRole('region', { name: 'Live votes' });
    await expect(votes).toBeVisible();
    await expect(() => expectTabsApart(page)).toPass({ timeout: 10_000 });

    // Each row's name, status and Yes/No/Abstain buttons stay
    // apart and on screen, and rows never overlap one another.
    const rows = votes.locator('.membership-row');
    await expect(rows).toHaveCount(12);
    // Measure again until the layout settles (panels above still render).
    await expect(async () => {
      const rowBoxes: [string, Awaited<ReturnType<typeof boxOf>>][] = [];
      for (const row of await rows.all()) {
        const name = (
          await row.locator(':scope > span').first().innerText()
        ).trim();
        const parts: [string, Awaited<ReturnType<typeof boxOf>>][] = [
          [`${name} name`, await boxOf(row.locator(':scope > span').first())],
          [`${name} status`, await boxOf(row.getByRole('strong'))],
        ];
        const choices = row.getByRole('group', {
          name: `Change vote for ${name}`,
        });
        if (await choices.count())
          for (const choice of ['Yes', 'No', 'Abstain']) {
            const button = choices.getByRole('button', {
              name: choice,
              exact: true,
            });
            await expectWithinWidth(button);
            parts.push([`${name} ${choice}`, await boxOf(button)]);
          }
        expectNoOverlap(parts);
        rowBoxes.push([name, await boxOf(row)]);
      }
      expectNoOverlap(rowBoxes);
    }).toPass({ timeout: 10_000 });
    await expectNoSidewaysScroll(page);

    // The Storyteller records Player 7's vote from their row.
    const row7 = rows.filter({ hasText: /^Player 7/ });
    await row7.getByRole('button', { name: 'No', exact: true }).click();
    await expect(row7.getByRole('strong')).toHaveText('No');

    // Votes tallied (QAREVW): the Storyteller confirms the day's outcome,
    // resolving the execution first, and the next night begins.
    await openFixture(page, 'day-review');
    await expect(
      page.getByRole('heading', { name: 'The day’s decision.' }),
    ).toBeVisible();
    await expect(page.getByText('Player 2 leads the vote')).toBeVisible();
    await expect(() => expectTabsApart(page)).toPass({ timeout: 10_000 });
    const confirm = page.getByRole('button', { name: 'Confirm day outcome' });
    await confirm.click();
    const resolve = page.getByRole('button', {
      name: 'Resolve death · Player 2',
    });
    await resolve.click();
    const dialog = page.getByRole('dialog', {
      name: 'Resolve death · Player 2',
    });
    await expect(
      dialog.getByRole('button', { name: /^Use suggested result/ }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expectWithinWidth(dialog.getByRole('group', { name: 'Outcome' }));
    await dialog
      .getByRole('button', { name: 'Resolve death · Player 2' })
      .click();
    await expect(dialog).toBeHidden();
    await confirm.click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      /^Night 2$|wins\.$/,
    );
    await expect(confirm).toHaveCount(0);
  });
});
