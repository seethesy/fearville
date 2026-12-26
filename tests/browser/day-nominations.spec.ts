// A living player nominates from their phone with a tile and one button that
// names the choice; someone else's nomination a moment earlier drops the
// choice and leaves theirs for later; the finished votes come back above the
// tiles, and the defense and the day's end say who and what is next.
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  boxOf,
  closeNightPopups,
  expectAccessible,
  expectNoSidewaysScroll,
  onPhone,
  openFixture,
  openSizedFixture,
  patchViews,
  skipTutorials,
  viewAs,
} from './support';

const tiles = (page: Page) => page.getByRole('group', { name: 'Nominee' });
const tile = (page: Page, name: string) =>
  tiles(page)
    .getByRole('button')
    .filter({ has: page.getByText(name, { exact: true }) });
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const votes = (page: Page) =>
  page.getByRole('region', { name: 'Today’s votes' });

type Ballot = {
  id: string;
  by: string;
  target: string;
  count: number;
  threshold: number;
  votes: Record<string, boolean | null>;
  eligible: string[];
};
type View = {
  host?: boolean;
  phase: string;
  me: string;
  execution?: string | null;
  players: {
    id: string;
    name: string;
    alive: boolean;
    publicAlive: boolean;
    nominated: boolean;
    hasNominated: boolean;
  }[];
  controls: { action: string }[];
  ballots: Ballot[];
  leader: { target: string; tied: boolean; name: string };
};
const refetch = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
const ballot = (view: View, target: number, count: number): Ballot => ({
  id: `ballot-${target}`,
  by: view.players[0].id,
  target: view.players[target].id,
  count,
  threshold: 6,
  votes: Object.fromEntries(
    view.players
      .filter((_, i) => i !== target)
      .map((p, i) => [p.id, i < count ? true : i === 10 ? null : false]),
  ),
  eligible: view.players.filter((_, i) => i !== target).map((p) => p.id),
});

