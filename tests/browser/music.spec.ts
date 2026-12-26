// The soundtrack: which pages and devices play it, checked by the music files
// each page requests and by the page's own media elements (what track plays
// and how far it is), not by what is heard. A track is told by its length.
import {
  devices,
  expect,
  test,
  type BrowserContext,
  type Page,
} from '@playwright/test';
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
import { startGame } from './puzzles';

/** The music files a page asks for, by name, from now on. */
function musicRequests(page: Page) {
  const names = new Set<string>();
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/audio/music/')) names.add(path.slice(13));
  });
  return names;
}

/** Keep hold of the media elements each page makes: none is in the document. */
async function watchMusic(target: Page | BrowserContext) {
  await target.addInitScript(() => {
    const played = new Set<HTMLMediaElement>();
    const NativeAudio = window.Audio;
    Object.assign(window, {
      played,
      Audio: class extends NativeAudio {
        constructor() {
          super();
          played.add(this);
        }
      },
    });
  });
}

/** The track that plays now, by its length, and the second it is at. */
async function nowPlaying(page: Page) {
  const tracks = await page.evaluate(() =>
    [...(window as unknown as { played: Set<HTMLMediaElement> }).played]
      .filter((el) => el.src.startsWith('blob:') && !el.paused && el.duration)
      .map((el) => ({ track: el.duration, at: el.currentTime })),
  );
  expect(tracks.length, 'one track at a time').toBeLessThanOrEqual(1);
  return tracks[0];
}

/** Wait until a track is at least `at` seconds in. */
async function playsPast(page: Page, at: number) {
  await expect
    .poll(async () => (await nowPlaying(page))?.at ?? 0)
    .toBeGreaterThan(at);
  return (await nowPlaying(page))!;
}
const silent = (page: Page) =>
  expect.poll(() => nowPlaying(page)).toBeUndefined();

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
  test(`in person, with Music at 60 everywhere, only the Storyteller's ${width} plays; a player's music comes back after leaving`, async ({
    page,
    browser,
  }) => {
    await skipTutorials(page);
    await page.setViewportSize(size);
    await watchMusic(page);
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
      await watchMusic(guest);
      await guest.goto('/');
      await guest.getByRole('heading', { level: 1 }).first().click();
      const home = await playsPast(guest, 1);
      const player = musicRequests(guest);
      await joinAsGuest(guest, code, 'Music Player');
      // What the join page itself asked for is not the table's.
      player.clear();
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
      await silent(guest);
      await playsPast(page, 0);

      await guest.goto('/');
      await guest.getByRole('heading', { level: 1 }).first().click();
      const back = await playsPast(guest, home.at);
      expect(back.track, 'the same track').toBe(home.track);
    } finally {
      await second.close();
      await saveSettings(page, {});
    }
  });
}

test('from home through every main tab and into a puzzle the same track plays without a jump', async ({
  page,
}) => {
  await skipTutorials(page);
  await page.setViewportSize(PHONE);
  await watchMusic(page);
  const requested = musicRequests(page);
  // Signed in, the home page shows the main tabs.
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);
  await page.goto('/');
  await page.getByRole('heading', { level: 1 }).first().click();
  let last = await playsPast(page, 0.5);
  // The time since the last look and the track's progress agree.
  let looked = Date.now();
  const goesOn = async (where: string) => {
    const now = await nowPlaying(page);
    const seconds = (Date.now() - looked) / 1000;
    expect(now, `music plays on ${where}`).toBeTruthy();
    expect(now.track, where).toBe(last.track);
    const moved = now.at - last.at;
    expect(moved, where).toBeGreaterThan(0);
    expect(Math.abs(moved - seconds), where).toBeLessThan(0.75);
    last = now;
    looked = Date.now();
  };
  const navigation = page.getByRole('navigation', {
    name: 'Main navigation',
  });
  for (const tab of ['Social', 'Rules', 'Profile', 'Play', 'Puzzles']) {
    // Social's name goes on with its count of waiting requests.
    const link = navigation.getByRole('link', { name: new RegExp(`^${tab}`) });
    await link.click();
    await expect(link).toHaveAttribute('aria-current', 'page');
    await goesOn(tab);
  }
  await startGame(page, 'board');
  await goesOn('the puzzle');
  expect(requested.size).toBe(1);
});

