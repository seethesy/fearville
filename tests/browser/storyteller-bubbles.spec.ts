// The Storyteller's setup picks are team-coloured bubble pickers.
// Player picks are inline bubbles; role picks open a popover grouped by team.
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  expectNoSidewaysScroll,
  expectWithinWidth,
  openFixture,
  openSetupStep,
  openTab,
  PHONE,
  skipTutorials,
} from './support';

/**
 * The 12-seat Horrors lobby with characters dealt, one an Executioner: the
 * setup picks from the Setup tab's Setup step.
 */
async function openDealDialog(page: Page) {
  await skipTutorials(page);
  await openFixture(page, 'deal-roles');
  await openSetupStep(page, 'Setup');
  await page.getByRole('button', { name: 'Choose setup picks' }).click();
  const dialog = page.getByRole('dialog', { name: 'Save setup picks' });
  await expect(dialog).toBeVisible();
  return dialog;
}

const background = (locator: Locator) =>
  locator.evaluate((el) => getComputedStyle(el).backgroundColor);

test('no selects; the Horror is grey as the Executioner’s target until the override', async ({
  page,
}) => {
  const dialog = await openDealDialog(page);
  // Every pick is a bubble picker.
  await expect(dialog.locator('select')).toHaveCount(0);
  await expect(dialog.getByRole('combobox')).toHaveCount(0);
  await expect(dialog.getByRole('radiogroup').first()).toBeVisible();

  const target = dialog.getByRole('radiogroup', {
    name: /Executioner’s target/,
  });
  const horror = target.getByRole('radio').filter({ hasText: /is the Horror/ });
  await expect(horror).toHaveCount(1);
  await expect(horror).toHaveAttribute('aria-disabled', 'true');
  expect(await background(horror)).toBe('rgb(36, 36, 40)'); // grey
  // Its card says why.
  await horror.hover();
  const name = (await horror.getAttribute('aria-label'))!;
  const card = dialog.getByRole('note', { name: `${name} card` });
  await expect(card).toContainText(
    'Can’t pick: ' +
      name +
      ' is the Horror. The Executioner’s target is never the Horror.',
  );
  await expect(card).toContainText('Horror · Evil');
  // A click on a greyed bubble never picks it (force: Playwright won't click
  // an aria-disabled element otherwise).
  await horror.click({ force: true });
  await expect(horror).toHaveAttribute('aria-checked', 'false');

  // The override makes the soft-rule pick red and choosable.
  await dialog
    .getByRole('checkbox', { name: 'Override standard rules' })
    .click();
  await expect(horror).not.toHaveAttribute('aria-disabled', 'true');
  await expect(horror).toHaveAttribute('data-tone', 'evil');
  expect(await background(horror)).toBe('rgb(77, 52, 49)'); // red tint
  await horror.click();
  await expect(horror).toHaveAttribute('aria-checked', 'true');
  expect(await background(horror)).toBe('rgb(224, 103, 90)'); // red fill
  await expect(
    dialog.getByText(/is the Horror\. The Executioner’s target/).last(),
  ).toBeVisible();
});

test('a role bubble’s card shows its team, description and strength', async ({
  page,
}) => {
  const dialog = await openDealDialog(page);
  const trigger = dialog.getByRole('button', { name: /^Horror mask 1:/ });
  await trigger.click();
  const masks = dialog.getByRole('radiogroup', { name: 'Horror mask 1' });
  await expect(masks).toBeVisible();
  const villagers = masks.getByRole('group', { name: 'Villagers' });
  await expect(villagers).toBeVisible();

  // Hover.
  const first = villagers.getByRole('radio', { disabled: false }).first();
  await first.hover();
  const firstName = (await first.getAttribute('aria-label'))!;
  const card = dialog.getByRole('note', { name: `${firstName} card` });
  await expect(card).toContainText('Villager · Good');
  await expect(card.locator('.strength-pips')).toBeVisible();
  await expect(card).toContainText(/strength \d of 5/);
  await expect(card.locator('.bubble-card-text')).not.toBeEmpty();

  // Focus (keyboard): the card follows the focused bubble.
  await page.mouse.move(0, 0);
  await expect(first).toBeFocused();
  await page.keyboard.press('ArrowRight');
  const focused = masks.locator('[role="radio"]:focus');
  const focusedName = (await focused.getAttribute('aria-label'))!;
  expect(focusedName).not.toBe(firstName);
  await expect(
    dialog.getByRole('note', { name: `${focusedName} card` }),
  ).toContainText(/ · (Good|Evil)/);

  // Escape closes the popover, not the dialog.
  await page.keyboard.press('Escape');
  await expect(masks).toBeHidden();
  await expect(dialog).toBeVisible();
  await expect(trigger).toBeFocused();
});

test('Seats “Assign character” opens the role popover grouped by team', async ({
  page,
}) => {
  await skipTutorials(page);
  await openFixture(page, 'deal-roles');
  await openSetupStep(page, 'Seats');
  const trigger = page
    .getByRole('button', { name: /^Assign character to / })
    .first();
  await expect(trigger).toBeVisible();
  await expect(page.locator('.seat-role-assignment select')).toHaveCount(0);
  await trigger.click();
  const roles = page.getByRole('radiogroup', { name: 'Assign character' });
  await expect(roles).toBeVisible();
  for (const team of ['Villagers', 'Travelers', 'Haunts', 'Horrors'])
    await expect(roles.getByRole('group', { name: team })).toBeVisible();
  // The seat's current role is the checked bubble.
  await expect(roles.getByRole('radio', { checked: true })).toHaveCount(1);
  // Choosing a role assigns it and closes the popover.
  const pick = roles
    .getByRole('group', { name: 'Villagers' })
    .getByRole('radio', { checked: false })
    .first();
  const role = (await pick.getAttribute('aria-label'))!;
  await pick.click();
  await expect(roles).toBeHidden();
  await expect(
    page.getByRole('button', {
      name: new RegExp(`^Assign character to .*: ${role}$`),
    }),
  ).toHaveCount(1);
});

