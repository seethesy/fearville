// The Storyteller's setup runs as four steps under one tab. In the lobby the
// first two tabs read Lobby and Setup (Game and Seats once the first night
// starts). Setup shows Roles, Seats, Setup and Night Rite in order; any step
// opens in one tap, and a step is marked while the server reports something
// left to do there. The marks clear without a reload as each requirement is
// met. The Lobby tab's Ready to start? lists the steps with Fix to open
// each, and Start the first night stays disabled with "Fix the marked steps
// to start." while any step is marked. Phone (390×844) and desktop width.
import { expect, test, type Page } from '@playwright/test';
import {
  PHONE,
  expectNoSidewaysScroll,
  openSizedFixture,
  openTab,
  skipTutorials,
} from './support';

const WIDE = { width: 1440, height: 900 };
const STEPS = ['Roles', 'Seats', 'Setup', 'Night Rite'];
const steps = (page: Page) =>
  page.getByRole('navigation', { name: 'Setup steps' }).getByRole('button');
const step = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Setup steps' })
    .getByRole('button', { name: new RegExp(`^${name},`) });
const start = (page: Page) =>
  page.getByRole('button', { name: 'Start the first night', exact: true });
const ready = (page: Page) =>
  page.getByRole('region', { name: 'Ready to start?' });

/** The step's mark, as the step button names it. */
async function expectMarked(page: Page, name: string, marked: boolean) {
  await expect(step(page, name)).toHaveAccessibleName(
    `${name}, ${marked ? 'something left to do' : 'done'}`,
  );
}

/** The step bar lists the four steps in order and each opens in one tap. */
async function expectSteps(page: Page) {
  await expect(steps(page)).toHaveCount(4);
  for (const [i, name] of STEPS.entries())
    await expect(steps(page).nth(i)).toHaveAccessibleName(
      new RegExp(`^${name},`),
    );
  for (const name of [...STEPS].reverse()) {
    await step(page, name).click();
    await expect(step(page, name)).toHaveAttribute('aria-current', 'step');
    await expect(
      page.getByRole('region', { name: `${name} step`, exact: true }),
    ).toBeVisible();
    for (const other of STEPS.filter((s) => s !== name))
      await expect(
        page.getByRole('region', { name: `${other} step`, exact: true }),
      ).toBeHidden();
  }
}

for (const [label, size] of [
  ['phone', PHONE],
  ['desktop', WIDE],
] as const)
  test(`${label}: the Setup tab runs four steps, marks what is left and unlocks Start as each is met`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await skipTutorials(page);
    await page.setViewportSize(size);
    // A 9-seat Standard lobby with the Night Rite on and every vigil filled.
    await openSizedFixture(page, 'lobby', { seats: 9, script: 'horrors' });

    // The first two tabs read Lobby and Setup.
    await expect(page.getByRole('tab').nth(0)).toHaveAccessibleName('Lobby');
    await expect(page.getByRole('tab').nth(1)).toHaveAccessibleName('Setup');

    // Ready to start?: Start is disabled and says why; Fix opens the step.
    await expect(ready(page)).toBeVisible();
    await expect(start(page)).toBeDisabled();
    await expect(start(page)).toHaveAccessibleDescription(
      'Fix the marked steps to start.',
    );
    await ready(page)
      .getByRole('button', { name: 'Fix roles and curses chosen' })
      .click();
    await expect(page.getByRole('tab', { name: 'Setup' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(step(page, 'Roles')).toHaveAttribute('aria-current', 'step');
    await expectSteps(page);
    await expectNoSidewaysScroll(page);

    // A fresh lobby: Roles, Seats and Setup are marked, the Night Rite not.
    await expectMarked(page, 'Roles', true);
    await expectMarked(page, 'Seats', true);
    await expectMarked(page, 'Setup', true);
    await expectMarked(page, 'Night Rite', false);

    // Roles: a preset fills the role set and clears the mark.
    await step(page, 'Roles').click();
    const roles = page.getByRole('region', { name: 'Roles step' });
    const fire = roles
      .getByRole('group', { name: 'Role presets' })
      .getByRole('button', { name: /^Fear and fire/ });
    await fire.click();
    await expect(fire).toHaveAttribute('aria-pressed', 'true');
    await expectMarked(page, 'Roles', false);
    await expectMarked(page, 'Seats', true);

    // Seats: Shuffle onto seats places the set and clears the mark.
    await roles.getByRole('button', { name: /^Next: seats/ }).click();
    await expect(step(page, 'Seats')).toHaveAttribute('aria-current', 'step');
    await page
      .getByRole('region', { name: 'Seats step' })
      .getByRole('button', { name: 'Shuffle onto seats' })
      .click();
    await expectMarked(page, 'Seats', false);
    // Setup still has picks to make; its next bar lists them.
    await step(page, 'Setup').click();
    const setup = page.getByRole('region', { name: 'Setup step' });
    await expect(
      setup.getByRole('button', { name: /^Next: Night Rite/ }),
    ).toBeDisabled();
    await expect(setup).toContainText('Choose a target for');

    // Night Rite: a seat out of its vigil marks the step; Shuffle clears it.
    await step(page, 'Night Rite').click();
    const rite = page
      .getByRole('region', { name: 'Night Rite step' })
      .getByRole('region', { name: 'Night Rite', exact: true });
    await rite
      .getByRole('radiogroup', { name: 'Player 2’s vigil', exact: true })
      .getByRole('radio', { name: 'Not placed', exact: true })
      .click();
    await rite.getByRole('button', { name: 'Save Rite setup' }).click();
    await expectMarked(page, 'Night Rite', true);
    await rite.getByRole('button', { name: 'Shuffle vigils' }).click();
    await expectMarked(page, 'Night Rite', false);
    await expectNoSidewaysScroll(page);

    // The Lobby's rows follow: only the setup picks are left.
    await openTab(page, 'Lobby');
    for (const row of [
      'Roles and curses chosen',
      'Roles and curses placed on seats',
      'Everyone in a vigil',
    ])
      await expect(
        ready(page).getByRole('button', { name: `Edit ${row.toLowerCase()}` }),
      ).toBeVisible();
    await expect(
      ready(page).getByRole('button', { name: 'Fix setup decisions made' }),
    ).toBeVisible();
    await expect(start(page)).toBeDisabled();
  });

test('once the first night starts the first two tabs read Game and Seats', async ({
  page,
}) => {
  await skipTutorials(page);
  await page.setViewportSize(WIDE);
  await openSizedFixture(page, 'night-1', { seats: 9, script: 'horrors' });
  await expect(page.getByRole('tab').nth(0)).toHaveAccessibleName('Game');
  // The Seats tab carries the player count.
  await expect(page.getByRole('tab').nth(1)).toHaveAccessibleName(/^Seats\b/);
  await expect(
    page.getByRole('navigation', { name: 'Setup steps' }),
  ).toHaveCount(0);
});
