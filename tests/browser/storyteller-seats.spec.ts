// The Storyteller's Seats tab during a game: each player's seat, role, life,
// every status and (with the Night Rite on) their vigil, never their team.
// Alive and Dead share one style, a glowing dot before the word. On a PC the
// columns are Seat, Player, Role, Life, Status, Vigil; on a phone each player
// is one row that opens to Message and Edit seat, whose tap targets keep
// clear of each other. Phone (390×844) and desktop (1440×900).
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  PHONE,
  boxOf,
  closeNightPopups,
  expectNoSidewaysScroll,
  expectNoOverlap,
  openFixture,
  openTab,
  skipTutorials,
} from './support';

const WIDE = { width: 1440, height: 900 };
const TEAMS = /\b(Villagers?|Travell?ers?|Haunts?|Horrors?|Good|Evil)\b/;
const VIGILS = /\b(Escape|Riddles|Ritual|Alchemy)\b/;

const seats = (page: Page) => page.getByRole('tabpanel', { name: 'Seats' });

/** A desktop row or a phone row, by the player's name. */
function rowOf(page: Page, name: string) {
  return seats(page)
    .locator('tbody tr, .seat-item')
    .filter({ has: page.getByText(name, { exact: true }) });
}

/** On a phone, open a player's row to show its actions. */
async function expand(page: Page, name: string) {
  const head = rowOf(page, name).locator('.seat-item-head');
  if (
    (await head.count()) &&
    (await head.getAttribute('aria-expanded')) !== 'true'
  )
    await head.click();
}

/** Mark a player Feared and Protected (and optionally dead) in Edit seat. */
async function editSeat(
  page: Page,
  name: string,
  changes: { feared?: boolean; protected?: boolean; dead?: boolean },
) {
  await expand(page, name);
  const button = rowOf(page, name).getByRole('button', {
    name: /^Edit seat \d+ · /,
  });
  const title = (await button.getAttribute('aria-label'))!;
  await button.click();
  const dialog = page.getByRole('dialog', { name: title });
  if (changes.feared)
    await dialog.getByRole('checkbox', { name: 'Feared tonight' }).check();
  if (changes.protected)
    await dialog
      .getByRole('checkbox', { name: 'Protected', exact: true })
      .check();
  if (changes.dead)
    await dialog
      .getByRole('checkbox', { name: 'Alive', exact: true })
      .uncheck();
  await dialog.getByRole('button', { name: title, exact: true }).click();
  await expect(dialog).toBeHidden();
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

    // Every action today: Message opens the player's conversation, Edit
    // opens the seat's editor.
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

  test('each player is one row whose actions keep 44px targets apart', async ({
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
    // The vigil follows the role.
    await expect(items.first().locator('.seat-item-role')).toContainText(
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

    // Message and Edit seat: smaller than a panel button, each a 44px target,
    // and one 44px tap cannot reach both.
    await expand(page, 'Player 3');
    const message = rowOf(page, 'Player 3').getByRole('button', {
      name: 'Message Player 3',
    });
    const edit = rowOf(page, 'Player 3').getByRole('button', {
      name: /^Edit seat \d+ · Player 3$/,
    });
    const target = (el: Locator) =>
      el.evaluate((node) => {
        const box = node.getBoundingClientRect();
        const after = getComputedStyle(node, '::after');
        const grow = Math.max(0, -parseFloat(after.top || '0'));
        return {
          x: box.left,
          y: box.top - grow,
          width: box.width,
          height: box.height + 2 * grow,
          cx: box.left + box.width / 2,
          cy: box.top + box.height / 2,
          visible: box.height,
        };
      });
    const a = await target(message);
    const b = await target(edit);
    for (const t of [a, b]) {
      expect(t.height).toBeGreaterThanOrEqual(44);
      expect(t.width).toBeGreaterThanOrEqual(44);
      expect(t.visible).toBeLessThan(46);
    }
    expectNoOverlap([
      ['Message', a],
      ['Edit seat', b],
    ]);
    // Clear space between the two, and 44px circles on their centres apart.
    expect(Math.abs(b.x - (a.x + a.width))).toBeGreaterThanOrEqual(8);
    expect(Math.hypot(b.cx - a.cx, b.cy - a.cy)).toBeGreaterThanOrEqual(44);

    await edit.click();
    await expect(
      page.getByRole('dialog', { name: /^Edit seat \d+ · Player 3$/ }),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await message.click();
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
