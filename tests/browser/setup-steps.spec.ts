// The Storyteller's setup runs as four steps under one tab. In the lobby the
// first two tabs read Lobby and Setup (Game and Seats once the first night
// starts). Setup shows Roles, Seats, Setup and Night Rite in order; any step
// opens in one tap, and a step is marked while the server reports something
// left to do there. The marks clear without a reload as each requirement is
// met. The Lobby tab has the same four lanterns, a line for each step that
// says what is missing, and Start the first night, which stays disabled and
// names the first thing missing. Phone (390×844) and desktop width.
import { expect, test, type Page } from '@playwright/test';
import {
  PHONE,
  chooseFromDropdown,
  expectAccessible,
  expectNoSidewaysScroll,
  onPhone,
  openSizedFixture,
  placeRoleSet,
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
/** The Lobby's lines: what each step still needs. */
const missing = (page: Page) =>
  page.getByRole('list', { name: 'Left to do' }).getByRole('listitem');
/** What an open step still needs, over the button to the next one. */
const foot = (page: Page) => page.locator('.setup-missing:visible');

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
  test(`${label}: the Setup tab runs four steps, marks what is left and unlocks Start as each is met${onPhone(size === PHONE)}`, async ({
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

    // Start is disabled and names the first thing missing; a lantern opens
    // its step.
    await expect(missing(page).first()).toContainText(/^Roles\s*Choose /);
    await expect(start(page)).toBeDisabled();
    await expect(start(page)).toHaveAccessibleDescription(/^Roles Choose /);
    await step(page, 'Roles').click();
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
    await expect(roles).toBeVisible();
    if (size === PHONE) await expectAccessible(page, 'setup');
    await chooseFromDropdown(page, 'Preset', 'Fear and fire');
    await expectMarked(page, 'Roles', false);
    await expectMarked(page, 'Seats', true);

    // Seats: placing every role and the curse clears the mark.
    await roles.getByRole('button', { name: 'Next: Seats' }).click();
    await expect(step(page, 'Seats')).toHaveAttribute('aria-current', 'step');
    await placeRoleSet(page);
    await expectMarked(page, 'Seats', false);
    // Setup still has picks to make; its foot lists them and leads on.
    await step(page, 'Setup').click();
    await expect(foot(page)).toContainText('Still to choose: Horror masks');
    await page
      .getByRole('region', { name: 'Setup step' })
      .getByRole('button', { name: 'Next: Night Rite' })
      .click();
    await expect(step(page, 'Night Rite')).toHaveAttribute(
      'aria-current',
      'step',
    );

    // Night Rite: a seat out of its vigil marks the step; Shuffle clears it.
    const rite = page
      .getByRole('region', { name: 'Night Rite step' })
      .getByRole('region', { name: 'Night Rite', exact: true });
    await rite.getByRole('button', { name: /^Player 2, in / }).click();
    await rite
      .getByRole('button', { name: 'Take Player 2 out of the vigil' })
      .click();
    await expectMarked(page, 'Night Rite', true);
    await expect(foot(page)).toHaveText('1 player not in a vigil.');
    await rite.getByRole('button', { name: 'Shuffle vigils' }).click();
    await expectMarked(page, 'Night Rite', false);
    await expectNoSidewaysScroll(page);

    // The last step leads back to the Lobby, where only the setup picks are
    // left.
    await page.getByRole('button', { name: 'Finish setup' }).click();
    await expect(page.getByRole('tab', { name: 'Lobby' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(missing(page)).toHaveCount(1);
    await expect(missing(page)).toContainText('Still to choose: Horror masks');
    for (const name of STEPS) await expectMarked(page, name, name === 'Setup');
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
