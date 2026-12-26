// The Social page: friends around the campfire, a friend's card, and every
// action on the page and on the profile it opens. The social answers come from
// a small stand-in that keeps what was done to it, since every spec shares the
// one staging demo account; tests/social-integration.ts covers the server.
import { expect, test, type Page } from '@playwright/test';
import { ownRateLimit } from './puzzles';
import {
  DESKTOP,
  PHONE,
  SMALL_PHONE,
  boxOf,
  createLobby,
  expectAccessible,
  expectNoOverlap,
  expectNoSidewaysScroll,
  expectTapHeight,
  skipTutorials,
  type Box,
} from './support';

type Person = { id: string; name: string; handle: string; avatar?: string };
type World = {
  friends: (Person & Record<string, unknown>)[];
  incoming: Person[];
  outgoing: Person[];
  blocked: Person[];
  invites: Record<string, unknown>[];
};
const HOUR = 3_600_000;
const NAMES = ['Ash', 'Briar', 'Cole', 'Dell', 'Old Marrowbone Lamplighter'];
const person = (n: number): Person => ({
  id: `friend-${n}`,
  name: (NAMES[n] ?? 'Friend') + (n < NAMES.length ? '' : ` ${n}`),
  handle: `friend_${n}`,
});
/** The first of them online, the odd ones keeping their figures private. */
const friend = (n: number, online = n < 2) => ({
  ...person(n),
  since: 1,
  together: n * 3,
  lastPlayed: null,
  online,
  lastSeen: Date.now() - n * 2 * HOUR,
  ...(n % 2 ? {} : { level: 12, elo: 1198, peakElo: 1240, winRate: 47.2 }),
});
const crowd = (count: number) => ({
  friends: Array.from({ length: count }, (_, n) => friend(n)),
  incoming: [],
  outgoing: [],
  blocked: [],
  invites: [],
});

/** Signs in and answers `/api/social` from `world`, which the page changes. */
async function openSocial(page: Page, world: World) {
  await skipTutorials(page);
  await ownRateLimit(page);
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);
  const sent: Record<string, unknown>[] = [];
  const lists = ['friends', 'incoming', 'outgoing', 'blocked'] as const;
  /** Takes a player out of every list. */
  const take = (id: unknown) => {
    const found = lists.flatMap((l) => world[l]).find((p) => p.id === id)!;
    for (const list of lists)
      world[list] = world[list].filter((p) => p.id !== id) as never;
    return found;
  };
  await page.route('**/api/social', async (route) => {
    if (route.request().method() === 'GET')
      return route.fulfill({ json: world });
    const body = route.request().postDataJSON() as Record<string, unknown>;
    sent.push(body);
    let added;
    switch (body.action) {
      case 'request':
        world.outgoing.push({ ...person(90), name: String(body.handle) });
        break;
      case 'accept':
        added = { ...friend(9, true), ...take(body.account) };
        world.friends.push(added);
        break;
      case 'block':
        added = take(body.account);
        world.blocked.push(added);
        break;
      case 'remove':
      case 'dismiss':
      case 'unblock':
        take(body.account);
        break;
      case 'declineInvite':
        world.invites = [];
        break;
    }
    await route.fulfill({ json: { ok: true } });
  });
  await page.goto('/friends');
  await expect(page.getByRole('region', { name: 'Friends' })).toBeVisible();
  return sent;
}
const atTheFire = (page: Page) => page.locator('button.camper');
const inTheList = (page: Page) =>
  page.getByRole('region', { name: 'Friends' }).locator('.friend-line');

for (const count of [1, 8, 40])
  test(`${count} friends: no picture overlaps another, and the keyboard follows the list`, async ({
    page,
  }) => {
    await page.setViewportSize(SMALL_PHONE);
    await openSocial(page, crowd(count));
    const seats = Math.min(count, 7);
    for (const size of [SMALL_PHONE, PHONE, DESKTOP]) {
      await page.setViewportSize(size);
      await expect(atTheFire(page)).toHaveCount(seats);
      await expect(inTheList(page)).toHaveCount(count);
      const boxes: [string, Box][] = [];
      for (const picture of await page.locator('.camper').all()) {
        const name = await picture.innerText();
        boxes.push([name, await boxOf(picture)]);
        boxes.push([`${name}, the name`, await boxOf(picture.locator('b'))]);
      }
      expectNoOverlap(boxes);
      for (const [name, { x, width }] of boxes) {
        expect(x, name).toBeGreaterThanOrEqual(0);
        expect(x + width, name).toBeLessThanOrEqual(size.width);
      }
      for (const seat of await atTheFire(page).all())
        await expectTapHeight(seat);
      await expectNoSidewaysScroll(page);
    }
    await expectTapHeight(inTheList(page).first());
    // By keyboard, the fire goes round in the order of the list.
    const names = await inTheList(page).locator('strong').allInnerTexts();
    await atTheFire(page).first().focus();
    for (let at = 0; at < seats; at++) {
      await expect(atTheFire(page).nth(at)).toBeFocused();
      await expect(atTheFire(page).nth(at)).toHaveAccessibleName(
        new RegExp(`^${names[at]}, (Online|Last seen .+ ago)$`),
      );
      await page.keyboard.press('Tab');
    }
  });

