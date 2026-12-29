// The profile: the player's picture in the boat over a framed name plate and
// three figures, the popup that edits it, and another player's profile. The
// staging demo account's own record is replaced where a test needs figures.
import { expect, test, type Page } from '@playwright/test';
import { ownRateLimit } from './puzzles';
import {
  DESKTOP,
  PHONE,
  SMALL_PHONE,
  boxOf,
  expectAccessible,
  expectNoOverlap,
  expectNoSidewaysScroll,
  expectTapHeight,
  skipTutorials,
} from './support';

const NAME = 'QA Demo';
const LONG = 'Bartholomew the Midnight Wanders';
const button = (page: Page, name: string) =>
  page.getByRole('main').getByRole('button', { name, exact: true });
const editor = (page: Page) =>
  page.getByRole('dialog', { name: 'Edit your profile' });

async function signIn(page: Page) {
  await skipTutorials(page);
  await ownRateLimit(page);
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);
}

/** Changes what the browser is told of the signed-in player's own record. */
const ownRecord = (page: Page, change: object) =>
  page.route('**/api/social', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    const body = (await response.json()) as { stats: object };
    await route.fulfill({
      response,
      json: { ...body, stats: { ...body.stats, ...change } },
    });
  });

/** Changes what the browser is told of the signed-in player's account. */
const ownAccount = (
  page: Page,
  change: (body: {
    account: Record<string, unknown>;
    profile: Record<string, unknown>;
  }) => void,
) =>
  page.route('**/api/accounts', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    const body = await response.json();
    change(body);
    await route.fulfill({ response, json: body });
  });

test('the picture, the plate and the figures stand in the first view', async ({
  page,
}) => {
  await signIn(page);
  await ownRecord(page, {
    elo: 1284,
    peakElo: 1342,
    town: { wins: 24, losses: 15 },
    evil: { wins: 13, losses: 14 },
  });
  await ownAccount(page, (body) => (body.profile.lobbyName = LONG));
  for (const size of [
    SMALL_PHONE,
    PHONE,
    { width: 430, height: 932 },
    DESKTOP,
  ]) {
    await page.setViewportSize(size);
    await page.goto('/account');
    const plate = page.locator('.name-plate');
    await expect(plate).toContainText('1,284 Elo · Peak 1,342');
    // 32 characters stand whole, on two lines at most.
    const name = page.getByRole('heading', { name: LONG });
    expect(
      await name.evaluate(
        (e) =>
          e.scrollWidth <= e.clientWidth &&
          e.clientHeight <= 2.1 * parseFloat(getComputedStyle(e).lineHeight),
      ),
    ).toBe(true);
    const figures = page.locator('.figure-row');
    await expect(figures).toContainText('62%');
    await expect(figures).toContainText('24–15');
    const bottom = await boxOf(figures);
    const bar = page.getByRole('navigation', { name: 'Main' });
    const end = size.width < 800 ? (await boxOf(bar)).y : size.height;
    expect(bottom.y + bottom.height).toBeLessThanOrEqual(end);
    await expect(page.locator('.scene-sailor')).toBeInViewport();
    await expect(page.getByText('Level 1', { exact: false })).toBeVisible();
    for (const target of ['Edit your profile', 'Rank: Bronze'])
      await expectTapHeight(button(page, target));
    await expectNoSidewaysScroll(page);
  }
  // A tap on the badge names the rank.
  await button(page, 'Rank: Bronze').click();
  await expect(page.locator('.rank-badge span')).toHaveText('Bronze');
  await expectAccessible(page, 'profile');
});

test('one popup keeps the name, the character and the background', async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await signIn(page);
  await page.goto('/account');
  await button(page, 'Your picture. Edit your profile').click();
  const name = editor(page).getByLabel('Display name');
  await expect(name).toHaveValue(NAME);
  try {
    await name.fill('Lantern Keeper');
    const character = editor(page)
      .getByRole('group', { name: 'Portrait' })
      .getByRole('button', { pressed: false })
      .first();
    const chosen = (await character.getAttribute('aria-label'))!;
    await character.click();
    await editor(page)
      .getByRole('button', { name: 'Background 3 of 10' })
      .click();
    await editor(page).getByRole('button', { name: 'Save' }).click();
    await expect(editor(page)).toHaveCount(0);
    await expect(page.getByText('Profile saved.')).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'Lantern Keeper' }),
    ).toBeVisible();
    await button(page, 'Edit your profile').click();
    await expect(
      editor(page).getByRole('button', { name: chosen, pressed: true }),
    ).toBeVisible();
    await expect(
      editor(page).getByRole('button', {
        name: 'Background 3 of 10',
        pressed: true,
      }),
    ).toBeVisible();
  } finally {
    await page.request.post('/api/accounts', {
      data: { action: 'profile', lobbyName: NAME, avatar: '' },
    });
  }
});

