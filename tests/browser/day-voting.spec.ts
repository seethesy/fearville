// A player's vote on phones and desktop: the nominee, the yes count against
// the votes needed to execute and their own Yes, No and Abstain on the first
// screen; a tap casts or changes the vote, every count updates live, the
// votes needed follow a death during the vote, a refused vote is taken back
// with the server's reason, and a dead player's counted yes spends their dead
// vote.
import {
  expect,
  test,
  type Locator,
  type Page,
  type WebSocketRoute,
} from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  SMALL_PHONE,
  boxOf,
  closeNightPopups,
  expectAccessible,
  expectNoSidewaysScroll,
  expectWithinWidth,
  onPhone,
  openFixture,
  openSizedFixture,
  openTab,
  skipTutorials,
  viewAs,
  seatRow,
} from './support';

const count = (page: Page) => page.getByRole('region', { name: 'Vote count' });
const groups = (page: Page) => page.getByRole('region', { name: 'Live votes' });
const choice = (page: Page, name: 'Yes' | 'No' | 'Abstain') =>
  page.locator('.player-vote').getByRole('button', { name, exact: true });

/** The yes count the meter shows. */
async function yesCount(page: Page) {
  const text = await count(page).innerText();
  return Number(/^(\d+)\s*yes/.exec(text)?.[1]);
}

/** The players the live list shows under one answer. */
function group(page: Page, label: 'Yes' | 'No' | 'Waiting' | 'Abstained') {
  return groups(page)
    .locator('.vote-group')
    .filter({ has: page.getByText(new RegExp(`^${label} · \\d+$`)) });
}

/** On the first screen: in the viewport and above a phone's tab bar. */
async function expectOnFirstScreen(page: Page, locator: Locator) {
  await page.evaluate(() => window.scrollTo(0, 0));
  const { width, height } = page.viewportSize()!;
  let bottom = height;
  if (width <= 800) bottom = (await boxOf(page.locator('.shell-nav'))).y;
  await expect(async () => {
    const box = await boxOf(locator);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(bottom);
  }).toPass({ timeout: 10_000 });
}

/**
 * The Storyteller marks a seat dead from Seats: a desktop row, or a phone
 * row opened to show its actions. Returns that row.
 */
async function markDead(page: Page, seat: number, name: string) {
  const row = await seatRow(page, name);
  const label = `Edit seat ${seat} · ${name}`;
  await row.getByRole('button', { name: label, exact: true }).click();
  const edit = page.getByRole('dialog', { name: label });
  const alive = edit.getByRole('checkbox', { name: 'Alive', exact: true });
  await expect(alive).toBeChecked();
  await alive.click();
  await expect(alive).not.toBeChecked();
  await expect(
    edit.getByRole('checkbox', { name: 'Dead vote available' }),
  ).toBeChecked();
  await edit.getByRole('button', { name: label, exact: true }).click();
  await expect(edit).toBeHidden();
  await expect(row.locator('.life-state')).toHaveText('Dead');
  return row;
}

