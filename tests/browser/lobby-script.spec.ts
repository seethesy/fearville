// FEAR-74: the Storyteller switches a Horrors lobby between Standard and
// Plus, at phone (390×844) and desktop width. A Standard lobby with more than
// 10 seats (saved before FEAR-35 capped Standard at 10) can't be dealt: the
// Deal roles dialog says to switch to Plus, and switching lets it go on.
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  expectNoSidewaysScroll,
  expectWithinWidth,
  openSizedFixture,
  skipTutorials,
} from './support';

const STANDARD = 'Horrors of Fearville';
const PLUS = 'Horrors of Fearville Plus';

/** The lobby's "Selected script" line shows this script. */
const expectScript = (page: Page, name: string) =>
  expect(
    page.getByRole('paragraph').filter({ hasText: /^Selected script:/ }),
  ).toHaveText(new RegExp(`^Selected script:\\s*${name}$`));

/** Change the role script through its dialog's bubble picker. */
async function changeScript(page: Page, option: string) {
  await page.getByRole('button', { name: 'Change role script' }).click();
  const dialog = page.getByRole('dialog', { name: 'Change role script' });
  await expect(dialog).toBeVisible();
  await expectWithinWidth(dialog);
  const scripts = dialog.getByRole('radiogroup', { name: 'Role script' });
  await scripts.getByRole('radio', { name: option, exact: true }).click();
  await expect(
    scripts.getByRole('radio', { name: option, exact: true }),
  ).toHaveAttribute('aria-checked', 'true');
  await dialog.getByRole('button', { name: 'Change role script' }).click();
  await expect(dialog).toBeHidden();
}

test('the Storyteller switches Standard and Plus; a Standard table over 10 seats is told to switch to Plus', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await skipTutorials(page);

  // Phone: a 9-seat Standard lobby switches to Plus.
  await page.setViewportSize(PHONE);
  await openSizedFixture(page, 'lobby', { seats: 9, script: 'horrors' });
  await expectScript(page, STANDARD);
  await changeScript(page, `${PLUS} (8–20)`);
  await expectScript(page, PLUS);
  await expectNoSidewaysScroll(page);

  // Desktop: and back to Standard.
  await page.setViewportSize(DESKTOP);
  await changeScript(page, `${STANDARD} (5–10)`);
  await expectScript(page, STANDARD);

  // A Standard lobby with 12 seats.
  await openSizedFixture(page, 'lobby-oversized', {});
  await expectScript(page, STANDARD);
  await page.getByRole('button', { name: 'Deal roles & begin night' }).click();
  const deal = page.getByRole('dialog', { name: 'Deal roles & begin night' });
  await expect(deal).toBeVisible();
  // The table still needs its Horror masks before the dialog sends anything.
  await expect(
    deal.getByText(/^Still to choose: .*Horror mask 1/),
  ).toBeVisible();
  for (const n of [1, 2, 3]) {
    await deal
      .getByRole('button', { name: `Horror mask ${n}: Choose…` })
      .click();
    const masks = deal.getByRole('radiogroup', { name: `Horror mask ${n}` });
    await masks.getByRole('radio', { disabled: false }).first().click();
    await expect(masks).toBeHidden();
  }
  await expect(deal.locator('.missing-picks')).toHaveCount(0);
  const confirm = deal.getByRole('button', { name: 'Confirm' });
  await expect(confirm).toBeEnabled();
  await confirm.click();
  const message = deal.getByRole('alert').filter({ hasText: 'Switch to' });
  await expect(message).toHaveText(
    `${STANDARD} seats up to 10 players. Switch to ${PLUS} to play with 12.`,
  );
  await expectWithinWidth(message);
  // Phone: the message fits too.
  await page.setViewportSize(PHONE);
  // The dialog re-centres after the resize.
  await expect
    .poll(() => message.evaluate((el) => el.getBoundingClientRect().left))
    .toBeGreaterThanOrEqual(0);
  await expectWithinWidth(message);
  await expectNoSidewaysScroll(page);
  await page.keyboard.press('Escape');
  await expect(deal).toBeHidden();

  // Switching to Plus seats all 12: the role presets for 12 appear.
  await changeScript(page, `${PLUS} (8–20)`);
  await expectScript(page, PLUS);
  const presets = page.getByRole('region', {
    name: 'Role presets (Storyteller only)',
  });
  await expect(presets).toBeVisible();
  await expect(
    presets.getByRole('group', { name: 'Role presets' }).getByRole('button'),
  ).not.toHaveCount(0);
});