test('a refused username says why at its field and loses nothing', async ({
  page,
}) => {
  await page.setViewportSize(SMALL_PHONE);
  await signIn(page);
  await page.goto('/account');
  await button(page, 'Edit your profile').click();
  const username = editor(page).getByRole('textbox', { name: 'Username' });
  await editor(page).getByLabel('Display name').fill('Still Here');
  await username.fill('stage_qa_player_1');
  try {
    await editor(page).getByRole('button', { name: 'Save' }).click();
    const reason = editor(page).getByRole('alert');
    await expect(reason).toContainText('taken');
    await expect(reason).toContainText('Your other changes are saved.');
    await expect(username).toBeFocused();
    await expect(username).toHaveValue('stage_qa_player_1');
    await expect(
      page.getByRole('heading', { name: 'Still Here', includeHidden: true }),
    ).toHaveCount(1);
    await expectNoSidewaysScroll(page);
  } finally {
    await page.request.post('/api/accounts', {
      data: { action: 'profile', lobbyName: NAME, avatar: '' },
    });
  }
});

test('a username changed this month is locked, with the date it opens', async ({
  page,
}) => {
  const changed = Date.now() - 5 * 86_400_000;
  await signIn(page);
  await ownAccount(page, (body) => (body.account.handleChangedAt = changed));
  await page.goto('/account');
  await button(page, 'Edit your profile').click();
  await expect(
    editor(page).getByRole('textbox', { name: 'Username' }),
  ).toBeDisabled();
  const opens = new Date(changed + 30 * 86_400_000).toLocaleDateString('en-US');
  await expect(
    editor(page).getByText(`change your username again on ${opens}`),
  ).toBeVisible();
});

test('a high rank without a picture leaves no gap, and no game no record', async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await signIn(page);
  await ownRecord(page, {
    elo: 4100,
    peakElo: 4100,
    games: 0,
    storyteller: { games: 0, rating: null, ratings: 0 },
  });
  await page.goto('/account');
  const plate = page.locator('.name-plate');
  await expect(plate).toContainText('4,100 Elo');
  await expect(page.locator('.rank-badge')).toHaveCount(0);
  const [outer, frame] = [
    await boxOf(plate),
    await boxOf(page.locator('.name-plate-frame')),
  ];
  expect(Math.abs(outer.width - frame.width)).toBeLessThan(1);
  await expect(page.getByText(/starts with your first/)).toBeVisible();
  await expect(button(page, 'Your full record')).toHaveCount(0);
});

test('another player: plate, record, games, and a question before parting', async ({
  page,
}) => {
  await signIn(page);
  for (const size of [SMALL_PHONE, PHONE, DESKTOP]) {
    await page.setViewportSize(size);
    await page.goto('/profile?handle=stage_qa_player_1');
    await expect(
      page.getByRole('heading', { level: 1, name: 'QA Player 1' }),
    ).toBeVisible();
    await expect(page.locator('.figure-row')).toBeVisible();
    const actions = page.locator('.profile-actions button');
    const boxes = [];
    for (const action of await actions.all())
      boxes.push([await action.innerText(), await boxOf(action)] as const);
    expectNoOverlap(boxes.map(([name, box]) => [name, box]));
    await expectNoSidewaysScroll(page);
  }
  await button(page, 'Full record').click();
  await expect(
    page.getByRole('dialog', { name: 'QA Player 1’s record' }),
  ).toContainText('Win streak');
  await page.keyboard.press('Escape');
  for (const action of ['Remove friend', 'Block']) {
    await button(page, action).click();
    const question = page.getByRole('alertdialog');
    await expect(question).toContainText('QA Player 1?');
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(question).toHaveCount(0);
  }
  await page.getByRole('link', { name: 'Back to friends' }).click();
  await page.waitForURL(/\/friends$/);
});