test('a friend who comes online takes a lit seat without a reload', async ({
  page,
}) => {
  await page.clock.install();
  const world: World = crowd(9);
  await openSocial(page, world);
  await expect(atTheFire(page).filter({ hasText: 'Friend 8' })).toHaveCount(0);
  Object.assign(world.friends[8], { online: true });
  await page.clock.runFor(16_000);
  const seat = atTheFire(page).nth(2);
  await expect(seat).toHaveAccessibleName('Friend 8, Online');
  await expect(seat).not.toHaveClass(/is-away/);
  await expect(atTheFire(page).nth(3)).toHaveClass(/is-away/);
});

test('the card shows the figures a friend shares, and invites only from a lobby', async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  const sent = await openSocial(page, crowd(4));
  let phase = '';
  let invited = false;
  await page.route('**/api/session', (route) =>
    phase
      ? route.fulfill({ json: { code: '482913', host: true, phase } })
      : route.fulfill({ status: 400, json: { error: 'No seat.' } }),
  );
  await page.route('**/api/social/table?*', (route) =>
    route.fulfill({
      json: {
        account: 'me',
        friends: [0, 1].map((n) => ({
          ...person(n),
          seated: false,
          invitesAllowed: n === 0,
          invite: invited ? { id: 'i', status: 'pending' } : null,
        })),
      },
    }),
  );
  const card = (name: string) => page.getByRole('dialog', { name });
  const invite = (name: string) =>
    card(name).getByRole('button', { name: /^Invite/ });

  await atTheFire(page).filter({ hasText: 'Ash' }).click();
  await expect(card('Ash')).toContainText('@friend_0');
  await expect(card('Ash')).toContainText('1,198 Elo · Peak 1,240');
  await expect(card('Ash')).toContainText('47%');
  await expect(card('Ash')).toContainText('Online');
  await expect(invite('Ash')).toBeDisabled();
  await expect(card('Ash')).toContainText('Open or join a table first.');
  await expect(
    card('Ash').getByRole('link', { name: 'View Profile' }),
  ).toHaveAttribute('href', '/profile?handle=friend_0');
  await expectAccessible(page, 'friend card');
  await page.keyboard.press('Escape');

  phase = 'day';
  await inTheList(page).filter({ hasText: 'Ash' }).click();
  await expect(card('Ash')).toContainText('has already started');
  await expect(invite('Ash')).toBeDisabled();
  await page.keyboard.press('Escape');

  phase = 'lobby';
  // Private figures and closed invitations.
  await atTheFire(page).filter({ hasText: 'Briar' }).click();
  await expect(card('Briar')).toContainText('no invitations right now');
  await expect(card('Briar')).not.toContainText(/Elo|Wins|Level/);
  await page.keyboard.press('Escape');

  await atTheFire(page).filter({ hasText: 'Ash' }).click();
  await invite('Ash').click();
  invited = true;
  await expect(card('Ash')).toContainText('Your invitation was sent.');
  await expect(invite('Ash')).toBeDisabled();
  expect(sent).toEqual([
    { action: 'invite', code: '482913', account: 'friend-0' },
  ]);
  // Opened again, it still says so.
  await page.keyboard.press('Escape');
  await atTheFire(page).filter({ hasText: 'Ash' }).click();
  await expect(card('Ash')).toContainText('Your invitation was sent.');
});

