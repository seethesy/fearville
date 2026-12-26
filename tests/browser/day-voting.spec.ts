// A player's vote on phones and desktop: the nominee on the stage, a lantern
// for each vote an execution needs and their own Yes, No and Abstain on the
// first screen; a tap casts or changes the vote, every count updates live, the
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
  boxOf,
  closeNightPopups,
  DESKTOP,
  expectAccessible,
  expectNoSidewaysScroll,
  expectWithinWidth,
  onPhone,
  openFixture,
  openSizedFixture,
  openTab,
  patchViews,
  PHONE,
  refetch,
  seatRow,
  skipTutorials,
  SMALL_PHONE,
  viewAs,
} from './support';

const count = (page: Page) => page.getByRole('region', { name: 'Vote count' });
const groups = (page: Page) => page.getByRole('region', { name: 'Live votes' });
const choice = (page: Page, name: 'Yes' | 'No' | 'Abstain') =>
  page.locator('.player-vote').getByRole('button', { name, exact: true });

/** The count in words, as a screen reader hears it: "5 of 6 votes needed". */
async function yesCount(page: Page) {
  const text = await count(page).getByRole('status').innerText();
  return Number(/^(\d+) of/.exec(text)?.[1]);
}
const lit = (page: Page) => count(page).locator('.lantern[data-lit]');

/** The players the live list shows with one answer. */
const group = (page: Page, answer: 'yes' | 'no' | 'waiting' | 'abstain') =>
  groups(page).locator(`li[data-answer="${answer}"]`);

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
      await expect(count(page).getByRole('status')).toHaveText(
        /^\d of 6 votes needed$/,
      );
      const before = await yesCount(page);
      await expect(count(page)).toContainText(`${6 - before} more needed`);
      await expect(count(page).locator('.lantern')).toHaveCount(6);
      await expect(lit(page)).toHaveCount(before);
      await expect(page.getByText('You have not voted yet.')).toBeVisible();
      for (const name of ['Yes', 'No', 'Abstain'] as const)
        await expect(choice(page, name)).toHaveAttribute(
          'aria-pressed',
          'false',
        );
      await expect(
        group(page, 'waiting').filter({ hasText: /^You/ }),
      ).toHaveCount(1);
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

      // Yes, No and Abstain in one row, all in easy reach.
      const [no, yes] = await Promise.all([
        boxOf(choice(page, 'No')),
        boxOf(choice(page, 'Yes')),
      ]);
      expect(yes.x + yes.width).toBeLessThanOrEqual(no.x);
      expect(yes.height).toBeGreaterThanOrEqual(46);

      await choice(page, 'Yes').click();
      await expect(page.getByText('Your vote: Yes')).toBeVisible();
      await expect(choice(page, 'Yes')).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(() => yesCount(page)).toBe(before + 1);
      await expect(group(page, 'yes').filter({ hasText: /^You/ })).toHaveCount(
        1,
      );

      await choice(page, 'No').click();
      await expect(page.getByText('Your vote: No')).toBeVisible();
      await expect(choice(page, 'No')).toHaveAttribute('aria-pressed', 'true');
      await expect(choice(page, 'Yes')).toHaveAttribute(
        'aria-pressed',
        'false',
      );
      await expect.poll(() => yesCount(page)).toBe(before);
      await expect(lit(page)).toHaveCount(before);
      await expect(group(page, 'no').filter({ hasText: /^You/ })).toHaveCount(
        1,
      );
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
      await expect(
        group(page, 'yes').filter({ hasText: /^Player 8/ }),
      ).toHaveCount(1);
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
      const waiting = await group(page, 'waiting')
        .locator('.voter-name')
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
      await expect(count(page)).toContainText('of 6 votes needed');

      await viewAs(page, 'Storyteller');
      // Five yes votes in the fixture: one more is needed.
      const counts = page.locator('.teller-counts');
      await expect(counts).toContainText('1 more to execute');
      await markDead(page, 9, 'Player 9');
      await openTab(page, 'Game');
      await expect(counts).toContainText('Enough to execute');

      await viewAs(page, 'Player 7');
      await expect(count(page)).toContainText('of 5 votes needed');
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
      await expect(
        group(page, 'waiting').filter({ hasText: /^You/ }),
      ).toHaveCount(1);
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
    await expect(
      page.getByText('This is your last vote. Only a Yes uses it up.'),
    ).toBeVisible();
    // A Yes is asked about first, and "Not yet" sends nothing.
    await choice(page, 'Yes').click();
    const ask = page.getByRole('dialog', { name: 'Use your last vote?' });
    await ask.getByRole('button', { name: 'Not yet' }).click();
    await expect(ask).toHaveCount(0);
    await expect(choice(page, 'Yes')).toHaveAttribute('aria-pressed', 'false');
    await choice(page, 'Yes').click();
    await ask.getByRole('button', { name: 'Vote Yes' }).click();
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

  test('who has no vote is told why in place of the buttons', async ({
    page,
  }) => {
    let spent = false;
    await patchViews(
      page,
      (raw) => {
        const view = raw as {
          host?: boolean;
          me: string;
          controls: { action: string }[];
          active: { eligible: string[] } | null;
          players: { id: string; alive: boolean; ghost: boolean }[];
        };
        if (view.host || !spent) return;
        view.controls = view.controls.filter((c) => c.action !== 'vote');
        const me = view.players.find((p) => p.id === view.me)!;
        me.alive = me.ghost = false;
        view.active!.eligible = view.active!.eligible.filter(
          (id) => id !== view.me,
        );
      },
      { dropDeltas: true },
    );
    await skipTutorials(page);
    await closeNightPopups(page);
    await openFixture(page, 'voting');
    await viewAs(page, 'Player 2');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Execute you?',
    );
    await expect(page.getByText('You don’t vote on yourself.')).toBeVisible();
    await expect(choice(page, 'Yes')).toHaveCount(0);
    spent = true;
    await viewAs(page, 'Player 7');
    await expect(
      page.locator('.player-vote').getByText('You have used your last vote.'),
    ).toBeVisible();
    await expect(choice(page, 'Yes')).toHaveCount(0);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });
});

test.describe('smallest phone', () => {
  test.use({ viewport: { width: 320, height: 600 } });

  test('eleven lanterns stand in even rows above three buttons on the first screen, and more votes than needed are a number', async ({
    page,
  }) => {
    let needed = 11;
    await patchViews(
      page,
      (raw) => {
        const active = raw.active as { threshold: number } | null;
        if (active) active.threshold = needed;
      },
      { dropDeltas: true },
    );
    await skipTutorials(page);
    await closeNightPopups(page);
    await openSizedFixture(page, 'voting', { seats: 20 });
    await viewAs(page, 'Player 20');
    await page.addStyleTag({
      content: '.sandbox-toolbar { display: none !important; }',
    });
    const lanterns = count(page).locator('.lantern');
    await expect(lanterns).toHaveCount(11);
    const rows = await lanterns.evaluateAll((els) => {
      const tops = els.map((el) => Math.round(el.getBoundingClientRect().top));
      return [...new Set(tops)].map(
        (top) => tops.filter((t) => t === top).length,
      );
    });
    expect(rows).toEqual([6, 5]);
    for (const name of ['Yes', 'No', 'Abstain'] as const)
      await expectOnFirstScreen(page, choice(page, name));
    await expectNoSidewaysScroll(page);

    const yes = await yesCount(page);
    needed = yes - 2;
    await refetch(page);
    await expect(count(page)).toContainText('Enough to execute');
    await expect(count(page)).toContainText('+2');
    await expect(lit(page)).toHaveCount(needed);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });
});
