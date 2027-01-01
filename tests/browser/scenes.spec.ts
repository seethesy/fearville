// The drawn scene behind each page and table: which place a page stands
// in, that a page load carries the moon on from the page before, how heavy a
// scene is, and that a page works without its pictures.
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  closeNightPopups,
  motionOn,
  openFixture,
  patchViews,
  PHONE,
  SMALL_PHONE,
  skipTutorials,
  viewAs,
} from './support';

const scene = (page: Page) => page.locator('.scene');

async function signInDemo(page: Page) {
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);
}

/** Every page with a scene, for a guest and signed in. */
const GUEST = {
  '/': 'gate',
  '/privacy': 'far-hills',
  '/terms': 'far-hills',
  '/support': 'far-hills',
  '/delete-account': 'far-hills',
  '/no-such-page': 'far-hills',
};
const SIGNED_IN = {
  '/': 'gate',
  '/puzzles': 'hill',
  '/friends': 'campfire',
  '/rules': 'signpost',
  '/account': 'lake',
  '/account?tab=history': 'far-hills',
  '/account?tab=settings': 'far-hills',
  '/wallet': 'far-hills',
  '/shop': 'far-hills',
  '/profile?handle=stage_qa_player_1': 'lake',
};

/** Contrast faults axe finds, words over a picture included as it can. */
async function contrastFaults(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withRules(['color-contrast'])
    .analyze();
  return violations.flatMap(({ nodes }) =>
    nodes.map((node) => String(node.target.at(-1))),
  );
}

/** The bytes of every file the scene on screen uses. */
async function sceneWeight(page: Page) {
  const files = await scene(page).evaluate((root) => {
    // The player in the boat is the page's own, not the scene's.
    const urls = [
      ...root.querySelectorAll('*:not(.scene-sailor, .scene-sailor *)'),
    ].flatMap((el) => [
      el.getAttribute('src') ?? '',
      /url\("(.*?)"\)/.exec(getComputedStyle(el).backgroundImage)?.[1] ?? '',
    ]);
    return [
      ...new Set(
        urls.filter(Boolean).map((url) => new URL(url, location.href).pathname),
      ),
    ];
  });
  expect(files.length).toBeGreaterThan(2);
  let weight = 0;
  for (const file of files) {
    const art = await page.request.get(file);
    expect(art.ok(), file).toBe(true);
    weight += (await art.body()).length;
  }
  return weight;
}

for (const [who, places] of [
  ['a guest', GUEST],
  ['a signed-in player', SIGNED_IN],
] as const)
  test(`each page of ${who} stands in its own place, of at most 100 kB`, async ({
    page,
  }) => {
    test.slow();
    await skipTutorials(page);
    if (places === SIGNED_IN) await signInDemo(page);
    for (const [path, place] of Object.entries(places)) {
      await page.setViewportSize(DESKTOP);
      await page.goto(path);
      await expect(scene(page), path).toHaveAttribute('data-place', place);
      expect(await sceneWeight(page), path).toBeLessThan(100_000);
      for (const size of [SMALL_PHONE, PHONE, DESKTOP]) {
        await page.setViewportSize(size);
        expect(await contrastFaults(page), `${path} at ${size.width}`).toEqual(
          [],
        );
      }
    }
  });

test('a table’s scenes weigh at most 100 kB, and the words over them are readable', async ({
  page,
}) => {
  test.slow();
  await skipTutorials(page);
  await closeNightPopups(page);
  for (const [fixture, place] of [
    ['lobby', 'square'],
    ['night-2-no-rite', 'night'],
    ['discovery', 'day'],
    ['nomination', 'court'],
  ]) {
    await page.setViewportSize(DESKTOP);
    await openFixture(page, fixture);
    await expect(scene(page)).toHaveAttribute('data-place', place);
    expect(await sceneWeight(page), place).toBeLessThan(100_000);
    for (const size of [SMALL_PHONE, PHONE, DESKTOP]) {
      await page.setViewportSize(size);
      expect(await contrastFaults(page), `${place} at ${size.width}`).toEqual(
        [],
      );
    }
  }
});

test('a page load carries the moon on from the page before', async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await motionOn(page);
  await page.addInitScript(() => {
    sessionStorage.setItem('fearville-opened', '1');
    const w = window as unknown as { left: string[]; moon: number[] };
    w.left = [];
    w.moon = [];
    new MutationObserver(() => {
      const old = document.querySelector('.scene-picture[data-leaving]');
      const place = old?.getAttribute('data-place');
      if (place && !w.left.includes(place)) w.left.push(place);
      const moon = document.querySelector('.scene-moon');
      if (moon)
        w.moon.push(
          ...moon
            .getAnimations()
            .map((move) => Number(move.effect?.getTiming().duration)),
        );
    }).observe(document, { subtree: true, childList: true });
  });
  const seen = () =>
    page.evaluate(() => {
      const w = window as unknown as { left: string[]; moon: number[] };
      return { left: w.left, moon: [...new Set(w.moon)] };
    });
  await page.goto('/');
  await expect(scene(page)).toHaveAttribute('data-place', 'gate');
  expect(await seen()).toEqual({ left: [], moon: [] });
  await page.goto('/rules');
  await expect(scene(page)).toHaveAttribute('data-place', 'signpost');
  await expect.poll(seen).toEqual({ left: ['gate'], moon: [620] });
  await expect(page.locator('.scene-picture')).toHaveCount(1);

  // The scene scrolls away with the page; the sky follows at a fifth.
  const tops = () =>
    page.evaluate(() =>
      ['.scene-picture', '.scene-sky'].map(
        (part) => document.querySelector(part)!.getBoundingClientRect().top,
      ),
    );
  await page.mouse.wheel(0, 200);
  await expect.poll(async () => Math.round((await tops())[0])).toBe(-200);
  const sky = (await tops())[1];
  expect(sky).toBeLessThan(-30);
  expect(sky).toBeGreaterThan(-60);
});

