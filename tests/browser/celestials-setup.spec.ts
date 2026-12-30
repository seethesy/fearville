// Divine Celestials sets up with the same Roles and Seats steps as Horrors
// of Fearville: the Storyteller builds the role set by hand or with
// Randomize (which places nothing), places each role and curse on a seat,
// makes the Setup step's picks and starts the first night. No lobby offers
// "Randomly assign roles", and there is no Preset dropdown. Phone (390×844)
// with Randomize, then desktop width with a hand-built Plus role set.
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  chooseFromDropdown,
  closeNightPopups,
  expectNoSidewaysScroll,
  openSetupStep,
  openSizedFixture,
  openTab,
  placeRoleSet,
  skipTutorials,
  viewAs,
} from './support';

const rolesStep = (page: Page) =>
  page.getByRole('region', { name: 'Roles step' });
const seatsStep = (page: Page) =>
  page.getByRole('region', { name: 'Seats step' });
const setupStep = (page: Page) =>
  page.getByRole('region', { name: 'Setup step' });
const stepButton = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Setup steps' })
    .getByRole('button', { name: new RegExp(`^${name},`) });
const TEAMS = ['Villagers', 'Travelers', 'Haunts', 'Horrors'];
const picker = (page: Page) => rolesStep(page).locator('.role-picker');
/** A team heading of the role picker, such as "Villagers · 5 / 5". */
const teamHeading = (page: Page, team: string) =>
  picker(page).getByRole('heading', { name: new RegExp(`^${team} · `) });

/** A 9-seat Divine Celestials lobby, on the Roles step. */
async function openLobby(page: Page) {
  await skipTutorials(page);
  await openSizedFixture(page, 'lobby', { seats: 9, script: 'holyMoonStars' });
  await openSetupStep(page, 'Roles');
  await expect(picker(page)).toBeVisible();
}

/** Nothing in the lobby deals roles at random or offers a preset. */
async function expectNoRandomDeal(page: Page) {
  await expect(page.getByText(/Randomly assign/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Deal / })).toHaveCount(0);
  await expect(
    rolesStep(page).getByRole('button', { name: /^Preset: / }),
  ).toHaveCount(0);
}

/** Every role of the set still to place, and no seat with a role. */
async function expectNothingPlaced(page: Page, roles: number) {
  await openSetupStep(page, 'Seats');
  await expect(
    seatsStep(page)
      .getByRole('region', { name: 'To place' })
      .getByRole('button', { name: /(?<! curse), not placed$/ }),
  ).toHaveCount(roles);
  await expect(seatsStep(page).getByText('No role')).toHaveCount(roles);
}

/** Makes every Setup step decision with its first allowed options. */
async function makeEveryDecision(page: Page) {
  await openSetupStep(page, 'Setup');
  const cards = setupStep(page).locator('.decision-card');
  // A pick may add a card: the Fractured player's first night comes with
  // their second role.
  for (let i = 0; i < (await cards.count()); i++) {
    const card = cards.nth(i);
    const chip = card.locator('.decision-chip');
    // The app proposes an Oracle's questions; they are only approved.
    const approve = card.getByRole('button', { name: 'Approve the questions' });
    if (await approve.isVisible()) {
      await expect(stepButton(page, 'Setup')).toHaveAccessibleName(
        'Setup, something left to do',
      );
      await approve.click();
      await expect(chip).toHaveAttribute('data-done', 'true');
      continue;
    }
    for (
      let guard = 0;
      guard < 4 && (await chip.getAttribute('data-done')) === null;
      guard++
    ) {
      const chosen = card.locator(
        '[aria-checked="true"], [aria-pressed="true"]',
      );
      const before = await chosen.count();
      await card
        .locator(
          '.role-button[aria-checked="false"]:not([aria-disabled="true"]), .player-tile[aria-pressed="false"]:enabled',
        )
        .first()
        .click();
      await expect(chosen).toHaveCount(before + 1);
    }
    await expect(chip).toHaveAttribute('data-done', 'true');
  }
  await expect(stepButton(page, 'Setup')).toHaveAccessibleName('Setup, done');
}

