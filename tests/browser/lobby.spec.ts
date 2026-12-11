// AC2: a player joining from a second browser appears on the Storyteller's
// lobby without a reload (socket push or polling, not navigation).
import { expect, test } from '@playwright/test';
import { skipTutorials } from './support';

test('Storyteller sees a joining player appear without a reload', async ({
  page,
  browser,
}) => {
  await skipTutorials(page);
  // Staging fixtures sandbox tables refuse live players, so the Storyteller
  // signs in as the synthetic staging demo account (no provider sign-in) and
  // creates an ordinary lobby.
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);
  const created = await page.request.post('/api/session', {
    data: { action: 'create', name: 'Smoke Storyteller' },
  });
  expect(created.ok(), await created.text()).toBe(true);
  const { code } = (await created.json()) as { code: string };

  await page.goto('/table');
  await expect(
    page.getByRole('heading', { name: 'Gather your town.' }),
  ).toBeVisible();
  await expect(page.getByText('Smoke Joiner')).toHaveCount(0);
  // Survives only if the page is never reloaded or navigated.
  await page.evaluate(() => {
    (window as unknown as { smokeMarker: string }).smokeMarker = 'same page';
  });

  const second = await browser.newContext();
  try {
    const joiner = await second.newPage();
    await joiner.goto('/?join=' + code);
    await joiner
      .getByRole('textbox', { name: 'Lobby name' })
      .fill('Smoke Joiner');
    await expect(
      joiner.getByRole('textbox', { name: 'Session code' }),
    ).toHaveValue(code);
    await joiner.getByRole('button', { name: 'Join game' }).click();
    await joiner.waitForURL('**/table');

    await expect(page.getByText('Smoke Joiner').first()).toBeVisible();
    expect(
      await page.evaluate(
        () => (window as unknown as { smokeMarker?: string }).smokeMarker,
      ),
    ).toBe('same page');
  } finally {
    await second.close();
  }
});
