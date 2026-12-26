// The gate opens on the way into a table: under three seconds, over at once
// on a tap, shut again with the reason when the table refuses, not played
// under Reduce motion, and closed on the page a person comes Back to.
import { expect, test, type Page } from '@playwright/test';
import { MOTION } from '../../lib/motion.ts';
import {
  PHONE,
  controlTime,
  createLobby,
  motionOn,
  passTime,
  skipTutorials,
} from './support';

test.use({ viewport: PHONE });

const root = (page: Page) => page.locator('html');
const night = (page: Page) => page.locator('.gate-night');
const leaf = (page: Page) => page.locator('.scene-gate-left');
const rejoin = (page: Page) =>
  page
    .getByRole('region', { name: 'Your table', exact: true })
    .getByRole('button', { name: 'Rejoin' });
const turned = (page: Page) =>
  leaf(page).evaluate((el) => getComputedStyle(el).transform !== 'none');

async function expectClosed(page: Page) {
  await expect(root(page)).not.toHaveAttribute('data-gate-open');
  await expect(night(page)).toBeHidden();
  expect(await turned(page)).toBe(false);
}

/** Every later read of the seat waits until the spec lets it go. */
async function holdSeat(page: Page) {
  let release!: (answer: 'continue' | 'abort') => void;
  const answer = new Promise<'continue' | 'abort'>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/session', async (route) => {
    if ((await answer) === 'abort') await route.abort();
    else await route.continue();
  });
  return release;
}

async function openHome(page: Page) {
  await skipTutorials(page);
  await createLobby(page, 'Gate Storyteller');
  await page.goto('/');
  await expect(rejoin(page)).toBeVisible();
  await expectClosed(page);
}

test('the gate opens and the table follows; Back shows it closed', async ({
  page,
}) => {
  await motionOn(page);
  await controlTime(page);
  await openHome(page);
  await rejoin(page).click();
  await expect(root(page)).toHaveAttribute('data-gate-open');
  await passTime(page, MOTION.gate / 2);
  expect(await turned(page)).toBe(true);
  await expect(page).toHaveURL('/');
  await passTime(page, MOTION.gate / 2);
  await page.waitForURL('**/table');
  await expect(root(page)).not.toHaveAttribute('data-gate-open');
  await expect(page.getByRole('heading', { name: 'Lobby' })).toBeVisible();

  await page.goBack();
  await expect(rejoin(page)).toBeVisible();
  await expect(rejoin(page)).toBeEnabled();
  await expectClosed(page);
});

test('a tap goes straight to the end of the opening', async ({ page }) => {
  await motionOn(page);
  await controlTime(page);
  await openHome(page);
  const release = await holdSeat(page);
  await rejoin(page).click();
  await expect(root(page)).toHaveAttribute('data-gate-open');
  await page.mouse.click(200, 400);
  // Night has fallen well before the opening would have run its course.
  await expect(night(page)).toContainText('Opening the gates…', {
    timeout: 1_500,
  });
  release('continue');
  await page.waitForURL('**/table');
});

test('a lost connection shuts the gate and says so beside the code field', async ({
  page,
}) => {
  await motionOn(page);
  await controlTime(page);
  await openHome(page);
  const release = await holdSeat(page);
  await rejoin(page).click();
  await expect(root(page)).toHaveAttribute('data-gate-open');
  await passTime(page, MOTION.gate);
  // The way in is dark until the table answers.
  await expect(night(page)).toContainText('Opening the gates…');
  release('abort');
  await expect(async () => {
    await passTime(page, 200);
    await expectClosed(page);
  }).toPass({ timeout: 10_000 });
  await expect(page).toHaveURL('/');
  await expect(
    page.getByRole('region', { name: 'Enter A Code' }).getByRole('alert'),
  ).toHaveText('The connection was lost. Check your internet and try again.');
  await expect(rejoin(page)).toBeEnabled();
});

test('a page the browser brings back whole has its gate closed', async ({
  page,
}) => {
  await motionOn(page);
  await controlTime(page);
  await openHome(page);
  await holdSeat(page);
  await rejoin(page).click();
  await expect(root(page)).toHaveAttribute('data-gate-open');
  await passTime(page, MOTION.gate);
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: true }),
    ),
  );
  await expect(rejoin(page)).toBeEnabled();
  await expectClosed(page);
});

test('Reduce motion opens the table without the gate moving', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await motionOn(page);
  await openHome(page);
  const release = await holdSeat(page);
  await rejoin(page).click();
  await expect(rejoin(page)).toHaveCount(0);
  await expectClosed(page);
  release('continue');
  await page.waitForURL('**/table');
});
