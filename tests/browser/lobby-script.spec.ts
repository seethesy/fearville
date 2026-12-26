// The Storyteller switches a Horrors lobby between Standard and
// Plus, at phone (390×844) and desktop width. A Standard lobby with more than
// 10 seats (an old saved lobby) can't start: the Setup tab's Roles step is
// marked and says to switch to Plus, and switching lets it go on.
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  chooseFromDropdown,
  expectNoSidewaysScroll,
  expectWithinWidth,
  openSetupStep,
  openSizedFixture,
  skipTutorials,
} from './support';

const STANDARD = 'Horrors of Fearville';
const PLUS = 'Horrors of Fearville Plus';

/** The Roles step's Script dropdown names this script. */
const expectScript = (page: Page, name: string) =>
  expect(
    page
      .getByRole('region', { name: 'Roles step' })
      .getByRole('button', { name: /^Script: / }),
  ).toHaveAccessibleName(`Script: ${name}`);

/** Change the role script from the Roles step's Script dropdown. */
async function changeScript(page: Page, option: string) {
  await chooseFromDropdown(page, 'Script', option);
  await expectWithinWidth(
    page.getByRole('region', { name: 'Roles step' }).locator('.roles-pick-row'),
  );
}

test('the Storyteller switches Standard and Plus; a Standard table over 10 seats is told to switch to Plus', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await skipTutorials(page);

  // Phone: a 9-seat Standard lobby switches to Plus.
  await page.setViewportSize(PHONE);
  await openSizedFixture(page, 'lobby', { seats: 9, script: 'horrors' });
  await openSetupStep(page, 'Roles');
  await expectScript(page, STANDARD);
  await changeScript(page, PLUS);
  await expectScript(page, PLUS);
  await expectNoSidewaysScroll(page);

  // Desktop: and back to Standard.
  await page.setViewportSize(DESKTOP);
  await changeScript(page, STANDARD);
  await expectScript(page, STANDARD);

  // A Standard lobby with 12 seats: Start is disabled and the Roles step
  // says to switch to Plus.
  await openSizedFixture(page, 'lobby-oversized', {});
  const start = page.getByRole('button', {
    name: 'Start the first night',
    exact: true,
  });
  await expect(start).toBeDisabled();
  const switchText = `${STANDARD} seats up to 10 players. Switch to ${PLUS} to play with 12.`;
  await expect(
    page.getByRole('region', { name: 'Before the first night' }),
  ).toContainText(switchText);
  await openSetupStep(page, 'Roles');
  await expectScript(page, STANDARD);
  const roles = page.getByRole('region', { name: 'Roles step' });
  const message = roles.getByText(switchText);
  await expect(message).toBeVisible();
  await expectWithinWidth(message);
  // Phone: the message fits too.
  await page.setViewportSize(PHONE);
  await expectWithinWidth(message);
  await expectNoSidewaysScroll(page);
  await page.setViewportSize(DESKTOP);

  // Switching to Plus seats all 12: the role presets for 12 appear.
  await changeScript(page, PLUS);
  await expectScript(page, PLUS);
  const preset = roles.getByRole('button', { name: /^Preset: / });
  await expect(preset).toBeEnabled();
  await preset.click();
  await expect(
    roles.getByRole('radiogroup', { name: 'Preset' }).getByRole('radio'),
  ).not.toHaveCount(0);
});