test('add, accept, decline, cancel, block and unblock', async ({ page }) => {
  await page.setViewportSize(PHONE);
  const world: World = {
    ...crowd(0),
    incoming: [person(1), person(2), person(3)],
  };
  await openSocial(page, world);
  await expect(page.getByText(/fire burns for you alone/)).toBeVisible();
  const request = (name: string) =>
    page
      .getByRole('region', { name: 'Friend request' })
      .filter({ hasText: name });
  // One gold button on the page, on the first letter.
  await expect(page.locator('main .primary')).toHaveCount(1);
  await request('Briar').getByRole('button', { name: 'Accept' }).click();
  await expect(atTheFire(page)).toHaveText(['Briar']);
  await request('Cole').getByRole('button', { name: 'Decline' }).click();
  await expect(request('Cole')).toHaveCount(0);

  await request('Dell').getByRole('button', { name: 'Block' }).click();
  const question = page.getByRole('alertdialog', { name: 'Block Dell?' });
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(question).toHaveCount(0);
  await request('Dell').getByRole('button', { name: 'Block' }).click();
  await question.getByRole('button', { name: 'Block' }).click();
  await expect(request('Dell')).toHaveCount(0);
  await page.getByRole('button', { name: 'Unblock Dell' }).click();
  await expect(page.getByRole('heading', { name: 'Blocked' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const add = page.getByRole('dialog', { name: 'Add a friend' });
  await add.getByLabel('Their username').fill('hazel');
  await add.getByRole('button', { name: 'Send request' }).click();
  await expect(add).toHaveCount(0);
  await expect(page.getByText('Friend request sent.')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel hazel' }).click();
  await expect(
    page.getByRole('heading', { name: 'Requests sent' }),
  ).toHaveCount(0);
});

test('without a username, adding a friend leads to choosing one', async ({
  page,
}) => {
  await page.route('**/api/accounts', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    const body = await response.json();
    body.account.handle = null;
    await route.fulfill({ response, json: body });
  });
  await openSocial(page, crowd(0));
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(
    page.getByRole('link', { name: 'Choose a username' }),
  ).toHaveAttribute('href', '/account');
});

test('an invitation says whose table it is and leads to the seat', async ({
  page,
  browser,
}) => {
  const host = await browser.newPage();
  await skipTutorials(host);
  const code = await createLobby(host, 'Hollow Host');
  const world: World = {
    ...crowd(2),
    invites: [
      {
        id: 'invite-1',
        code,
        created: 1,
        expires: Date.now() + HOUR,
        sender: person(1),
        hostName: 'Hollow Host',
        script: 'horrors',
        players: 7,
      },
    ],
  };
  await page.setViewportSize(SMALL_PHONE);
  await openSocial(page, world);
  const letter = page.getByRole('region', { name: 'Invitation' });
  await expect(letter).toContainText('Hollow Host’s table');
  await expect(letter).toContainText(
    'Horrors of Fearville · 7 seated · from Briar',
  );
  // The host is the same demo account, so the table is told as a stranger
  // hears it, and accepting hands over the host's own seat.
  await page.route('**/api/session/preview?*', async (route) => {
    const response = await route.fetch();
    const table = await response.json();
    await route.fulfill({ response, json: { ...table, seated: false } });
  });
  const asked: unknown[] = [];
  await page.route('**/api/social', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    asked.push(route.request().postDataJSON());
    await page.context().addCookies(await host.context().cookies());
    await route.fulfill({ json: { ok: true } });
  });
  await letter.getByRole('button', { name: 'Join' }).click();
  const seat = page.getByRole('dialog', { name: 'Hollow Host’s table' });
  await seat.getByLabel(/name/i).fill('Campfire Guest');
  await seat.getByRole('button', { name: 'Take a seat' }).click();
  await page.waitForURL(/\/table$/);
  await expect(page.getByText(code).first()).toBeVisible();
  expect(asked).toEqual([
    { action: 'acceptInvite', invite: 'invite-1', name: 'Campfire Guest' },
  ]);
  await host.close();
});

test('a friend is removed and blocked from their profile', async ({ page }) => {
  await openSocial(page, crowd(1));
  const asked: unknown[] = [];
  await page.route('**/api/social', async (route) => {
    asked.push(route.request().postDataJSON());
    await route.fulfill({ json: { ok: true } });
  });
  await page.goto('/profile?handle=stage_qa_player_1');
  for (const [button, action] of [
    ['Remove friend', 'remove'],
    ['Block', 'block'],
  ]) {
    await page.getByRole('button', { name: button, exact: true }).click();
    const question = page.getByRole('alertdialog');
    await question
      .getByRole('button', { name: button.split(' ')[0], exact: true })
      .click();
    await expect(question).toHaveCount(0);
    expect(asked.at(-1)).toMatchObject({ action });
  }
});
