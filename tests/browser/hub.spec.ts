// The hub pages outside a game, at phone and desktop width. Each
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

test('Rules: a Rules tab, then one tab per script with Plus roles badged', async ({
  page,
}) => {
  const SHARED = [
    'How to play',
    'Glossary',
    'Using Fearville',
    'Puzzle guides',
  ];
  const tab = (name: string) =>
    page
      .getByRole('group', { name: 'Rules and scripts' })
      .getByRole('button', { name, exact: true });
  for (const size of [PHONE, DESKTOP]) {
    await page.setViewportSize(size);
    await page.goto('/rules');
    // Rules first, then one tab per script; Rules is open first.
    await expect(
      page
        .getByRole('group', { name: 'Rules and scripts' })
        .getByRole('button'),
    ).toHaveText(['Rules', 'Horrors of Fearville', 'Divine Celestials']);
    await expect(tab('Rules')).toHaveAttribute('aria-pressed', 'true');
    for (const name of SHARED)
      await expect(page.getByRole('region', { name })).toHaveCount(1);
    await expect(page.getByRole('region', { name: /^Villagers/ })).toHaveCount(
      0,
    );

    // A script tab shows only that script: no shared section above its roles.
    await tab('Horrors of Fearville').click();
    await expect(tab('Horrors of Fearville')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    for (const name of SHARED)
      await expect(page.getByRole('region', { name })).toHaveCount(0);
    await expect(page.getByText(/Standard is for 5–10 players/)).toBeVisible();

    // Plus-only roles carry the Plus badge; Standard roles don't.
    const villagers = page.getByRole('region', { name: 'Villagers · Good' });
    const mayor = villagers.getByRole('heading', { level: 4, name: /^Mayor/ });
    await expect(mayor.locator('.plus-badge')).toHaveText(/plus/i);
    await expect(
      villagers
        .getByRole('heading', { level: 4, name: /^Doctor/ })
        .locator('.plus-badge'),
    ).toHaveCount(0);

    // The curses, each marked hidden or shown.
    const curses = page.getByRole('region', { name: 'Curses' });
    await expect(
      curses.getByRole('heading', {
        level: 4,
        name: /^Drunk · (hidden|shown)$/,
      }),
    ).toBeVisible();
    await expectWithinWidth(curses);
    await expectNoSidewaysScroll(page);

    // Divine Celestials shows its own roles and none of Horrors'.
    await tab('Divine Celestials').click();
    await expect(
      page
        .getByRole('region', { name: 'Villagers · Good' })
        .getByRole('heading', { level: 4, name: /^Prophet/ })
        .locator('.plus-badge'),
    ).toBeVisible();
    await expect(page.locator('#role-mayor')).toHaveCount(0);
    await expectNoSidewaysScroll(page);
  }

  // A link to an anchor on another tab opens that tab at the anchor.
  await page.goto('/rules#role-mayor');
  await expect(tab('Horrors of Fearville')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('#role-mayor')).toBeInViewport();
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