/** Start the first night; a player's screen moves to Night 1. */
async function startFirstNight(page: Page) {
  await openTab(page, 'Lobby');
  const start = page.getByRole('button', {
    name: 'Start the first night',
    exact: true,
  });
  await expect(start).toBeEnabled();
  await start.click();
  await expect(start).toHaveCount(0);
  await expect(page.getByRole('tab').nth(0)).toHaveAccessibleName('Game');
  await closeNightPopups(page);
  await viewAs(page, 'Player 3');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Night 1');
}

/** Tap the first `count` roles of a team group that fit a 9-seat table. */
async function chooseRoles(group: Locator, count: number) {
  // These Divine Celestials roles need 10 or more players.
  const unfit = [
    'Gravedigger',
    'Star-crossed',
    'Isis',
    'Wukong',
    'Necromancer',
  ];
  let chosen = 0;
  for (const name of await group
    .locator('button.role-button')
    .evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')!))) {
    if (chosen === count) break;
    if (unfit.includes(name)) continue;
    const button = group.getByRole('button', { name, exact: true });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    chosen++;
  }
  expect(chosen).toBe(count);
}

test('phone: Randomize fills a Divine Celestials role set, the Storyteller places it and starts', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize(PHONE);
  await openLobby(page);
  await expectNoRandomDeal(page);
  await expect(stepButton(page, 'Roles')).toHaveAccessibleName(
    'Roles, something left to do',
  );

  // Randomize saves a full role set and its curses; no seat gets a role.
  await rolesStep(page).getByRole('button', { name: 'Randomize' }).click();
  await expect(stepButton(page, 'Roles')).toHaveAccessibleName('Roles, done');
  for (const team of TEAMS)
    await expect(teamHeading(page, team)).toHaveText(
      new RegExp(`^${team} · (\\d+) / \\1$`),
    );
  await expect(
    picker(page).getByRole('heading', { name: /^Curses · / }),
  ).toHaveText(/^Curses · (\d+) \/ \1$/);
  await expectNoSidewaysScroll(page);
  await expectNothingPlaced(page, 9);
  await expectNoRandomDeal(page);

  // Each role and curse placed by tap, then the picks, then the night.
  await placeRoleSet(page);
  await expect(stepButton(page, 'Seats')).toHaveAccessibleName('Seats, done');
  await expectNoSidewaysScroll(page);
  await makeEveryDecision(page);
  await expectNoSidewaysScroll(page);
  await startFirstNight(page);
});

test('desktop: the Storyteller builds a Divine Celestials Plus role set by hand, places it and starts', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize(DESKTOP);
  await openLobby(page);
  await expectNoRandomDeal(page);

  // Plus seats 8–20: the counts follow the version and the table.
  await chooseFromDropdown(page, 'Script', 'Divine Celestials Plus');
  await expect(picker(page)).toBeVisible();
  await expectNoRandomDeal(page);
  const expected: Record<string, number> = {};
  for (const team of TEAMS) {
    const text = (await teamHeading(page, team).textContent())!;
    const [, chosen, want] = text.match(/ · (\d+) \/ (\d+)$/)!;
    expect(Number(chosen)).toBe(0);
    expected[team] = Number(want);
  }
  expect(Object.values(expected).reduce((a, b) => a + b, 0)).toBe(9);

  // Every role picked by hand; the counts follow each tap.
  for (const team of TEAMS) {
    await chooseRoles(
      picker(page).getByRole('group', { name: team, exact: true }),
      expected[team],
    );
    await expect(teamHeading(page, team)).toHaveText(
      `${team} · ${expected[team]} / ${expected[team]}`,
    );
  }
  const curseHeading = picker(page).getByRole('heading', {
    name: /^Curses · /,
  });
  const [, curses] = (await curseHeading.textContent())!.match(/\/ (\d+)$/)!;
  await chooseRoles(
    picker(page).getByRole('group', { name: 'Curses', exact: true }),
    Number(curses),
  );
  await expect(stepButton(page, 'Roles')).toHaveAccessibleName('Roles, done');
  await expectNothingPlaced(page, 9);

  await placeRoleSet(page);
  await expect(stepButton(page, 'Seats')).toHaveAccessibleName('Seats, done');
  await makeEveryDecision(page);
  await startFirstNight(page);
});
