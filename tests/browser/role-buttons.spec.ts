// The Storyteller's role and curse buttons in the Setup tab's Roles step:
// each shows its overall strength (a Traveler its lean), a curse says whether
// it is hidden or known, a chosen tile fills with its colour and no check mark, and
// every role and curse has a card with its description and, for a role, its
// four subcategory ratings. On a phone the card opens by holding the tile,
// or from a button only a screen reader finds, without changing the choice;
// on a PC it opens on hover and keyboard focus. The counts stay as they were, and players never see any of
// it. Phone (390×844) and desktop (1440×900).
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  PHONE,
  expectNoSidewaysScroll,
  openSetupStep,
  openSizedFixture,
  skipTutorials,
  viewAs,
} from './support';

const WIDE = { width: 1440, height: 900 };
/** Each curse, and whether its player is told about it. */
const CURSES = {
  Drunk: 'hidden',
  Vengeful: 'known',
  Sinful: 'hidden',
  Fractured: 'known',
  Amnesiac: 'known',
};
const curseTile = (name: keyof typeof CURSES) =>
  `${name}, ${CURSES[name]} curse`;

const picker = (page: Page) =>
  page.getByRole('region', { name: 'Roles step' }).locator('.role-picker');
const group = (page: Page, name: string) =>
  picker(page).getByRole('group', { name, exact: true });
const pill = (page: Page, name: string) =>
  picker(page).getByRole('button', { name, exact: true });
/** The notched fill a tile is drawn with, and the token of one. */
const fill = (tile: Locator) =>
  tile.evaluate((el) => getComputedStyle(el).borderImageSource);
const notch = (page: Page, token: string) =>
  page.evaluate(
    (name) =>
      getComputedStyle(document.documentElement).getPropertyValue(name).trim(),
    token,
  );
const card = (page: Page, name: string) =>
  page.getByRole('note', { name: `${name} card` });

/** Hold a tile as a finger does, until its card opens. */
async function hold(page: Page, tileName: string, name: string) {
  const tile = pill(page, tileName);
  const touch = { pointerType: 'touch', bubbles: true };
  await tile.dispatchEvent('pointerdown', touch);
  await expect(card(page, name)).toBeVisible();
  await tile.dispatchEvent('pointerup', touch);
  await tile.dispatchEvent('click');
}

async function openRoles(page: Page) {
  await skipTutorials(page);
  await openSizedFixture(page, 'lobby', { seats: 9, script: 'horrors' });
  await openSetupStep(page, 'Roles');
  await expect(group(page, 'Villagers')).toBeVisible();
}

/** Every one of a card's four ratings, as "Name n". */
const ratings = (c: Locator) =>
  c
    .getByRole('listitem')
    .evaluateAll((items) =>
      items.map((li) => li.textContent!.replace(/\s+/g, ' ').trim()),
    );

