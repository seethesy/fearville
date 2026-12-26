// The Storyteller's Seats tab during a game: each player's seat, role, life,
// every status and (with the Night Rite on) their vigil, never their team.
// Alive and Dead share one style, a glowing dot before the word. On a PC the
// columns are Seat, Player, Role, Life, Status, Vigil, with Message and Edit
// at the end; on a phone each player is one row that opens their sheet, where
// everything about them is changed and saved together. Phone (390×844) and
// desktop (1440×900).
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  PHONE,
  boxOf,
  closeNightPopups,
  expectAccessible,
  expectNoSidewaysScroll,
  expectNoOverlap,
  openFixture,
  openSeat,
  openTab,
  saveSeat,
  skipTutorials,
} from './support';

const WIDE = { width: 1440, height: 900 };
const TEAMS = /\b(Villagers?|Travell?ers?|Haunts?|Horrors?|Good|Evil)\b/;
const VIGILS = /\b(Escape|Case|Ritual|Alchemy)\b/;

const seats = (page: Page) => page.getByRole('tabpanel', { name: 'Seats' });

/** A desktop row or a phone row, by the player's name. */
function rowOf(page: Page, name: string) {
  return seats(page)
    .locator('tbody tr, .seat-item')
    .filter({ has: page.getByText(name, { exact: true }) });
}

/** Mark a player Feared and Protected (and optionally dead) in their sheet. */
async function editSeat(
  page: Page,
  name: string,
  changes: { feared?: boolean; protected?: boolean; dead?: boolean },
) {
  const sheet = await openSeat(page, name);
  const set = async (state: string) => {
    const button = sheet.getByRole('button', { name: state, exact: true });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
  };
  if (changes.feared) await set('Feared');
  if (changes.protected) await set('Protected');
  if (changes.dead) await set('Dead');
  await saveSeat(page, sheet, changes.dead);
}

/** The name of the first player who carries a curse. */
async function cursedPlayer(page: Page) {
  const row = seats(page)
    .locator('tbody tr, .seat-item')
    .filter({ has: page.locator('.status-chip[data-curse]') })
    .first();
  await expect(row).toBeVisible();
  return (
    (await row.locator('.seat-player strong, .seat-item-name').textContent()) ??
    ''
  ).trim();
}