for (const [label, viewport] of [
  ['phone', PHONE],
  ['small phone', SMALL_PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test(`a player sees the count against the votes needed and votes yes, then no, with one tap${onPhone(label === 'phone')}`, async ({
      page,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      // Twelve alive and half the table has voted; Player 7 has not.
      await openFixture(page, 'voting');
      await viewAs(page, 'Player 7');
      const nominee = page.getByRole('heading', { name: 'Execute Player 2?' });
      await expect(nominee).toBeVisible();
      await expect(page.getByText('Nominated by Player 1')).toBeVisible();
      // The engine's threshold: half the living players, rounded up.
      await expect(count(page)).toContainText(
        /6 votes to execute · \d more needed/,
      );
      const before = await yesCount(page);
      await expect(count(page)).toContainText(
        `6 votes to execute · ${6 - before} more needed`,
      );
      await expect(page.getByText('You have not voted yet.')).toBeVisible();
      for (const name of ['Yes', 'No', 'Abstain'] as const)
        await expect(choice(page, name)).toHaveAttribute(
          'aria-pressed',
          'false',
        );
      await expect(group(page, 'Waiting')).toContainText('You');
      if (viewport === PHONE) await expectAccessible(page, 'day vote');

      // A live table has no Sandbox toolbar: the nominee, the count and the
      // vote buttons are on a 390×844 phone's first screen.
      if (viewport !== SMALL_PHONE) {
        await page.addStyleTag({
          content: '.sandbox-toolbar { display: none !important; }',
        });
        for (const part of [
          nominee,
          count(page),
          choice(page, 'Yes'),
          choice(page, 'No'),
        ])
          await expectOnFirstScreen(page, part);
      }

      // No sits on the left, Yes on the right.
      const [no, yes] = await Promise.all([
        boxOf(choice(page, 'No')),
        boxOf(choice(page, 'Yes')),
      ]);
      expect(no.x + no.width).toBeLessThanOrEqual(yes.x);
      expect(yes.height).toBeGreaterThanOrEqual(46);

      await choice(page, 'Yes').click();
      await expect(page.getByText('Your vote: Yes')).toBeVisible();
      await expect(choice(page, 'Yes')).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(() => yesCount(page)).toBe(before + 1);
      await expect(group(page, 'Yes')).toContainText('You');

      await choice(page, 'No').click();
      await expect(page.getByText('Your vote: No')).toBeVisible();
      await expect(choice(page, 'No')).toHaveAttribute('aria-pressed', 'true');
      await expect(choice(page, 'Yes')).toHaveAttribute(
        'aria-pressed',
        'false',
      );
      await expect.poll(() => yesCount(page)).toBe(before);
      await expect(group(page, 'No')).toContainText('You');
      await expectWithinWidth(choice(page, 'Abstain'));
      await expectNoSidewaysScroll(page);
    });
  });

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test(`the count updates without a reload when anyone votes${onPhone(label === 'phone')}`, async ({
      page,
      context,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'voting');
      await viewAs(page, 'Player 7');
      await expect(count(page)).toBeVisible();
      const before = await yesCount(page);

      // The Storyteller, in a second tab, records Player 8's yes.
      const storyteller = await context.newPage();
      await skipTutorials(storyteller);
      await closeNightPopups(storyteller);
      await storyteller.goto('/table');
      const row = storyteller
        .locator('.teller-voter')
        .filter({ hasText: 'Player 8' });
      await row.getByRole('button', { name: 'Yes', exact: true }).click();
      await expect(
        row.getByRole('button', { name: 'Yes', exact: true }),
      ).toHaveAttribute('aria-pressed', 'true');

      await expect.poll(() => yesCount(page)).toBe(before + 1);
      await expect(group(page, 'Yes')).toContainText('Player 8');
      await storyteller.close();
    });

    test('the Doomed plank lands on the vote that is enough, on every device, and lifts when a voter changes to No', async ({
      page,
      context,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'voting');
      await viewAs(page, 'Player 7');
      const plank = (device: Page) => device.locator('.doomed-plank');
      await expect(plank(page)).not.toHaveAttribute('data-up');
      const storyteller = await context.newPage();
      await skipTutorials(storyteller);
      await closeNightPopups(storyteller);
      await storyteller.goto('/table');
      // One vote short of enough, then Player 7's own Yes.
      const waiting = await group(page, 'Waiting')
        .locator('li')
        .allInnerTexts();
      for (const name of waiting.filter((n) => n !== 'You')) {
        const yes = await yesCount(page);
        if (yes === 5) break;
        const row = storyteller
          .locator('.teller-voter')
          .filter({ hasText: new RegExp(`${name}(?!\\d)`) });
        await row.getByRole('button', { name: 'Yes', exact: true }).click();
        await expect.poll(() => yesCount(page)).toBe(yes + 1);
      }
      for (const device of [page, storyteller])
        await expect(plank(device)).not.toHaveAttribute('data-up');
      await choice(page, 'Yes').click();
      for (const device of [page, storyteller])
        await expect(plank(device)).toHaveAttribute('data-up');
      await choice(page, 'No').click();
      for (const device of [page, storyteller])
        await expect(plank(device)).not.toHaveAttribute('data-up');
      await storyteller.close();
    });

    test('the votes needed follow a death during the vote', async ({
      page,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      // Eleven alive: 6 votes to execute; ten alive: 5.
      await openSizedFixture(page, 'voting', { seats: 11 });
      await viewAs(page, 'Player 7');
      await expect(count(page)).toContainText('6 votes to execute');

      await viewAs(page, 'Storyteller');
      // Five yes votes in the fixture: one more is needed.
      const counts = page.locator('.teller-counts');
      await expect(counts).toContainText('1 more to execute');
      await markDead(page, 9, 'Player 9');
      await openTab(page, 'Game');
      await expect(counts).toContainText('Enough to execute');

      await viewAs(page, 'Player 7');
      await expect(count(page)).toContainText('5 votes to execute');
      await expect(page.locator('.phase-banner')).toContainText('10 alive');
    });

    test('a refused vote is taken back with the server’s reason', async ({
      page,
    }) => {
      // The test sits between the page and the table socket: it holds the
      // vote's frame, then sends it on for a ballot that has closed, so the
      // server itself refuses it.
      let release: (() => void) | undefined;
      await page.routeWebSocket(
        /\/api\/table\/socket/,
        (ws: WebSocketRoute) => {
          const server = ws.connectToServer();
          ws.onMessage((message) => {
            const frame = JSON.parse(String(message)) as {
              type?: string;
              command?: { action?: string; ballot?: string };
            };
            if (frame.type === 'action' && frame.command?.action === 'vote') {
              frame.command.ballot = 'closed-ballot';
              release = () => server.send(JSON.stringify(frame));
              return;
            }
            server.send(message);
          });
        },
      );
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'voting');
      await viewAs(page, 'Player 7');
      const before = await yesCount(page);

      // The tapped choice keeps a spinner, and the others wait, until the
      // server answers. (A live player's vote also shows as cast at once;
      // the Sandbox, acting for any seat, does not predict.)
      await choice(page, 'Yes').click();
      await expect(choice(page, 'Yes')).toHaveAttribute('aria-busy', 'true');
      await expect(choice(page, 'No')).toBeDisabled();
      await expect.poll(() => release).toBeDefined();

      release!();
      await expect(
        page
          .getByRole('alert')
          .filter({ hasText: 'The ballot changed. Reopen voting.' }),
      ).toBeVisible();
      await expect(page.getByText('You have not voted yet.')).toBeVisible();
      await expect(choice(page, 'Yes')).toHaveAttribute(
        'aria-pressed',
        'false',
      );
      await expect(choice(page, 'Yes')).toBeEnabled();
      expect(await yesCount(page)).toBe(before);
      await expect(group(page, 'Waiting')).toContainText('You');
    });
  });

