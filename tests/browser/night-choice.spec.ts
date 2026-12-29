// A player's night choice (in the Tonight card on their Game tab) is a grid
// of player tiles with no team colours; the settings that hold one value of a
// few are bubble pickers. Each works by keyboard and fits a 390×844 phone.
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  PHONE,
  choiceTiles,
  closeNightPopups,
  expectNoSidewaysScroll,
  expectWithinWidth,
  openFixture,
  openTiles,
  playerTile,
  rewriteViews,
  skipTutorials,
} from './support';

test.use({ viewport: PHONE });

/** Every bubble fits the phone and is at least 44 px tall. */
async function expectTouchable(radios: Locator) {
  for (const radio of await radios.all()) {
    await expectWithinWidth(radio);
    const box = (await radio.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
}

/**
 * Night 1 of the Horrors Sandbox: view each seat through the point of view
 * switcher until one has a night choice of one player (or two) in its
 * Tonight card. Private night popups (a glimpse, an introduction) are closed.
 */
async function openPlayerChoice(page: Page, multi = false) {
  await skipTutorials(page);
  await closeNightPopups(page);
  await openFixture(page, 'night-1');
  const pov = page.getByRole('radiogroup', { name: 'Point of view' });
  await expect(pov.getByRole('radio').first()).toBeVisible();
  const identity = page.locator('header.table-header .table-identity');
  const dialog = page.getByRole('region', { name: 'Tonight' });
  const choose = multi
    ? choiceTiles(page, /^Choose \d players$/)
    : choiceTiles(page, 'Choose a player');
  const seats = (
    await pov
      .getByRole('radio')
      .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')))
  ).filter((name): name is string => !!name && name !== 'Storyteller');
  for (const seat of seats) {
    await pov.getByRole('radio', { name: seat, exact: true }).click();
    await expect(identity).toHaveText(seat);
    await expect(dialog).toBeVisible();
    // The name above came with the seat's view. The card's heading says
    // whether that view holds a choice.
    await expect(
      dialog.getByRole('heading', {
        name: /^(Your night choice|No choice tonight)$/,
      }),
    ).toBeVisible();
    if (await choose.isVisible()) return { dialog, choose, seat };
  }
  throw Error(`no seat has a night choice of ${multi ? 'two' : 'one'} player`);
}

test('a night choice shows every player’s picture, picked by keyboard', async ({
  page,
}) => {
  const { dialog, choose, seat } = await openPlayerChoice(page);
  // No dropdowns in the card.
  await expect(dialog.locator('select')).toHaveCount(0);
  await expect(dialog.getByRole('combobox')).toHaveCount(0);

  // Every seat is a tile with the player's picture and name; the viewer is
  // gray with the reason, whether or not the role may choose itself.
  const tiles = choose.getByRole('button');
  await expect(tiles).not.toHaveCount(0);
  const self = playerTile(choose, seat);
  if (await self.isDisabled())
    await expect(self).toContainText('You can’t choose yourself.');
  await expect(choose.locator('.portrait-stage')).toHaveCount(
    await tiles.count(),
  );
  // No team colour anywhere.
  await expect(dialog.locator('[data-tone], [data-team]')).toHaveCount(0);

  // Fits the phone with 44 px targets.
  await expectTouchable(tiles);
  await expectNoSidewaysScroll(page);

  // Pick by keyboard, then confirm: the button names the choice.
  const picked = (await openTiles(choose)).find((name) => name !== seat)!;
  await playerTile(choose, picked).focus();
  await page.keyboard.press('Enter');
  await expect(playerTile(choose, picked)).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(dialog.locator('output')).toHaveText(
    'Ready. Confirm your choice.',
  );
  await dialog.getByRole('button', { name: `Confirm ${picked}` }).focus();
  await page.keyboard.press('Enter');
  // The picker gives way to the chosen player and the sent line.
  await expect(dialog.locator('output')).toHaveText('Sent to the Storyteller');
  await expect(choose).toHaveCount(0);
  await expect(
    dialog.getByRole('list', { name: 'Your choice' }).getByText(picked),
  ).toBeVisible();
  // Change choice opens the picker again with the sent choice lit.
  await dialog.getByRole('button', { name: 'Change choice' }).click();
  await expect(playerTile(choose, picked)).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(dialog.locator('output')).toHaveText(
    'Sent. Waiting for Storyteller confirmation.',
  );
});

test('the point of view switcher is a keyboard bubble picker that fits a phone', async ({
  page,
}) => {
  await skipTutorials(page);
  await openFixture(page, 'lobby');
  const pov = page.getByRole('radiogroup', { name: 'Point of view' });
  await expect(
    pov.getByRole('radio', { name: 'Storyteller', exact: true }),
  ).toHaveAttribute('aria-checked', 'true');
  await expectTouchable(pov.getByRole('radio'));
  await expectNoSidewaysScroll(page);
  // Arrow to the first seat and pick it with Space.
  await pov.getByRole('radio', { name: 'Storyteller', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  const seat = (await pov
    .locator('[role="radio"]:focus')
    .getAttribute('aria-label'))!;
  await page.keyboard.press(' ');
  await expect(page.locator('header.table-header .table-identity')).toHaveText(
    seat,
  );
});

test('profile privacy and the wallet filter are keyboard bubble pickers that fit a phone', async ({
  page,
}) => {
  await skipTutorials(page);
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);

  // Account settings: Record visibility is a bubble picker; pick by arrow.
  await page.goto('/account?tab=settings');
  const record = page.getByRole('radiogroup', { name: 'Record visibility' });
  await expect(record).toBeVisible();
  await expect(record.getByRole('radio', { checked: true })).toBeVisible();
  await expect(page.locator('main select')).toHaveCount(0);
  await expectTouchable(record.getByRole('radio'));
  await expectNoSidewaysScroll(page);
  // The picker stays disabled until the saved settings load; keys pressed
  // before then are ignored.
  await expect(record.locator('[aria-disabled="true"]')).toHaveCount(0);
  await record.getByRole('radio', { name: 'Only me', exact: true }).focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  await expect(
    record.getByRole('radio', { name: 'Public', exact: true }),
  ).toHaveAttribute('aria-checked', 'true');

  await page.goto('/wallet');
  const filter = page.getByRole('radiogroup', { name: 'Transaction type' });
  await expect(filter).toBeVisible();
  await expectTouchable(filter.getByRole('radio'));
  await expectNoSidewaysScroll(page);
  await filter.getByRole('radio', { checked: true }).focus();
  await page.keyboard.press('End');
  await page.keyboard.press(' ');
  await expect(filter.getByRole('radio').last()).toHaveAttribute(
    'aria-checked',
    'true',
  );
});

test('a night choice of two players lights both tiles and names them', async ({
  page,
}) => {
  const { dialog, choose, seat } = await openPlayerChoice(page, true);
  await expect(
    dialog.getByRole('button', { name: /^Choose \d players$/ }),
  ).toBeDisabled();
  const [first, second] = (await openTiles(choose)).filter((n) => n !== seat);
  // Space lights two players; the button then names both.
  for (const name of [first, second]) {
    await playerTile(choose, name).focus();
    await page.keyboard.press(' ');
    await expect(playerTile(choose, name)).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  }
  await expect(
    dialog.getByRole('button', { name: `Confirm ${first} and ${second}` }),
  ).toBeEnabled();
});

test('a once-per-game choice asks once more, and the setting turns that off', async ({
  page,
}) => {
  // No fixture deals such a role on night 1: the first seat's choice is one.
  await rewriteViews(page, (view) => {
    if (view.nightChoice)
      Object.assign(view.nightChoice, { once: { ask: 'Visit {who}?' } });
    return view;
  });
  const { dialog, choose, seat } = await openPlayerChoice(page);
  const picked = (await openTiles(choose)).find((name) => name !== seat)!;
  const confirm = dialog.getByRole('button', { name: `Confirm ${picked}` });
  const question = page.getByRole('alertdialog', { name: `Visit ${picked}?` });
  await playerTile(choose, picked).click();
  await confirm.click();
  await expect(question).toContainText('You can do this once per game.');
  await expectNoSidewaysScroll(page);
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(question).toHaveCount(0);
  await expect(playerTile(choose, picked)).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await confirm.click();
  await question.getByRole('button', { name: 'Use it now' }).click();
  await expect(dialog.locator('output')).toHaveText('Sent to the Storyteller');

  // Off, in the table's own settings: one Confirm sends the next choice.
  await page.getByRole('button', { name: 'Settings' }).click();
  const setting = page.getByRole('checkbox', {
    name: 'Ask before one-time abilities',
  });
  await expect(setting).toBeChecked();
  await setting.click();
  await page.keyboard.press('Escape');
  await dialog.getByRole('button', { name: 'Change choice' }).click();
  const other = (await openTiles(choose)).find(
    (name) => name !== seat && name !== picked,
  )!;
  await playerTile(choose, other).click();
  await dialog.getByRole('button', { name: `Confirm ${other}` }).click();
  await expect(question).toHaveCount(0);
  await expect(
    dialog.getByRole('list', { name: 'Your choice' }).getByText(other),
  ).toBeVisible();
});