/** Each chip lies inside its status cell and clear of the others. */
async function expectChipsInside(cell: Locator, labels: RegExp[]) {
  for (const label of labels)
    await expect(
      cell.locator('.status-chip').filter({ hasText: label }),
    ).toBeVisible();
  const outer = await boxOf(cell);
  const chips = cell.locator('.status-chip');
  const boxes: [string, Awaited<ReturnType<typeof boxOf>>][] = [];
  for (let i = 0; i < (await chips.count()); i++) {
    const chip = chips.nth(i);
    const box = await boxOf(chip);
    expect(box.x).toBeGreaterThanOrEqual(outer.x - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(outer.x + outer.width + 1);
    expect(box.y).toBeGreaterThanOrEqual(outer.y - 1);
    expect(box.y + box.height).toBeLessThanOrEqual(outer.y + outer.height + 1);
    // Nothing is cut off inside the chip either.
    expect(
      await chip.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    ).toBe(true);
    boxes.push([(await chip.textContent()) ?? '', box]);
  }
  expectNoOverlap(boxes);
}

/** The color a token of app/styles/tokens.css paints. */
const tokenColor = (page: Page, token: string) =>
  page.evaluate((name) => {
    const probe = document.createElement('i');
    probe.style.color = `var(${name})`;
    document.body.appendChild(probe);
    const { color } = getComputedStyle(probe);
    probe.remove();
    return color;
  }, token);

/** Alive and Dead read alike: same type, a glowing dot in green or red. */
async function expectLifeStyles(page: Page) {
  const read = (state: Locator) =>
    state.evaluate((el) => {
      const text = getComputedStyle(el);
      const dot = getComputedStyle(el.querySelector('.life-dot')!);
      return {
        type: `${text.fontSize} ${text.fontWeight} ${text.color} ${text.display}`,
        dot: dot.backgroundColor,
        glow: dot.boxShadow,
      };
    });
  const alive = await read(
    seats(page).locator('.life-state:not([data-dead])').first(),
  );
  const dead = await read(
    seats(page).locator('.life-state[data-dead]').first(),
  );
  await expect(
    seats(page).locator('.life-state[data-dead]').first(),
  ).toHaveText('Dead');
  await expect(
    seats(page).locator('.life-state:not([data-dead])').first(),
  ).toHaveText('Alive');
  expect(dead.type).toBe(alive.type);
  expect(alive.dot).toBe(await tokenColor(page, '--good'));
  expect(dead.dot).toBe(await tokenColor(page, '--evil'));
  expect(alive.glow).not.toBe('none');
  expect(dead.glow).not.toBe('none');
}

test.describe('desktop', () => {
  test.use({ viewport: WIDE });

  test('the table reads Seat, Player, Role, Life, Status, Vigil with every status', async ({
    page,
  }) => {
    await skipTutorials(page);
    await closeNightPopups(page);
    await openFixture(page, 'discussion');
    await openTab(page, 'Seats');

    const heads = seats(page).getByRole('columnheader');
    const named = (await heads.allInnerTexts())
      .map((t) => t.trim())
      .filter(Boolean);
    expect(named).toEqual([
      'SEAT',
      'PLAYER',
      'ROLE',
      'LIFE',
      'STATUS',
      'VIGIL',
    ]);
    await expect(heads.filter({ hasText: 'Status' })).toHaveCSS(
      'text-transform',
      'uppercase',
    );
    expect(await heads.first().textContent()).toBe('Seat');

    // No team in any row: no team tag, no team name. The role and vigil are.
    const rows = seats(page).locator('tbody').getByRole('row');
    await expect(rows).toHaveCount(12);
    await expect(
      seats(page).locator('.alignment-tag, [data-tone]'),
    ).toHaveCount(0);
    for (const text of await rows.allInnerTexts())
      expect(text.replace('Sinful Villager', '')).not.toMatch(TEAMS);
    await expect(rows.first().locator('.role-icon')).toBeVisible();
    await expect(rows.first().getByRole('cell').nth(5)).toHaveText(VIGILS);

    // A cursed player who is also Feared and Protected shows all three.
    const name = await cursedPlayer(page);
    await editSeat(page, name, { feared: true, protected: true });
    const status = rowOf(page, name).getByRole('cell').nth(4);
    await expectChipsInside(status, [/curse/, /^Feared$/, /^Protected$/]);

    // Dead reads like Alive, with a red dot.
    await editSeat(page, 'Player 1', { dead: true });
    await expect(rowOf(page, 'Player 1').locator('.life-state')).toHaveText(
      'Dead',
    );
    await expectLifeStyles(page);

    // Message opens the player's conversation.
    await rowOf(page, 'Player 2')
      .getByRole('button', { name: 'Message Player 2' })
      .click();
    await expect(page.getByRole('tab', { name: 'Messages' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(
      page.getByRole('textbox', { name: 'Message Player 2' }),
    ).toBeVisible();
    await expectNoSidewaysScroll(page);
  });

  test('with the Night Rite off there is no Vigil column', async ({ page }) => {
    await skipTutorials(page);
    await closeNightPopups(page);
    await openFixture(page, 'voting-no-rite');
    await openTab(page, 'Seats');
    await expect(
      seats(page).getByRole('columnheader', { name: 'Status' }),
    ).toBeVisible();
    await expect(
      seats(page).getByRole('columnheader', { name: 'Vigil' }),
    ).toHaveCount(0);
    expect(await seats(page).innerText()).not.toMatch(VIGILS);
  });
});

test.describe('phone', () => {
  test.use({ viewport: PHONE });

  test('each player is one row with every status, and a filter narrows the list', async ({
    page,
  }) => {
    await skipTutorials(page);
    await closeNightPopups(page);
    await openFixture(page, 'discussion');
    await openTab(page, 'Seats');
    const items = seats(page).locator('.seat-item');
    await expect(items).toHaveCount(12);
    await expect(
      seats(page).locator('.alignment-tag, [data-tone]'),
    ).toHaveCount(0);
    for (const text of await items.allInnerTexts())
      expect(text.replace('Sinful Villager', '')).not.toMatch(TEAMS);
    // The vigil stands under the life.
    await expect(items.first().locator('.seat-item-end small')).toHaveText(
      VIGILS,
    );

    const name = await cursedPlayer(page);
    await editSeat(page, name, { feared: true, protected: true });
    await expectChipsInside(rowOf(page, name).locator('.seat-statuses'), [
      /curse/,
      /^Feared$/,
      /^Protected$/,
    ]);
    await editSeat(page, 'Player 1', { dead: true });
    await expectLifeStyles(page);

    const filter = (label: RegExp) =>
      seats(page)
        .getByRole('group', { name: 'Show players' })
        .getByRole('button', { name: label });
    await filter(/^Dead 1$/).click();
    await expect(items).toHaveCount(1);
    await filter(/^Alive 11$/).click();
    await expect(items).toHaveCount(11);
    await filter(/^With a status/).click();
    await expect(rowOf(page, name)).toBeVisible();
    await filter(/^All 12$/).click();
    await expect(items).toHaveCount(12);
    for (const item of await items.all())
      expect((await boxOf(item)).height).toBeGreaterThanOrEqual(44);
    await expectNoSidewaysScroll(page);
  });

  test('a player’s sheet saves everything together, asks before a new role, and never leaves quietly with changes', async ({
    page,
  }) => {
    await skipTutorials(page);
    await closeNightPopups(page);
    await openFixture(page, 'discussion');
    let sheet = await openSeat(page, 'Player 3');
    const save = sheet.getByRole('button', { name: 'Save', exact: true });
    await expect(save).toBeDisabled();
    await expect(sheet).toContainText(
      'Changing a role or life here sets off nothing else in the game.',
    );
    await expectAccessible(page, 'player sheet');

    // Leaving with a change asks; keeping on editing loses nothing.
    await sheet.getByRole('button', { name: 'Protected', exact: true }).click();
    const notes = sheet.getByRole('textbox', {
      name: 'Private notes and reminders',
    });
    await notes.fill('Owes me a role.');
    await sheet.getByRole('button', { name: 'Close' }).click();
    const leave = page.getByRole('alertdialog', {
      name: 'Leave without saving?',
    });
    await leave.getByRole('button', { name: 'Keep editing' }).click();
    await expect(notes).toHaveValue('Owes me a role.');

    // Another role is asked about, and saved with the rest.
    await sheet.getByRole('button', { name: /^Role/ }).click();
    await sheet
      .getByRole('radio', { name: /^Tracker/ })
      .or(sheet.getByRole('button', { name: /^Tracker/ }))
      .first()
      .click();
    await save.click();
    const ask = page.getByRole('alertdialog', {
      name: 'Change Player 3’s role?',
    });
    await expect(ask).toContainText('becomes the Tracker');
    await expect(ask).toContainText('They get a message and a new card.');
    await ask.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(sheet).toBeHidden();
    const row = rowOf(page, 'Player 3');
    await expect(row).toContainText('Tracker');
    await expect(row).toContainText('Protected');
    await expect(row).toContainText('Owes me a role.');

    // Discarded changes are gone; Message leads to the conversation.
    sheet = await openSeat(page, 'Player 3');
    await sheet.getByRole('button', { name: 'Protected', exact: true }).click();
    await page.keyboard.press('Escape');
    await leave.getByRole('button', { name: 'Discard changes' }).click();
    await expect(sheet).toBeHidden();
    await expect(row).toContainText('Protected');
    sheet = await openSeat(page, 'Player 3');
    await sheet.getByRole('button', { name: 'Message', exact: true }).click();
    await expect(
      page.getByRole('textbox', { name: 'Message Player 3' }),
    ).toBeVisible();
    await expectNoSidewaysScroll(page);
  });

  test('with the Night Rite off no vigil shows', async ({ page }) => {
    await skipTutorials(page);
    await closeNightPopups(page);
    await openFixture(page, 'voting-no-rite');
    await openTab(page, 'Seats');
    await expect(seats(page).locator('.seat-item').first()).toBeVisible();
    expect(await seats(page).innerText()).not.toMatch(VIGILS);
    await expectNoSidewaysScroll(page);
  });
});
