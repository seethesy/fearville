// FEAR-77: the hub pages outside a game, at phone and desktop width. Each
// test checks one page at both sizes in turn.
import { expect, test } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  expectNoSidewaysScroll,
  expectWithinWidth,
  skipTutorials,
} from './support';

test('Home: Play Fearville lists its modes and opens a table', async ({
  page,
}) => {
  await skipTutorials(page);
  // The signed-in home shows Play Fearville. The staging demo account signs
  // in without a provider.
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);

  const custom = page.getByRole('button', { name: /^Custom/ });
  for (const size of [DESKTOP, PHONE]) {
    await page.setViewportSize(size);
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: 'Choose your game.' }),
    ).toBeVisible();
    await expect(
      page.getByText('PLAY FEARVILLE', { exact: true }),
    ).toBeVisible();
    // Standard, Quickplay and Rated are listed as coming soon.
    for (const mode of ['Standard', 'Quickplay', 'Rated']) {
      const button = page.getByRole('button', { name: new RegExp(`^${mode}`) });
      await expect(button).toBeDisabled();
      await expect(button).toContainText('Coming soon');
      await expectWithinWidth(button);
    }
    await expect(custom).toBeEnabled();
    await expectWithinWidth(custom);
    await expectNoSidewaysScroll(page);
  }

  // Custom opens the private game choices; Create a lobby opens the table.
  await custom.click();
  await expect(custom).toHaveAttribute('aria-expanded', 'true');
  await expect(
    page.getByRole('button', { name: 'Open sandbox' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Create a lobby' }).click();
  await page.waitForURL('**/table');
  await expect(
    page.getByRole('heading', { name: 'Gather your town.' }),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test('Rules: the Horrors page lists curses and marks Plus-only roles', async ({
  page,
}) => {
  for (const size of [PHONE, DESKTOP]) {
    await page.setViewportSize(size);
    await page.goto('/rules');
    // Horrors of Fearville is the script shown first.
    await expect(
      page.getByRole('button', { name: 'Horrors of Fearville', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');

    // Every role of both versions, with the Plus-only roles marked.
    // (Role tips, later in the same section, mark them again.)
    const roles = page.getByRole('region', { name: /^All \d+ roles$/ });
    await expect(
      roles
        .getByRole('heading', { level: 4, name: /Vigilante · Plus only/ })
        .first(),
    ).toBeVisible();
    expect(
      await roles
        .getByRole('heading', { level: 4, name: /· Plus only$/ })
        .count(),
    ).toBeGreaterThan(1);

    // The curses, each marked hidden or shown.
    const curses = page.getByRole('region', { name: 'Curses' });
    await expect(
      curses.getByRole('heading', {
        level: 4,
        name: /^Drunk · (hidden|shown)$/,
      }),
    ).toBeVisible();
    expect(
      await curses
        .getByRole('heading', { level: 4, name: / · (hidden|shown)$/ })
        .count(),
    ).toBeGreaterThan(1);
    await expectWithinWidth(curses);
    await expectNoSidewaysScroll(page);
  }
});

test('Not found: a broken link shows the themed not-found page', async ({
  page,
}) => {
  for (const size of [PHONE, DESKTOP]) {
    await page.setViewportSize(size);
    const response = await page.goto('/no-such-page-fear-77');
    expect(response?.status()).toBe(404);
    await expect(page).toHaveTitle(/Page not found/);
    await expect(
      page.getByRole('heading', { name: 'Page not found.' }),
    ).toBeVisible();
    const back = page.getByRole('link', { name: 'Back to Play' });
    await expectWithinWidth(back);
    await expectNoSidewaysScroll(page);
  }
  await page.getByRole('link', { name: 'Back to Play' }).click();
  await page.waitForURL((url) => url.pathname === '/');
});
