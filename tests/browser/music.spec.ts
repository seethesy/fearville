// The table's soundtrack, checked by the music files each page requests (not
// by what is heard: headless Chromium may not play media at all). Requests
// for /audio/music/ are counted by file name.
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  SMALL_PHONE,
  controlTime,
  createLobby,
  joinAsGuest,
  passTime,
  skipTutorials,
} from './support';

/** The music files a page asks for, by name, from now on. */
function musicRequests(page: Page) {
  const names = new Set<string>();
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/audio/music/')) names.add(path.slice(13));
  });
  return names;
}

/** Save the signed-in account's device settings. */
async function saveSettings(page: Page, settings: Record<string, unknown>) {
  const response = await page.request.post('/api/accounts', {
    data: { action: 'preferences', settings },
  });
  expect(response.ok(), await response.text()).toBe(true);
}

const ELSEWHERE =
  'At this table, music plays only on the Storyteller’s device.';

/** Open the table's Settings dialog. */
async function openSettings(page: Page) {
  await page
    .locator('header.table-header')
    .getByRole('button', { name: 'Settings' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** A tap on the table that changes nothing: the page's first gesture. */
async function tapTable(page: Page) {
  await page.locator('#main-content').click({ position: { x: 4, y: 4 } });
}

for (const [width, size] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const) {
  test(`on a ${width}, Music at 0 fetches no track, and raising it starts one`, async ({
    page,
  }) => {
    await controlTime(page);
    await skipTutorials(page);
    await page.setViewportSize(size);
    await createLobby(page, 'Music Storyteller');
    await saveSettings(page, { music: 0 });
    try {
      const requested = musicRequests(page);
      await page.goto('/table');
      await expect(page.locator('#main-content')).toBeVisible();
      await tapTable(page);
      await passTime(page, 5_000);
      const dialog = await openSettings(page);
      expect([...requested]).toEqual([]);

      await dialog.getByRole('slider', { name: 'Music volume' }).fill('60');
      await expect.poll(() => requested.size).toBe(1);
      await passTime(page, 5_000);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      expect(requested.size, 'one track, not the next one too').toBe(1);
    } finally {
      await saveSettings(page, {});
    }
  });
}

for (const [width, size, other] of [
  ['phone', PHONE, DESKTOP],
  ['desktop', DESKTOP, PHONE],
] as const) {
  test(`in person, with Music at 60 everywhere, only the Storyteller's ${width} requests music`, async ({
    page,
    browser,
  }) => {
    await skipTutorials(page);
    await page.setViewportSize(size);
    const code = await createLobby(page, 'Music Storyteller');
    await saveSettings(page, { music: 60 });
    const second = await browser.newContext({ viewport: other });
    try {
      const storyteller = musicRequests(page);
      await page.goto('/table');
      await tapTable(page);
      await expect.poll(() => storyteller.size).toBe(1);
      // The Storyteller's own Music row has no line about another device.
      const own = await openSettings(page);
      await expect(
        own.getByRole('slider', { name: 'Music volume' }),
      ).toHaveValue('60');
      await expect(own.getByText(ELSEWHERE)).toHaveCount(0);
      await page.keyboard.press('Escape');

      const guest = await second.newPage();
      await controlTime(guest);
      await skipTutorials(guest);
      const player = musicRequests(guest);
      await joinAsGuest(guest, code, 'Music Player');
      const dialog = await openSettings(guest);
      const slider = dialog.getByRole('slider', { name: 'Music volume' });
      await expect(slider).toHaveValue('40');
      await slider.fill('60');
      await expect(dialog.getByText(ELSEWHERE)).toBeVisible();
      await guest.keyboard.press('Escape');
      await tapTable(guest);
      await passTime(guest, 5_000);
      await openSettings(guest);
      expect([...player], 'a player plays no music in person').toEqual([]);
    } finally {
      await second.close();
      await saveSettings(page, {});
    }
  });
}

test('at an Online Play table every device with Music above 0 plays the soundtrack', async ({
  page,
  browser,
}) => {
  await skipTutorials(page);
  await page.setViewportSize(DESKTOP);
  const code = await createLobby(page, 'Online Music Storyteller', {
    online: true,
  });
  const second = await browser.newContext({ viewport: PHONE });
  try {
    const storyteller = musicRequests(page);
    await page.goto('/table');
    await tapTable(page);
    await expect.poll(() => storyteller.size).toBe(1);

    const guest = await second.newPage();
    await skipTutorials(guest);
    const player = musicRequests(guest);
    await joinAsGuest(guest, code, 'Online Music Player');
    await tapTable(guest);
    await expect.poll(() => player.size).toBe(1);
    const dialog = await openSettings(guest);
    await expect(dialog.getByText(ELSEWHERE)).toHaveCount(0);
  } finally {
    await second.close();
  }
});

test('muting during a track and unmuting it downloads nothing new', async ({
  page,
}) => {
  await controlTime(page);
  await skipTutorials(page);
  await page.setViewportSize(PHONE);
  await createLobby(page, 'Muting Storyteller');
  await saveSettings(page, { music: 40 });
  try {
    let downloads = 0;
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/audio/music/'))
        downloads++;
    });
    await page.goto('/table');
    await tapTable(page);
    await expect.poll(() => downloads).toBe(1);
    const dialog = await openSettings(page);
    const slider = dialog.getByRole('slider', { name: 'Music volume' });
    await dialog.getByRole('button', { name: 'Mute music' }).click();
    await expect(slider).toHaveValue('40');
    await passTime(page, 5_000);
    await dialog.getByRole('button', { name: 'Unmute music' }).click();
    await expect(slider).toHaveValue('40');
    await passTime(page, 5_000);
    expect(downloads).toBe(1);
  } finally {
    await saveSettings(page, {});
  }
});

test('volumes and mutes are kept over a reload without Save, for a guest and signed in', async ({
  page,
  browser,
}) => {
  await skipTutorials(page);
  await page.setViewportSize(PHONE);
  const code = await createLobby(page, 'Keeping Storyteller');
  await saveSettings(page, { music: 40, sfx: 60 });
  const second = await browser.newContext({ viewport: SMALL_PHONE });
  try {
    await page.goto('/table');
    const guest = await second.newPage();
    await skipTutorials(guest);
    await joinAsGuest(guest, code, 'Keeping Guest');
    for (const device of [page, guest]) {
      const dialog = await openSettings(device);
      const effects = dialog.getByRole('slider', {
        name: 'Sound effects volume',
      });
      if (device === page) {
        await expect(
          dialog.getByRole('button', { name: 'Save settings' }),
        ).toBeEnabled();
        // Shown but never saved: only Save settings keeps it.
        await dialog.getByRole('checkbox', { name: 'Larger text' }).check();
      }
      for (const value of ['50', '40', '30']) await effects.fill(value);
      await dialog.getByRole('button', { name: 'Mute music' }).click();
      await device.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      // At once: the change still waits for the slider to rest.
      await device.reload();
      const again = await openSettings(device);
      await expect(
        again.getByRole('button', { name: 'Unmute music' }),
      ).toBeVisible();
      await expect(
        again.getByRole('slider', { name: 'Music volume' }),
      ).toHaveValue('40');
      await expect(
        again.getByRole('slider', { name: 'Sound effects volume' }),
      ).toHaveValue('30');
      await expect(
        again.getByRole('checkbox', { name: 'Larger text' }),
      ).not.toBeChecked();
    }
  } finally {
    await second.close();
    await saveSettings(page, {});
  }
});