/** Text of the focused element's picker, for the keyboard walk below. */
const focusInfo = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el) return null;
    const field = el.closest('.bubble-field');
    const label = field?.querySelector('[id$="-label"]')?.textContent ?? '';
    return {
      role: el.getAttribute('role'),
      trigger: el.classList.contains('bubble-trigger'),
      expanded: el.getAttribute('aria-expanded'),
      name: el.getAttribute('aria-label') ?? el.textContent ?? '',
      disabled: el.getAttribute('aria-disabled') === 'true',
      label,
      chosen: !!field?.querySelector(
        '[role="radio"][aria-checked="true"]:not([aria-label="None"])',
      ),
      empty: !!field?.querySelector('.bubble-value[data-tone="empty"]'),
    };
  });

test('the Storyteller fills every setup pick by keyboard, saves them and starts the first night', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const dialog = await openDealDialog(page);
  const description = await dialog
    .locator('[data-slot="dialog-description"]')
    .textContent();
  const curses = Number(/Place (\d+) curse/.exec(description ?? '')?.[1] ?? 0);
  let placed = 0;
  const stillToChoose = async () =>
    (await dialog.locator('.missing-picks').count())
      ? ((await dialog.locator('.missing-picks').textContent()) ?? '')
      : '';
  const needed = async (label: string) =>
    (await stillToChoose()).includes(label) ||
    (/curse \((hidden|shown)\)/.test(label) && placed < curses);
  /** Arrow to the next choosable bubble that is not "None". */
  const arrowToChoosable = async () => {
    for (let i = 0; i < 40; i++) {
      const f = (await focusInfo(page))!;
      if (f.role === 'radio' && !f.disabled && f.name !== 'None') return;
      await page.keyboard.press('ArrowRight');
    }
    throw Error('No choosable bubble.');
  };

  await page.keyboard.press('Tab');
  let saved = false;
  for (let step = 0; step < 400 && !saved; step++) {
    const f = await focusInfo(page);
    if (
      f?.trigger &&
      f.expanded === 'false' &&
      f.empty &&
      (await needed(f.label))
    ) {
      await page.keyboard.press('Enter');
      await arrowToChoosable();
      await page.keyboard.press('Enter');
      if (/curse \(/.test(f.label)) placed++;
      continue; // focus is back on the button, now filled
    }
    if (f?.role === 'radio' && !f.chosen && (await needed(f.label))) {
      await arrowToChoosable();
      await page.keyboard.press('Space');
      if (/curse \(/.test(f.label)) placed++;
    } else if (
      f?.name === 'Save setup picks' &&
      !(await stillToChoose()) &&
      placed >= curses
    ) {
      await expect(
        dialog.getByRole('button', { name: 'Save setup picks' }),
      ).toBeEnabled();
      await page.keyboard.press('Enter');
      saved = true;
      break;
    }
    await page.keyboard.press('Tab');
  }
  expect(saved, 'reached an enabled Save setup picks button').toBe(true);
  await expect(dialog).toBeHidden();
  // Nothing is left to do: the first night starts from the Lobby tab.
  await openTab(page, 'Lobby');
  const start = page.getByRole('button', {
    name: 'Start the first night',
    exact: true,
  });
  await expect(start).toBeEnabled();
  await start.click();
  await expect(start).toHaveCount(0);
  await expect(page.getByRole('tab').first()).toHaveAccessibleName('Game');
});

test.describe('phone', () => {
  test.use({ viewport: PHONE });

  test('at 390×844 the dialog never scrolls sideways and bubbles are at least 44 px tall', async ({
    page,
  }) => {
    const dialog = await openDealDialog(page);
    // Open one role popover too.
    await dialog.getByRole('button', { name: /^Horror mask 1:/ }).click();
    await expect(
      dialog.getByRole('radiogroup', { name: 'Horror mask 1' }),
    ).toBeVisible();
    await expectNoSidewaysScroll(page);
    expect(
      await dialog.evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(0);
    // Every bubble's box, measured in the page (no scrolling needed).
    const boxes = await dialog.getByRole('radio').evaluateAll((radios) =>
      radios.map((el) => {
        const r = el.getBoundingClientRect();
        return {
          name: el.getAttribute('aria-label'),
          height: r.height,
          left: r.left,
          right: r.right,
        };
      }),
    );
    expect(boxes.length).toBeGreaterThan(10);
    for (const box of boxes) {
      expect(box.height, `${box.name} height`).toBeGreaterThanOrEqual(44);
      expect(box.left, `${box.name} left`).toBeGreaterThanOrEqual(0);
      expect(box.right, `${box.name} right`).toBeLessThanOrEqual(PHONE.width);
    }
    await expectWithinWidth(
      dialog.getByRole('button', { name: /^Horror mask 1:/ }),
    );
  });
});
