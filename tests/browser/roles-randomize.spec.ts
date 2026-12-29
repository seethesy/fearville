// The Storyteller's Roles step: the Script and Preset dropdowns and
// Randomize sit on one row. Randomize fills the
// role set with a legal random set of roles and curses and never puts a role
// on a seat or a curse on a player. The balance card shows Good's and Evil's
// subcategory totals: always on a PC, from a tap on the team's row on a phone,
// closed again by a tap elsewhere. The totals follow every pick, and players
// never see the card. Phone (390×844) and desktop (1440×900).
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  PHONE,
  expectNoSidewaysScroll,
  expectWithinWidth,
  openSetupStep,
  openSizedFixture,
  skipTutorials,
  viewAs,
} from './support';

const WIDE = { width: 1440, height: 900 };
const GOOD = ['Knowledge', 'Investigation', 'Defense', 'Utility', 'Curses'];
const EVIL = ['Killing', 'Disruption', 'Deception', 'Utility'];

const roles = (page: Page) => page.getByRole('region', { name: 'Roles step' });
const picker = (page: Page) => roles(page).locator('.role-picker');
const balance = (page: Page) =>
  roles(page).getByRole('region', { name: 'Balance (Storyteller only)' });
const totals = (page: Page, team: 'Good' | 'Evil') =>
  balance(page).getByRole('list', { name: `${team} totals` });
const stepButton = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Setup steps' })
    .getByRole('button', { name: new RegExp(`^${name},`) });

/** A totals list as "Name n" lines, a minus as it is shown. */
const lines = (list: Locator) =>
  list.getByRole('listitem').evaluateAll((items) =>
    items.map((li) => {
      const total = li.querySelector('b')!;
      const shown = total.querySelector('[aria-hidden]') ?? total;
      return `${li.querySelector('span')!.textContent} ${shown.textContent}`;
    }),
  );

async function openRoles(page: Page) {
  await skipTutorials(page);
  await openSizedFixture(page, 'lobby', { seats: 9, script: 'horrors' });
  await openSetupStep(page, 'Roles');
  await expect(balance(page)).toBeVisible();
}

/** Script, Preset and Randomize stand beside each other, inside the screen. */
async function expectOneRow(page: Page) {
  const row = [/^Script: /, /^Preset: /, /^Randomize$/].map((name) =>
    roles(page).getByRole('button', { name }),
  );
  for (const button of row) await expectWithinWidth(button);
  const boxes = await Promise.all(
    row.map(async (l) => (await l.boundingBox())!),
  );
  const middle = (b: { y: number; height: number }) => b.y + b.height / 2;
  for (const b of boxes.slice(1))
    expect(Math.abs(middle(b) - middle(boxes[0]))).toBeLessThan(4);
  expect(boxes[0].x).toBeLessThan(boxes[1].x);
  expect(boxes[1].x).toBeLessThan(boxes[2].x);
}

/** Press Randomize and wait for the saved set to fill the picker. */
async function randomize(page: Page) {
  await roles(page).getByRole('button', { name: 'Randomize' }).click();
  await expect(stepButton(page, 'Roles')).toHaveAccessibleName('Roles, done');
  await expect(
    picker(page).getByRole('heading', { name: 'Villagers · 6 / 6' }),
  ).toBeVisible();
  await expect(
    picker(page).getByRole('heading', { name: 'Curses · 1 / 1' }),
  ).toBeVisible();
}

