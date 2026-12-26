// The Storyteller's setup decisions in the Setup tab's Setup step: player
// picks are team-coloured inline bubble pickers, role picks the Roles step's
// role buttons with their strength and card. No pick is a select.
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  expectNoSidewaysScroll,
  expectWithinWidth,
  openFixture,
  openSetupStep,
  openTab,
  PHONE,
  placeRoleSet,
  skipTutorials,
} from './support';

/**
 * The 12-seat Horrors lobby with characters dealt, one an Executioner: the
 * Setup tab's Setup step.
 */
async function openSetupDecisions(page: Page) {
  await skipTutorials(page);
  await openFixture(page, 'deal-roles');
  await openSetupStep(page, 'Setup');
  const step = page.getByRole('region', { name: 'Setup step' });
  await expect(
    step.getByRole('region', { name: 'Horror masks' }),
  ).toBeVisible();
  return step;
}

/** The color a token of app/styles/tokens.css paints. */
const tokenColor = (page: Page, token: string) =>
  page.evaluate((name) => {
    const probe = document.createElement('i');
    probe.style.color = `var(${name})`;
    document.body.appendChild(probe);
    const { color } = getComputedStyle(probe);
    probe.remove();
    return color;
  }, token);

const background = (locator: Locator) =>
  locator.evaluate((el) => getComputedStyle(el).backgroundColor);

test('no selects; the Horror is grey as the Executioner’s target and never picked', async ({
  page,
}) => {
  const step = await openSetupDecisions(page);
  // Every pick is a bubble picker or a role button.
  await expect(step.locator('select')).toHaveCount(0);
  await expect(step.getByRole('combobox')).toHaveCount(0);

  const target = step
    .getByRole('region', { name: 'Executioner’s target' })
    .getByRole('radiogroup', { name: 'Executioner’s target' });
  const horror = target.getByRole('radio').filter({ hasText: /is the Horror/ });
  await expect(horror).toHaveCount(1);
  await expect(horror).toHaveAttribute('aria-disabled', 'true');
  expect(await background(horror)).toBe(await tokenColor(page, '--card')); // grey
  // Its card says why.
  await horror.hover();
  const name = (await horror.getAttribute('aria-label'))!;
  const card = step.getByRole('note', { name: `${name} card` });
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
  // An allowed player's bubble is team-coloured.
  const villager = target.locator('[role="radio"][data-tone="good"]').first();
  await expect(villager).not.toHaveAttribute('aria-disabled', 'true');
});

test('a Horror mask is a role button with its strength, and its card opens as in the Roles step', async ({
  page,
}) => {
  const step = await openSetupDecisions(page);
  const masks = step.getByRole('region', { name: 'Horror masks' });
  const group = masks.getByRole('group', {
    name: 'Villager roles not in play',
  });
  const first = group.getByRole('checkbox').first();
  await expect(first).toBeVisible();
  await expect(first).toHaveAccessibleDescription(/^Strength \d of 5$/);
  await expect(first.locator('.strength-pips')).toBeVisible();
  // Hover opens its card with the description and four ratings.
  await first.hover();
  const name = (await first.getAttribute('aria-label'))!;
  const card = page.getByRole('note', { name: `${name} card` });
  await expect(card).toBeVisible();
  await expect(card.getByRole('listitem')).toHaveCount(4);
  await page.mouse.move(0, 0);
  // Choosing three fills the chip; the rest are greyed with the reason.
  const boxes = group.getByRole('checkbox');
  for (let i = 0; i < 3; i++) {
    await boxes.nth(i).click();
    await expect(boxes.nth(i)).toHaveAttribute('aria-checked', 'true');
    await expect(masks.locator('.decision-chip')).toHaveText(`${i + 1} of 3`);
  }
  await expect(masks.locator('.decision-chip')).toHaveAttribute('data-done');
  await expect(boxes.nth(3)).toHaveAttribute('aria-disabled', 'true');
  // Taking one off frees a place.
  await boxes.nth(1).click();
  await expect(masks.locator('.decision-chip')).toHaveText('2 of 3');
  await expect(boxes.nth(3)).not.toHaveAttribute('aria-disabled', 'true');
});

test('Seats places roles with chips: no select and no role popover', async ({
  page,
}) => {
  await skipTutorials(page);
  await openFixture(page, 'deal-roles');
  await openSetupStep(page, 'Seats');
  const step = page.getByRole('region', { name: 'Seats step' });
  await expect(step.locator('select')).toHaveCount(0);
  await expect(
    step.getByRole('button', { name: /^Assign character to / }),
  ).toHaveCount(0);
  await expect(
    step.getByRole('button', { name: /, on Player 1$/ }).first(),
  ).toBeVisible();
});

test('the Storyteller makes every setup decision by keyboard and starts the first night', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openSetupDecisions(page);
  // The role set's curses go on Villagers in the Seats step first.
  await placeRoleSet(page);
  await openSetupStep(page, 'Setup');
  const step = page.getByRole('region', { name: 'Setup step' });
  // Horror masks: Tab to each role button and press Space.
  const masks = step
    .getByRole('region', { name: 'Horror masks' })
    .getByRole('checkbox');
  for (let i = 0; i < 3; i++) {
    // The card is disabled while its previous pick saves, and Space on a
    // disabled button does nothing.
    await expect(masks.nth(i)).toBeEnabled();
    await masks.nth(i).focus();
    await page.keyboard.press('Space');
    await expect(masks.nth(i)).toHaveAttribute('aria-checked', 'true');
  }
  // Each player pick: arrow to the first choosable bubble and press Space.
  for (const card of await step.locator('.decision-card').all()) {
    const group = card.getByRole('radiogroup');
    if (!(await group.count())) continue;
    const radios = group.getByRole('radio');
    await radios.first().focus();
    for (let i = 0; i < 20; i++) {
      const blocked = await page.evaluate(
        () => document.activeElement?.getAttribute('aria-disabled') === 'true',
      );
      if (!blocked) break;
      await page.keyboard.press('ArrowRight');
    }
    await page.keyboard.press('Space');
    await expect(card.locator('.decision-chip')).toHaveAttribute('data-done');
  }
  await expect(
    page
      .getByRole('navigation', { name: 'Setup steps' })
      .getByRole('button', { name: 'Setup, done' }),
  ).toBeVisible();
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

  test('at 390×844 the Setup step never scrolls sideways and every option is at least 44 px tall', async ({
    page,
  }) => {
    const step = await openSetupDecisions(page);
    await expectNoSidewaysScroll(page);
    // Every bubble and role button's box, measured in the page.
    const boxes = await step
      .locator('[role="radio"], [role="checkbox"]')
      .evaluateAll((options) =>
        options.map((el) => {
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
    for (const card of await step.locator('.decision-card').all())
      await expectWithinWidth(card);
  });
});