test('after a page loads in full the same track goes on near the same point, from the copy kept on the device', async ({
  page,
}) => {
  await skipTutorials(page);
  await watchMusic(page);
  await page.goto('/');
  await page.getByRole('heading', { level: 1 }).first().click();
  const before = await playsPast(page, 2);
  const requested = musicRequests(page);
  await page.goto('/privacy');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByRole('heading', { level: 1 }).click();
  const after = await playsPast(page, before.at);
  expect(after.track).toBe(before.track);
  expect(after.at - before.at).toBeLessThan(5);
  expect([...requested], 'nothing is downloaded again').toEqual([]);
});

test('with Music at 0 or muted no page requests a track', async ({ page }) => {
  await controlTime(page);
  await skipTutorials(page);
  const requested = musicRequests(page);
  for (const sound of [{ music: 0 }, { music: 60, musicMuted: true }]) {
    await page.goto('/');
    await page.evaluate(
      (kept) =>
        localStorage.setItem('fearville-sound-settings', JSON.stringify(kept)),
      sound,
    );
    for (const path of [
      '/',
      '/puzzles',
      '/friends',
      '/rules',
      '/account',
      '/shop',
      '/terms',
    ]) {
      await page.goto(path);
      await expect(
        page.getByRole('heading', { level: 1 }).first(),
      ).toBeVisible();
      // A tap on the page itself: the Puzzle Room's heading is only spoken.
      await page.mouse.click(2, 200);
      await passTime(page, 2_000);
    }
  }
  expect([...requested]).toEqual([]);
});

test('no track is requested before the page has loaded', async ({ page }) => {
  await controlTime(page);
  await skipTutorials(page);
  const requested = musicRequests(page);
  // One picture holds the page's load back.
  let arrive = () => {};
  const held = new Promise<void>((resolve) => (arrive = resolve));
  await page.route('**/fearville-logo.webp', async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'commit' });
  await page.getByRole('heading', { level: 1 }).first().click();
  await passTime(page, 3_000);
  expect(await page.evaluate(() => document.readyState)).toBe('interactive');
  expect([...requested]).toEqual([]);
  arrive();
  await expect.poll(() => requested.size).toBe(1);
});

test('a phone downloads tracks of at most 4.5 MB, and a second visit none it has', async ({
  browser,
}) => {
  const { defaultBrowserType: _, ...phone } = devices['Pixel 7'];
  const context = await browser.newContext(phone);
  try {
    await watchMusic(context);
    const visit = async (path: string) => {
      const page = await context.newPage();
      await skipTutorials(page);
      const requested = musicRequests(page);
      await page.goto(path);
      await page.getByRole('heading', { level: 1 }).first().click();
      await playsPast(page, 0);
      return { page, requested };
    };
    const first = await visit('/');
    expect(first.requested.size).toBe(1);
    const [name] = first.requested;
    expect(name).toMatch(/^phone\//);
    const file = await first.page.request.get(`/audio/music/${name}`);
    expect((await file.body()).length).toBeLessThanOrEqual(4_500_000);
    await first.page.close();
    // A new tab draws its own order; only a track it lacks is downloaded.
    for (let n = 0; n < 3; n++) {
      const again = await visit('/rules');
      expect([...again.requested]).not.toContain(name);
      await again.page.close();
    }
  } finally {
    await context.close();
  }
});

test('the staging page is silent', async ({ page }) => {
  await controlTime(page);
  const requested = musicRequests(page);
  await page.goto('/staging');
  await page.getByRole('heading', { level: 1 }).first().click();
  await passTime(page, 3_000);
  expect([...requested]).toEqual([]);
});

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
  await watchMusic(page);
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
    // A track still arriving is dropped at a mute: wait until it plays.
    await playsPast(page, 0);
    expect(downloads).toBe(1);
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