test.describe('phone', () => {
  test.use({ viewport: PHONE });

  test('a dead player’s counted yes spends their dead vote', async ({
    page,
  }) => {
    await skipTutorials(page);
    await closeNightPopups(page);
    await openFixture(page, 'voting');

    // The Storyteller marks Player 7 dead; their dead vote is still there.
    const seat = await markDead(page, 7, 'Player 7');
    await expect(seat.getByText('Dead vote available')).toBeVisible();

    // Dead, Player 7 still votes, and votes yes.
    await viewAs(page, 'Player 7');
    await openTab(page, 'Game');
    await expect(page.getByText('You have not voted yet.')).toBeVisible();
    await choice(page, 'Yes').click();
    await expect(page.getByText('Your vote: Yes')).toBeVisible();

    // The Storyteller closes the vote: the yes counts and spends the token.
    await viewAs(page, 'Storyteller');
    await page.getByRole('button', { name: 'Close voting' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Nominations',
    );
    await expect(page.locator('.phase-banner')).toContainText('Day 1');
    // Five living yes votes in the fixture, plus Player 7's.
    await expect(page.locator('.day-nominations')).toContainText(
      /Player 2.*6 Yes/,
    );
    await openTab(page, 'Seats');
    await expect(seat.getByText('Dead vote spent')).toBeVisible();
  });
});