test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }));

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test(`the first of two nominations counts, and the other player keeps theirs for later${onPhone(label === 'phone')}`, async ({
      page,
      context,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'nomination');
      await viewAs(page, 'Player 3');
      await expect(title(page)).toHaveText('Nominations');
      await expect(
        page.getByRole('button', { name: 'Choose a player' }),
      ).toBeDisabled();
      if (viewport === PHONE) await expectAccessible(page, 'day nomination');

      // Player 4 has chosen, and has not sent, someone else.
      const other = await context.newPage();
      await skipTutorials(other);
      await closeNightPopups(other);
      await other.goto('/table');
      await viewAs(other, 'Player 4');
      await tile(other, 'Player 6').click();
      await expect(
        other.getByRole('button', { name: 'Nominate Player 6' }),
      ).toBeEnabled();

      await tile(page, 'Player 5').click();
      await expect(tile(page, 'Player 5')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await page.getByRole('button', { name: 'Nominate Player 5' }).click();
      await expect(title(page)).toHaveText('Player 5');
      await expect(
        page.getByText('Listen to their defense. Voting opens when it ends.'),
      ).toBeVisible();
      await expect(page.getByText('Nominated by You')).toBeVisible();

      await expect(title(other)).toHaveText('Player 5');
      await expect(
        other.getByText(
          'Player 3 nominated Player 5 first. You can still nominate later today.',
        ),
      ).toBeVisible();

      // The one who stands there is told it is their turn.
      await viewAs(page, 'Player 5');
      await expect(title(page)).toHaveText('You are nominated');
      await expect(
        page.getByRole('heading', { name: 'Your turn to speak' }),
      ).toBeVisible();

      // The Storyteller runs the vote, and nominations reopen.
      await viewAs(page, 'Storyteller');
      await page.getByRole('button', { name: 'Open voting' }).click();
      await expect(
        page.getByRole('region', { name: 'Live votes' }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Close voting' }).click();
      await expect(title(page)).toHaveText('Nominations');

      // Player 3 has used theirs and sees the town; Player 4 starts afresh,
      // without Player 5.
      await viewAs(page, 'Player 3');
      await expect(
        page.getByText('You have nominated someone today.'),
      ).toBeVisible();
      await expect(tiles(page)).toHaveCount(0);
      await expect(votes(page)).toContainText('Player 5');
      await expect(title(other)).toHaveText('Nominations');
      await expect(tile(other, 'Player 5')).toBeDisabled();
      await expect(tile(other, 'Player 5')).toContainText(
        'Already nominated today',
      );
      await expect(
        other.getByRole('button', { name: 'Choose a player' }),
      ).toBeDisabled();
      await tile(other, 'Player 6').click();
      await expect(
        other.getByRole('button', { name: 'Nominate Player 6' }),
      ).toBeEnabled();
      await other.close();
    });
  });

test.describe('phone', () => {
  test.use({ viewport: PHONE });

  test('a refused nomination says why beside its button and can be sent again', async ({
    page,
  }) => {
    let refuse = 'This player has already nominated today.';
    await patchViews(page, () => {}, {
      dropDeltas: true,
      answer: (command) => (command.action === 'nominate' ? refuse : null),
    });
    await skipTutorials(page);
    await closeNightPopups(page);
    await openFixture(page, 'nomination');
    await viewAs(page, 'Player 3');
    await tile(page, 'Player 5').click();
    const send = page.getByRole('button', { name: 'Nominate Player 5' });
    await send.click();
    await expect(page.locator('.day-actions').getByRole('alert')).toHaveText(
      refuse,
    );
    refuse = '';
    await expect(send).toBeEnabled();
    await send.click();
    await expect(page.locator('.day-actions').getByRole('alert')).toHaveCount(
      0,
    );
  });

  test('the votes stand above the tiles, latest first: a plank for the leader, none on a tie, and the day’s end in words', async ({
    page,
  }) => {
    let change: (view: View) => void = () => {};
    await patchViews(
      page,
      (raw) => {
        const view = raw as View;
        if (!view.host) change(view);
      },
      { dropDeltas: true },
    );
    await skipTutorials(page);
    await closeNightPopups(page);
    await openFixture(page, 'nomination');
    await viewAs(page, 'Player 3');
    const lead = (view: View, second: number) => {
      view.ballots = [ballot(view, 4, 6), ballot(view, 5, second)];
      view.leader =
        second === 6
          ? { target: '', tied: true, name: '' }
          : { target: view.players[4].id, tied: false, name: 'Player 5' };
    };
    change = (view) => lead(view, 3);
    await refetch(page);
    const rows = votes(page).locator('details');
    await expect(rows).toHaveText([
      /Player 6[^]*3 yes[^]*6 needed/,
      /Player 5[^]*6 yes[^]*6 needed/,
    ]);
    await expect(rows.nth(1).locator('.doomed-plank')).toHaveAttribute(
      'data-up',
    );
    await expect(votes(page)).toContainText('Player 5 has the most votes.');
    expect((await boxOf(votes(page))).y).toBeLessThan(
      (await boxOf(tiles(page))).y,
    );
    // How everyone voted is one tap away.
    await rows.nth(1).locator('summary').click();
    await expect(rows.nth(1).getByRole('listitem')).toHaveCount(11);
    await expect(rows.nth(1)).toContainText('Abstained');

    change = (view) => lead(view, 6);
    await refetch(page);
    await expect(votes(page)).toContainText('The vote is tied.');
    await expect(page.locator('.doomed-plank[data-up]')).toHaveCount(0);

    // The dead have no nomination, and see why.
    change = (view) => {
      lead(view, 3);
      const me = view.players.find((p) => p.id === view.me)!;
      me.alive = false;
      view.controls = view.controls.filter((c) => c.action !== 'nominate');
    };
    await refetch(page);
    await expect(page.getByText('The dead can’t nominate.')).toBeVisible();

    // The day's end.
    const box = page.locator('.day-box');
    change = (view) => {
      lead(view, 3);
      view.phase = 'dayReview';
    };
    await refetch(page);
    await expect(box).toContainText('Player 5 is to be executed');
    await expect(box).toContainText('The Storyteller confirms');
    change = (view) => {
      lead(view, 6);
      view.phase = 'dayReview';
    };
    await refetch(page);
    await expect(box).toContainText('No one is to be executed');
    await expect(box).toContainText('The vote is tied.');
    change = (view) => {
      lead(view, 3);
      view.phase = 'dayReview';
      view.execution = view.players[4].id;
      view.players[4].alive = view.players[4].publicAlive = false;
    };
    await refetch(page);
    await expect(box).toContainText('Player 5 was executed');
  });
});

test.describe('small phone', () => {
  test.use({ viewport: { width: 320, height: 600 } });

  test('twenty players: the button stays in view while the tiles scroll', async ({
    page,
  }) => {
    await skipTutorials(page);
    await closeNightPopups(page);
    await openSizedFixture(page, 'nomination', { seats: 20 });
    await viewAs(page, 'Player 3');
    await expect(tiles(page).getByRole('button')).toHaveCount(20);
    const nav = (await boxOf(page.locator('.shell-nav'))).y;
    for (const name of ['Player 1', 'Player 9', 'Player 20']) {
      await tile(page, name).scrollIntoViewIfNeeded();
      await tile(page, name).click();
      const button = page.getByRole('button', { name: `Nominate ${name}` });
      const box = await boxOf(button);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(nav);
    }
    await expectNoSidewaysScroll(page);
  });
});