test('the Puzzle Room’s header: the whole moon, and tabs that stay in place', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await skipTutorials(page);
  await page.goto('/puzzles');
  const tabs = page.getByRole('group', { name: 'Puzzle Room sections' });
  const moon = page.locator('.scene-moon');
  for (const size of [SMALL_PHONE, PHONE, { width: 1280, height: 800 }]) {
    await page.setViewportSize(size);
    await expect(moon).toBeInViewport({ ratio: 1 });
    await expect(moon).toHaveCSS('opacity', '0.62');
  }
  await page.setViewportSize(PHONE);
  const buttons = await tabs.getByRole('button').all();
  expect(buttons).toHaveLength(4);
  for (const button of buttons) {
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    const { y, height } = (await tabs.boundingBox())!;
    expect(y).toBe(47);
    expect(y + height).toBe(87);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  }
  // Under Reduce motion the moon and the clouds stand still.
  await buttons[0].click();
  expect(
    await scene(page).evaluate(
      (el) => el.getAnimations({ subtree: true }).length,
    ),
  ).toBe(0);
});

test('a page works under the plain night sky when its pictures fail', async ({
  page,
}) => {
  await page.route('**/scenes/*', (route) => route.abort());
  await page.goto('/');
  await expect(page.locator('.scene-picture')).toBeEmpty();
  await expect(page.locator('.scene-moon')).toBeHidden();
  await page.getByRole('textbox', { name: 'Enter A Code' }).fill('ABCDEF');
  await expect(page.getByRole('textbox', { name: 'Enter A Code' })).toHaveValue(
    'ABCDEF',
  );
});

/** The table's page over the scene. */
const tableOver = (page: Page) => page.locator('.table-shell > .shell-body');

/** The Storyteller ends the game at `page`'s table with `winner`. */
async function endGame(page: Page, winner: 'good' | 'evil') {
  const { version } = (await (await page.request.get('/api/game')).json()) as {
    version: number;
  };
  const ended = await page.request.post('/api/game', {
    data: { action: 'end', winner, version },
  });
  expect(ended.ok(), await ended.text()).toBe(true);
}

for (const winner of ['good', 'evil'] as const)
  test(`when ${winner} wins, everyone stands in that side’s scene, of at most 200 kB, and its art loads only then`, async ({
    page,
  }) => {
    test.slow();
    await skipTutorials(page);
    await closeNightPopups(page);
    const art: string[] = [];
    page.on('request', (request) => {
      const file = new URL(request.url()).pathname;
      if (/\/scenes\/(good|evil)|scene-fire/.test(file)) art.push(file);
    });
    await page.setViewportSize(PHONE);
    await openFixture(page, 'voting-no-rite');
    await viewAs(page, 'Player 2');
    expect(art).toEqual([]);
    await endGame(page, winner);
    const title = winner === 'good' ? 'Good Wins' : 'Evil Wins';
    const verdict = page.locator('.ending-page');
    await expect(verdict).toBeVisible();
    await expect(scene(page)).toHaveAttribute('data-place', winner);
    expect(await sceneWeight(page)).toBeLessThan(200_000);
    expect(art).not.toEqual([]);
    for (const size of [SMALL_PHONE, PHONE, DESKTOP]) {
      await page.setViewportSize(size);
      await expect(
        verdict.getByRole('heading', { name: title }),
      ).toBeInViewport({
        ratio: 1,
      });
      for (const button of ['Leave lobby', 'Return to lobby'])
        await expect(
          verdict.getByRole('button', { name: button }),
        ).toBeInViewport({ ratio: 1 });
      expect(await contrastFaults(page), `${size.width}`).toEqual([]);
    }
    // The Storyteller's own ending, loaded after the end, in the Game tab.
    await page.reload();
    await expect(verdict).toContainText('3 votes left');
    await expect(verdict.getByRole('heading', { name: title })).toBeVisible();
    await expect(scene(page)).toHaveAttribute('data-place', winner);
    expect(await contrastFaults(page)).toEqual([]);
  });

test('the ending follows the game: a corrected winner, a dead player, an end undone and a game with no winner', async ({
  page,
}) => {
  await skipTutorials(page);
  await closeNightPopups(page);
  let now: Record<string, unknown> = {};
  await patchViews(page, (view) => Object.assign(view, now), {
    dropDeltas: true,
  });
  const place = async (change: typeof now, expected: string) => {
    now = change;
    await page.reload();
    await expect(scene(page)).toHaveAttribute('data-place', expected);
  };
  await openFixture(page, 'ended-no-rite');
  await expect(scene(page)).toHaveAttribute('data-place', 'good');
  await place({ winner: 'Evil' }, 'evil');
  await place({ winner: 'Evil', alive: false }, 'evil');
  await place({ phase: 'voting', phaseLabel: 'Voting' }, 'court');
  await expect(tableOver(page)).toHaveCSS('opacity', '1');
  await place({ winner: 'Canceled by administration' }, 'square');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
