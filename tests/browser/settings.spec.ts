// Settings against the real account: each change is kept by itself, and one
// that cannot be saved goes back, on the account page and in the dialog the
// other pages open.
import { expect, test, type Page } from '@playwright/test';
import { ownRateLimit } from './puzzles';
import {
  DESKTOP,
  PHONE,
  SMALL_PHONE,
  expectNoSidewaysScroll,
  expectWithinWidth,
  skipTutorials,
} from './support';

const signIn = async (page: Page) => {
  await skipTutorials(page);
  await ownRateLimit(page);
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);
};
const setting = (page: Page, name: string) =>
  page.getByRole('checkbox', { name, exact: true });

test.afterEach(async ({ page, context }) => {
  await context.setOffline(false);
  await page.request.post('/api/accounts', {
    data: { action: 'preferences', settings: {} },
  });
  await page.request.post('/api/social', {
    data: {
      action: 'privacy',
      privacy: {
        stats: 'friends',
        history: 'friends',
        requests: 'everyone',
        invites: 'friends',
      },
    },
  });
});

test('every setting is kept the moment it changes, also after quick taps', async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await signIn(page);
  await page.goto('/account?tab=settings');
  await expect(setting(page, 'Receive game invitations')).toBeEnabled();
  await expect(page.getByRole('button', { name: /save/i })).toHaveCount(0);
  await expect(page.locator('main .danger')).toHaveCount(1);
  // On, off and on, then a reload before anything has settled.
  for (let tap = 0; tap < 3; tap++) await setting(page, 'Larger text').click();
  await page.reload();
  await expect(setting(page, 'Larger text')).toBeChecked();

  const off = [
    'Mute when the app is in the background',
    'Keep screen awake during games',
    'Show role tips',
    'Show online status to friends',
    'Receive friend requests',
    'Receive game invitations',
  ];
  await expect(setting(page, 'Receive game invitations')).toBeEnabled();
  for (const name of off) await setting(page, name).uncheck();
  const pick = (picker: string, choice: string) =>
    page
      .getByRole('radiogroup', { name: picker })
      .getByRole('radio', { name: choice, exact: true });
  await pick('Record visibility', 'Public').click();
  await pick('Game history visibility', 'Only me').click();
  await page.reload();
  await expect(setting(page, 'Receive game invitations')).toBeEnabled();
  for (const name of off) await expect(setting(page, name)).not.toBeChecked();
  await expect(setting(page, 'Larger text')).toBeChecked();
  await expect(pick('Record visibility', 'Public')).toBeChecked();
  await expect(pick('Game history visibility', 'Only me')).toBeChecked();
  for (const size of [SMALL_PHONE, DESKTOP]) {
    await page.setViewportSize(size);
    await expectNoSidewaysScroll(page);
  }
});

test('with the network off a tapped switch goes back and says why', async ({
  page,
  context,
}) => {
  await signIn(page);
  await page.setViewportSize(SMALL_PHONE);
  await page.goto('/rules');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await expect(setting(page, 'Receive friend requests')).toBeEnabled();
  await expectWithinWidth(dialog);
  await context.setOffline(true);
  await setting(page, 'Reduce motion').click();
  await setting(page, 'Receive friend requests').click();
  await expect(
    dialog
      .locator('.setting-row', { has: page.getByRole('alert') })
      .getByRole('checkbox'),
  ).toHaveCount(2);
  await expect(dialog.getByRole('alert').first()).toHaveText(
    'Not saved. Check your connection and try again.',
  );
  await expect(setting(page, 'Reduce motion')).not.toBeChecked();
  await expect(setting(page, 'Receive friend requests')).toBeChecked();

  await context.setOffline(false);
  await setting(page, 'Reduce motion').click();
  await expect(dialog.getByRole('alert')).toHaveCount(1);
  await expect(setting(page, 'Reduce motion')).toBeChecked();
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/reduce-motion/);
});

test('the gear signs out to the guest home and Back cannot restore the private profile', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/account?tab=settings');
  await expect(setting(page, 'Receive friend requests')).toBeEnabled();
  await page.goto('/rules');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL('/');
  await expect(
    page.getByRole('banner').getByRole('button', { name: 'Sign in' }),
  ).toBeVisible();
  await page.goBack();
  await expect(
    page.getByRole('link', { name: /Continue as guest/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Delete account' }),
  ).toHaveCount(0);
});