test('phone: one row of pickers, Randomize fills only the role set, and a tap on Good or Evil shows its totals', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize(PHONE);
  await openRoles(page);

  // Script, Preset and Randomize share one row, each within the screen.
  const preset = roles(page).getByRole('button', { name: /^Preset: / });
  await expectOneRow(page);

  // Randomize: a full role set and its curse; the Roles mark clears.
  await randomize(page);
  await expect(preset).toHaveAccessibleName('Preset: Custom');
  await expect(picker(page).locator('[aria-pressed="true"]')).toHaveCount(10);
  // Again: still a legal set.
  await randomize(page);

  // No seat has a role and nobody carries a curse.
  await openSetupStep(page, 'Seats');
  const set = page
    .getByRole('region', { name: 'Seats step' })
    .getByRole('region', { name: 'To place' });
  await expect(set.getByRole('heading')).toHaveText('To place 10');
  await expect(set.getByRole('button', { name: /, not placed$/ })).toHaveCount(
    10,
  );
  await expect(
    page
      .getByRole('region', { name: 'Seats step' })
      .getByText('9 roles and 1 curse left to place.'),
  ).toBeAttached();
  await openSetupStep(page, 'Roles');

  // Good: closed until tapped, then its four totals and the curses' minus.
  const good = balance(page).getByRole('button', { name: /^Good strength/ });
  const evil = balance(page).getByRole('button', { name: /^Evil strength/ });
  await expect(good).toHaveAttribute('aria-expanded', 'false');
  await expect(totals(page, 'Good')).toHaveCount(0);
  await good.click();
  await expect(good).toHaveAttribute('aria-expanded', 'true');
  const goodLines = await lines(totals(page, 'Good'));
  expect(goodLines.map((l) => l.replace(/ [−\d].*$/, ''))).toEqual(GOOD);
  expect(goodLines.at(-1)).toMatch(/^Curses −\d+$/);
  await expectWithinWidth(totals(page, 'Good'));
  // A tap elsewhere closes it.
  const elsewhere = roles(page).getByRole('list', {
    name: 'Chosen and needed',
  });
  await elsewhere.click();
  await expect(good).toHaveAttribute('aria-expanded', 'false');
  await expect(totals(page, 'Good')).toHaveCount(0);

  // Evil: its own four totals; tapping Good after closes Evil.
  await evil.click();
  await expect(evil).toHaveAttribute('aria-expanded', 'true');
  const evilLines = await lines(totals(page, 'Evil'));
  expect(evilLines.map((l) => l.replace(/ [−\d].*$/, ''))).toEqual(EVIL);
  await good.click();
  await expect(evil).toHaveAttribute('aria-expanded', 'false');
  await expect(totals(page, 'Good')).toBeVisible();
  await elsewhere.click();
  await expect(totals(page, 'Good')).toHaveCount(0);

  await expectWithinWidth(balance(page));
  await expectNoSidewaysScroll(page);

  // Players never see the balance card or Randomize.
  await viewAs(page, 'Player 1');
  await expect(page.locator('.balance-card, .roles-randomize')).toHaveCount(0);
});

test('desktop: one row of pickers, and both teams’ totals always show and follow every pick', async ({
  page,
}) => {
  await page.setViewportSize(WIDE);
  await openRoles(page);

  await expectOneRow(page);

  // Both teams' totals show without a tap, and the rows are not buttons.
  await expect(totals(page, 'Good')).toBeVisible();
  await expect(totals(page, 'Evil')).toBeVisible();
  await expect(balance(page).getByRole('button')).toHaveCount(0);
  await expect(
    balance(page).getByRole('meter', { name: 'Good strength' }),
  ).toBeAttached();

  await randomize(page);
  const before = await lines(totals(page, 'Good'));
  expect(before.map((l) => l.replace(/ [−\d].*$/, ''))).toEqual(GOOD);
  expect(await lines(totals(page, 'Evil'))).toHaveLength(4);

  // Clearing a chosen Villager lowers Good's totals at once.
  const chosen = picker(page)
    .getByRole('group', { name: 'Villagers', exact: true })
    .locator('button.role-button[aria-pressed="true"]')
    .first();
  await chosen.click();
  await expect.poll(() => lines(totals(page, 'Good'))).not.toEqual(before);
  await expect(
    picker(page).getByRole('heading', { name: 'Villagers · 5 / 6' }),
  ).toBeVisible();
  // A curse changes the curses' line.
  const curseLine = async () => (await lines(totals(page, 'Good'))).at(-1);
  const curseBefore = await curseLine();
  const curse = picker(page)
    .getByRole('group', { name: 'Curses', exact: true })
    .locator('button.role-button[aria-pressed="false"]')
    .first();
  await curse.click();
  await expect.poll(curseLine).not.toEqual(curseBefore);
  await expectNoSidewaysScroll(page);
});
