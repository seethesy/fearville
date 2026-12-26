// The Storyteller's setup decisions in the Setup tab's Setup step: player
// picks are tiles with the players' pictures, names and roles, role picks the
// Roles step's role buttons with their strength and card. No pick is a select.
import { expect, test, type Page } from '@playwright/test';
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

test('no selects; the Horror is dim as the Executioner’s target, says why and is never picked', async ({
  page,
}) => {
  const step = await openSetupDecisions(page);
  // Every pick is a player's tile or a role button.
  await expect(step.locator('select')).toHaveCount(0);
  await expect(step.getByRole('combobox')).toHaveCount(0);

  const target = step.getByRole('group', { name: 'Executioner’s target' });
  await expect(target.getByRole('button')).toHaveCount(12);
  const horror = target
    .getByRole('button')
    .filter({ hasText: 'The Executioner’s target is never the Horror.' });
  await expect(horror).toHaveCount(1);
  await expect(horror).toBeDisabled();
  await horror.dispatchEvent('click');
  await expect(horror).toHaveAttribute('aria-pressed', 'false');
  // An allowed player's tile has the role under the name.
  const allowed = target.getByRole('button', { disabled: false }).first();
  await expect(allowed.locator('small')).not.toBeEmpty();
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
  // Each other pick: focus the first choosable tile and press Space.
  for (const card of await step.locator('.decision-card').all()) {
    if (
      (await card.locator('.decision-chip').getAttribute('data-done')) !== null
    )
      continue;
    const option = card
      .locator(
        '.player-tile:enabled, .role-button:not([aria-disabled="true"]):enabled',
      )
      .first();
    await expect(option).toBeEnabled();
    await option.focus();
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
    // Every tile's box, measured in the page.
    const boxes = await step
      .locator('.player-tile, [role="radio"], [role="checkbox"]')
      .evaluateAll((options) =>
        options.map((el) => {
          const r = el.getBoundingClientRect();
          return {
            name: el.getAttribute('aria-label') ?? el.textContent,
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
