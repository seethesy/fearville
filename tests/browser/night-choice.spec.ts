// A player's night choice (in the Tonight card on their Game tab), and the
// other replaced dropdowns, are bubble pickers. Player bubbles are one neutral colour (no team colours),
// every picker works by keyboard and fits a 390×844 phone.
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  PHONE,
  closeNightPopups,
  expectNoSidewaysScroll,
  expectWithinWidth,
  openFixture,
  skipTutorials,
} from './support';

test.use({ viewport: PHONE });

// Unchecked neutral bubble (app/styles/bubble-picker.css `.bubble`).
const NEUTRAL_TINT = 'rgb(45, 45, 50)';

const background = (locator: Locator) =>
  locator.evaluate((el) => getComputedStyle(el).backgroundColor);

/** Every bubble fits the phone and is at least 44 px tall. */
async function expectTouchable(radios: Locator) {
  for (const radio of await radios.all()) {
    await expectWithinWidth(radio);
    const box = (await radio.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
}

/** Move focus with the arrow keys to the first choosable bubble, pick it with
 * the keyboard and return its name. */
async function pickByKeyboard(page: Page, group: Locator, key = 'Enter') {
  const radios = group.getByRole('radio');
  await group.locator('[role="radio"][tabindex="0"]').focus();
  const count = await radios.count();
  for (let i = 0; i < count; i++) {
    const focused = group.locator('[role="radio"]:focus');
    if ((await focused.getAttribute('aria-disabled')) !== 'true') {
      const name = (await focused.getAttribute('aria-label'))!;
      await page.keyboard.press(key);
      await expect(focused).toHaveAttribute('aria-checked', 'true');
      return name;
    }
    await page.keyboard.press('ArrowRight');
  }
  throw Error('no choosable bubble');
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
    ? dialog.getByRole('group', { name: /^Choose \d players$/ })
    : dialog.getByRole('radiogroup', { name: 'Choose a player' });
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

test('a night choice shows the players as neutral bubbles, picked by keyboard', async ({
  page,
}) => {
  const { dialog, choose, seat } = await openPlayerChoice(page);
  // No dropdowns left in the card.
  await expect(dialog.locator('select')).toHaveCount(0);
  await expect(dialog.getByRole('combobox')).toHaveCount(0);

  // Every seat is a bubble named by the player; the living ones are
  // choosable, the viewer is greyed with the reason.
  const radios = choose.getByRole('radio');
  await expect(radios).not.toHaveCount(0);
  const self = choose.getByRole('radio', { name: seat, exact: true });
  if (await self.count()) {
    await expect(self).toHaveAttribute('aria-disabled', 'true');
    await expect(self).toHaveAccessibleDescription(/can’t choose yourself/);
  }
  await expect(
    radios.and(page.locator(':not([aria-disabled])')),
  ).not.toHaveCount(0);

  // One neutral colour, never a team colour.
  for (const radio of await radios.all()) {
    await expect(radio).toHaveAttribute('data-tone', 'neutral');
    if ((await radio.getAttribute('aria-disabled')) !== 'true')
      expect(await background(radio)).toBe(NEUTRAL_TINT);
  }
  await expect(
    dialog.locator(
      '[data-tone="good"], [data-tone="evil"], [data-tone="traveler"]',
    ),
  ).toHaveCount(0);

  // Fits the phone with 44 px targets.
  await expectTouchable(radios);
  await expectNoSidewaysScroll(page);

  // Pick by keyboard, then confirm.
  const picked = await pickByKeyboard(page, choose);
  await expect(
    dialog.getByRole('status').or(dialog.locator('output')),
  ).toHaveText('Ready. Confirm your choice below.');
  // Still neutral once chosen (the fill is the neutral accent, not a team).
  await expect(
    choose.getByRole('radio', { name: picked, exact: true }),
  ).toHaveAttribute('data-tone', 'neutral');
  const confirm = dialog.getByRole('button', { name: `Confirm ${picked}` });
  await confirm.focus();
  await page.keyboard.press('Enter');
  // The picker gives way to the chosen player and the sent line.
  await expect(dialog.locator('output')).toHaveText('Sent to the Storyteller');
  await expect(choose).toHaveCount(0);
  await expect(
    dialog.getByRole('list', { name: 'Your choice' }).getByText(picked),
  ).toBeVisible();
  // Change choice opens the picker again with the sent choice checked.
  await dialog.getByRole('button', { name: 'Change choice' }).click();
  await expect(
    choose.getByRole('radio', { name: picked, exact: true }),
  ).toHaveAttribute('aria-checked', 'true');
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

test('the Puzzle Room difficulty is a keyboard bubble picker that fits a phone', async ({
  page,
}) => {
  await page.goto('/puzzles');
  const difficulty = page.getByRole('radiogroup', { name: 'Difficulty' });
  await expect(difficulty).toBeVisible();
  await expect(page.locator('main select')).toHaveCount(0);
  await expectTouchable(difficulty.getByRole('radio'));
  await expectNoSidewaysScroll(page);
  const before = (await difficulty
    .getByRole('radio', { checked: true })
    .getAttribute('aria-label'))!;
  await difficulty.getByRole('radio', { checked: true }).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(
    difficulty.getByRole('radio', { checked: true }),
  ).not.toHaveAttribute('aria-label', before);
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

test('a night choice of two players is a group of neutral checkbox bubbles', async ({
  page,
}) => {
  const { dialog, choose } = await openPlayerChoice(page, true);
  const boxes = choose.getByRole('checkbox');
  await expect(boxes).not.toHaveCount(0);
  await expect(choose.getByRole('radio')).toHaveCount(0);
  for (const box of await boxes.all())
    await expect(box).toHaveAttribute('data-tone', 'neutral');
  await expectTouchable(boxes);
  // Space toggles two choosable players on; Confirm unlocks.
  const free = boxes.and(page.locator(':not([aria-disabled])'));
  await free.nth(0).focus();
  await page.keyboard.press(' ');
  await free.nth(1).focus();
  await page.keyboard.press(' ');
  await expect(free.nth(0)).toBeChecked();
  await expect(free.nth(1)).toBeChecked();
  await expect(dialog.getByRole('button', { name: 'Confirm' })).toBeEnabled();
});
