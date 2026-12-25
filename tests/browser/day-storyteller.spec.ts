// The Storyteller's day. The vote grid keeps each player's Y, N, A on one
// row from a 320 px phone up, under a count bar that stays in view; the
// phase's next step stands apart from the other actions; tab labels do not
// overlap at 320 px, and the Storyteller confirms the day's outcome.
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

    test(`the Storyteller sets votes from one row per player under a count bar that stays in view${onPhone(label === 'phone')}`, async ({
      page,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      // Twelve alive, five yes votes recorded, Player 2 nominated.
      await openFixture(page, 'voting');
      const votes = page.getByRole('region', { name: 'Live votes' });
      const bar = votes.locator('.vote-count-bar');
      await expect(bar).toContainText('Yes 5');
      await expect(bar).toContainText('Waiting 6');
      await expect(bar).toContainText('6 votes to execute · 1 more needed');

      // Each player's name and control share one row, on screen.
      const rows = votes.locator('.vote-grid-row');
      await expect(rows).toHaveCount(12);
      await expect(rows.filter({ hasText: /^Player 2/ })).toContainText(
        'Nominee',
      );
      await expect(async () => {
        const rowBoxes: [string, Awaited<ReturnType<typeof boxOf>>][] = [];
        for (const row of await rows.all()) {
          const nameBox = row.locator('.vote-grid-name');
          const name = (await nameBox.innerText()).trim();
          const control = row
            .getByRole('group', { name: `Change vote for ${name}` })
            .or(row.locator('.vote-grid-status'));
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
          for (const choice of ['Yes', 'No', 'Abstain'])
            if (name !== 'Player 2') {
              const button = row.getByRole('button', {
                name: choice,
                exact: true,
              });
              const b = await boxOf(button);
              expect(b.width).toBeGreaterThanOrEqual(44);
              expect(b.height).toBeGreaterThanOrEqual(44);
            }
          rowBoxes.push([name, await boxOf(row)]);
        }
        expectNoOverlap(rowBoxes);
      }).toPass({ timeout: 10_000 });
      await expectNoSidewaysScroll(page);

      // The Storyteller records Player 7's no; the bar counts it at once.
      const row7 = rows.filter({ hasText: /^Player 7/ });
      await row7.getByRole('button', { name: 'No', exact: true }).click();
      await expect(
        row7.getByRole('button', { name: 'No', exact: true }),
      ).toHaveAttribute('aria-pressed', 'true');
      await expect(bar).toContainText('No 1');
      await expect(bar).toContainText('Waiting 5');
      await row7.getByRole('button', { name: 'Yes', exact: true }).click();
      await expect(bar).toContainText('Yes 6');
      await expect(bar).toContainText('6 votes to execute · Enough to execute');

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

      // One primary action, in the day card above the grid; the rest are
      // secondary under it, and the grid replaces the Storyteller's own vote
      // dialog.
      const panel = page.locator('.flow-panel');
      const primary = page.locator('section.next-action').getByRole('button');
      await expect(primary).toHaveText('Close voting');
      await expect(panel.locator('.primary')).toHaveCount(0);
      await expect(
        panel.getByRole('button', { name: 'Cast your vote' }),
      ).toHaveCount(0);
      const others = panel.locator('.actions button');
      for (const other of await others.all())
        expect((await boxOf(other)).y).toBeGreaterThan(
          (await boxOf(primary)).y,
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

    // Votes tallied (QAREVW): the Storyteller confirms the day's outcome,
    // resolving the execution first, and the next night begins.
    await openFixture(page, 'day-review');
    await expect(
      page.getByRole('heading', { name: 'The day’s decision.' }),
    ).toBeVisible();
    await expect(page.getByText('Player 2 leads the vote')).toBeVisible();
    await expect(() => expectTabsApart(page)).toPass({ timeout: 10_000 });
    const confirm = page.getByRole('button', { name: 'Start the night' });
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