test('phone: strength on every tile, cards by a hold, filled when chosen and four to a row', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize(PHONE);
  await openRoles(page);

  // Curses: the name, hidden or known, the strength in the curse colour and a
  // card.
  const curses = group(page, 'Curses');
  for (const name of Object.keys(CURSES) as (keyof typeof CURSES)[]) {
    const button = curses.getByRole('button', { name: curseTile(name) });
    await expect(button).toHaveAccessibleDescription(/^Takes \d from Good$/);
    await expect(button.locator('.strength-pips')).toBeVisible();
    await expect(button.locator('.curse-mark')).toHaveText(
      CURSES[name] === 'hidden' ? 'Hidden' : 'Known',
    );
  }
  await hold(page, curseTile('Vengeful'), 'Vengeful');
  await expect(card(page, 'Vengeful')).toContainText('When you die');
  await expect(card(page, 'Vengeful')).toContainText(
    'The player knows they have this curse.',
  );
  // Opening the card never changes the choice.
  await expect(pill(page, curseTile('Vengeful'))).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  // A tap elsewhere closes it.
  await page.getByRole('list', { name: 'Chosen and needed' }).click();
  await expect(card(page, 'Vengeful')).toHaveCount(0);

  // Villagers, Haunts and Horrors: a meter, and four ratings on the card.
  for (const [team, name] of [
    ['Villagers', 'Doctor'],
    ['Haunts', 'Banshee'],
    ['Horrors', 'Wraith'],
  ]) {
    const button = group(page, team).getByRole('button', {
      name,
      exact: true,
    });
    await expect(button).toHaveAccessibleDescription(/^Strength \d of 5$/);
    await expect(button.locator('.strength-pips')).toBeVisible();
    // As a screen reader opens it.
    await group(page, team)
      .getByRole('button', { name: `About ${name}`, exact: true })
      .focus();
    await page.keyboard.press('Enter');
    await expect(card(page, name).getByRole('listitem')).toHaveCount(4);
    await expect(button).toHaveAttribute('aria-pressed', 'false');
  }
  expect(await ratings(card(page, 'Wraith'))).toEqual([
    'Killing 3',
    'Disruption 0',
    'Deception 4',
    'Utility 0',
  ]);
  await page.keyboard.press('Escape');
  await expect(card(page, 'Wraith')).toHaveCount(0);

  // A Traveler shows its lean, no meter.
  const executioner = pill(page, 'Executioner');
  await expect(executioner).toHaveAccessibleDescription('Leans Evil');
  await expect(executioner).toContainText('Leans Evil');
  await expect(executioner.locator('.strength-pips')).toHaveCount(0);

  // Chosen: pressed, filled with its colour, no check mark; the counts move.
  const doctor = pill(page, 'Doctor');
  const good = await notch(page, '--notch-good');
  expect(await fill(doctor)).toBe(await notch(page, '--notch'));
  await doctor.click();
  await expect(doctor).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => fill(doctor)).toBe(good);
  await expect(doctor.locator('.lucide-check')).toHaveCount(0);
  await expect(
    picker(page).getByRole('heading', { name: /^Villagers · 1 \/ 6$/ }),
  ).toBeVisible();
  await pill(page, curseTile('Amnesiac')).click();
  await expect(
    picker(page).getByRole('heading', { name: /^Curses · 1 \/ 1$/ }),
  ).toBeVisible();
  await pill(page, curseTile('Amnesiac')).click();
  await expect(
    picker(page).getByRole('heading', { name: /^Curses · 0 \/ 1$/ }),
  ).toBeVisible();

  // Four to a row, no clipped names, nothing sideways.
  const villagers = group(page, 'Villagers').locator('.role-button');
  const boxes = await Promise.all(
    [0, 3, 4].map(async (i) => (await villagers.nth(i).boundingBox())!),
  );
  expect(Math.abs(boxes[0].y - boxes[1].y)).toBeLessThan(2);
  expect(boxes[2].y).toBeGreaterThan(boxes[0].y + boxes[0].height - 1);
  const clipped = await picker(page)
    .locator('.role-button-name')
    .evaluateAll((names) =>
      names
        .filter((n) => n.scrollWidth > n.clientWidth + 1)
        .map((n) => n.textContent),
    );
  expect(clipped).toEqual([]);
  await expectNoSidewaysScroll(page);

  // A player's view has no role picker, ratings or cards.
  await viewAs(page, 'Player 1');
  await expect(
    page.locator('.role-picker, .role-button, .role-card'),
  ).toHaveCount(0);
});

test('desktop: a card opens on hover and on keyboard focus and closes when either leaves', async ({
  page,
}) => {
  await page.setViewportSize(WIDE);
  await openRoles(page);
  const wraith = pill(page, 'Wraith');
  await wraith.hover();
  await expect(card(page, 'Wraith')).toBeVisible();
  await expect(card(page, 'Wraith')).toContainText('Killing');
  await page.mouse.move(5, 5);
  await expect(card(page, 'Wraith')).toHaveCount(0);

  // Keyboard: Tab from the Monster onto the Wraith, then on. The pills are
  // disabled until the table is online, and Tab skips a disabled button.
  await expect(wraith).toBeEnabled();
  await pill(page, 'Monster').focus();
  await page.keyboard.press('Tab');
  await expect(wraith).toBeFocused();
  await expect(card(page, 'Wraith')).toBeVisible();
  await expect(wraith).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Tab');
  await expect(card(page, 'Wraith')).toHaveCount(0);

  // A curse's card on hover too.
  await pill(page, curseTile('Fractured')).hover();
  await expect(card(page, 'Fractured')).toContainText(
    'The player knows they have this curse.',
  );
});
