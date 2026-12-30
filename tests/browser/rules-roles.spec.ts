// The roles and curses on the rules reference: icon tiles three across, the
// filter by side, the search, and the popup that says what one does.
import '../shown-role-order.ts';
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  boxOf,
  expectFocusTrapped,
  expectNoSidewaysScroll,
  openFixture,
  openSizedFixture,
  openTab,
  skipTutorials,
} from './support';
import {
  curseAnchor,
  referenceRoles,
  referenceSides,
  scriptSections,
  type ReferenceScript,
} from '../../lib/game/rules-reference.ts';
import { roleTips } from '../../lib/game/role-tips.ts';
import { CURSES, role } from '../../lib/game/types.ts';
import { roleTypeLine } from '../../components/bubble-picker-model.ts';

const SCRIPTS = [
  ['horrors', 'Horrors of Fearville'],
  ['holyMoonStars', 'Divine Celestials'],
] as const;
const tiles = (page: Page) =>
  page.locator('button.role-tile').filter({ visible: true });
const popup = (page: Page) => page.locator('.role-entry');
const chooseScript = (page: Page, name: string) =>
  page.getByRole('radio', { name, exact: true }).click();
const side = (page: Page, name: string) =>
  page
    .getByRole('radiogroup', { name: 'Side' })
    .getByRole('radio', { name, exact: true });

/** Every side of a script shows as many tiles as its count says. */
async function expectSides(page: Page, script: ReferenceScript) {
  const sides = referenceSides(scriptSections(script));
  await expect(
    page.getByRole('radiogroup', { name: 'Side' }).getByRole('radio'),
  ).toHaveCount(sides.length);
  for (const { name, count } of [...sides.slice(1), sides[0]]) {
    await side(page, name).click();
    await expect(side(page, name)).toBeChecked();
    await expect(side(page, name)).toHaveAccessibleDescription(String(count));
    await expect(tiles(page)).toHaveCount(count);
  }
}

test('Rules: the filter shows each side’s roles, and the counts add up', async ({
  page,
}) => {
  await skipTutorials(page);
  for (const size of [PHONE, DESKTOP]) {
    await page.setViewportSize(size);
    await page.goto('/rules');
    for (const [script, name] of SCRIPTS) {
      await chooseScript(page, name);
      await expectSides(page, script);
      await expectNoSidewaysScroll(page);
    }
    // The side is on the tile for a screen reader, not in its color alone.
    await expect(
      page.getByRole('button', { name: 'Halo (Villager)', exact: true }),
    ).toBeVisible();
  }
});

test('Rules: a role’s popup says what it is, what it does and how to play it', async ({
  page,
}) => {
  await skipTutorials(page);
  await page.setViewportSize(PHONE);
  await page.goto('/rules');
  const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
  for (const [script, name] of SCRIPTS) {
    await chooseScript(page, name);
    const entries = [
      ...referenceRoles(script).map((r) => ({
        ...r,
        anchor: `role-${r.id}`,
      })),
      ...CURSES.map((c) => ({ ...c, anchor: curseAnchor(script, c.id) })),
    ];
    await tiles(page).first().click();
    const seen = new Set<string>();
    for (let i = 0; i < entries.length; i++) {
      await expect(
        popup(page).getByText(`${i + 1} of ${entries.length}`),
      ).toBeVisible();
      const text = squash(await popup(page).innerText());
      const title = squash(
        await popup(page).getByRole('heading', { level: 2 }).innerText(),
      ).replace(/ Plus$/i, '');
      const entry = entries.find(
        (e) => e.name.toLowerCase() === title.toLowerCase(),
      );
      expect(entry, title).toBeTruthy();
      seen.add(entry!.anchor);
      const { id, description } = entry!;
      expect(text, title).toContain(squash(description));
      for (const tip of roleTips(script, id))
        expect(text, title).toContain(squash(tip));
      const line = popup(page).locator('.role-entry-side');
      await expect(line).toHaveText(
        'hidden' in entry!
          ? `Curse · ${entry.hidden ? 'Hidden' : 'Known'}`
          : roleTypeLine(id),
      );
      expect(
        await line.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
      // The tips are the only part under a heading of their own.
      await expect(popup(page).getByRole('heading', { level: 3 })).toHaveText(
        roleTips(script, id).length ? ['Tips'] : [],
      );
      await popup(page).getByRole('button', { name: 'Next' }).click();
    }
    expect(seen.size).toBe(entries.length);
    // Next goes round to the first one.
    await expect(popup(page).getByText(`1 of ${entries.length}`)).toBeVisible();
    await popup(page).getByRole('button', { name: 'Close' }).click();
    await expect(popup(page)).toHaveCount(0);
  }
});

test('Rules: previous and next stay in the side, and closing goes back to the tile', async ({
  page,
}) => {
  await skipTutorials(page);
  // The Travelers as their tiles stand.
  const ids = scriptSections('horrors')
    .find((s) => s.side === 'traveler')!
    .items.map((item) => item.id.replace('role-', ''));
  const title = (at: number) => {
    const { name, plus } = role(ids.at(at)!)!;
    return plus ? `${name} Plus` : name;
  };
  for (const size of [PHONE, DESKTOP]) {
    await page.setViewportSize(size);
    await page.goto('/rules');
    await chooseScript(page, 'Horrors of Fearville');
    await side(page, 'Travelers').click();
    await page.locator(`#role-${ids[0]}`).press('Enter');
    const entry = (at: number) =>
      page.getByRole('dialog', { name: title(at), exact: true });
    await expect(entry(0)).toBeVisible();
    await expectFocusTrapped(entry(0), 8);
    await entry(0).getByRole('button', { name: 'Previous' }).click();
    await expect(entry(-1)).toContainText('4 of 4');
    await entry(-1).getByRole('button', { name: 'Next' }).click();
    await entry(0).getByRole('button', { name: 'Next' }).click();
    await expect(entry(1)).toContainText('2 of 4');
    await page.keyboard.press('Escape');
    await expect(popup(page)).toHaveCount(0);
    await expect(page.locator(`#role-${ids[1]}`)).toBeFocused();
    await expect(tiles(page)).toHaveCount(4);
  }
});

test('Rules: a search narrows the tiles and says how many are left', async ({
  page,
}) => {
  await skipTutorials(page);
  await page.setViewportSize(PHONE);
  await page.goto('/rules');
  await chooseScript(page, 'Horrors of Fearville');
  await side(page, 'Haunts').click();
  const search = page
    .getByRole('searchbox', { name: 'Search the rules' })
    .filter({ visible: true });
  // It looks on every side, whichever one was chosen.
  await search.fill('mayor');
  await expect(page.locator('#role-mayor')).toBeVisible();
  const left = await tiles(page).count();
  expect(left).toBeLessThan(35);
  await expect(
    page.getByText(`${left} of 35 roles and curses left.`),
  ).toBeVisible();
  await search.fill('xylophone');
  await expect(tiles(page)).toHaveCount(0);
  await expect(page.getByText('No role or curse matches here.')).toBeVisible();
  await search.fill('');
  await expect(side(page, 'Haunts')).toBeChecked();
  await expect(tiles(page)).toHaveCount(5);
});

test('Rules: three tiles fit across a narrow phone, with every name whole', async ({
  page,
}) => {
  await skipTutorials(page);
  await page.setViewportSize({ width: 320, height: 600 });
  await page.goto('/rules');
  for (const [, name] of SCRIPTS) {
    await chooseScript(page, name);
    const [first, , third, fourth] = await Promise.all(
      [0, 1, 2, 3].map((i) => boxOf(tiles(page).nth(i))),
    );
    expect(third.y).toBe(first.y);
    expect(fourth.y).toBeGreaterThan(first.y);
    expect(fourth.x).toBe(first.x);
    // Each word of a name, or its part up to a hyphen, stands on one line,
    // inside its tile.
    const broken = await page.locator('.role-tile-name').evaluateAll((names) =>
      names.flatMap((el) => {
        const tile = el.closest('.role-tile')!.getBoundingClientRect();
        const text = document
          .createTreeWalker(el, NodeFilter.SHOW_TEXT)
          .nextNode()!;
        return [...text.textContent!.matchAll(/[^\s-]+-?/g)]
          .filter(({ 0: word, index }) => {
            const range = document.createRange();
            range.setStart(text, index);
            range.setEnd(text, index + word.length);
            const lines = [...range.getClientRects()];
            return (
              lines.length !== 1 ||
              lines[0].left < tile.left ||
              lines[0].right > tile.right
            );
          })
          .map(({ 0: word }) => word);
      }),
    );
    expect(broken).toEqual([]);
    await expectNoSidewaysScroll(page);
  }
});

test('Rules tab in a game: the same tiles, filter and popup', async ({
  page,
}) => {
  await skipTutorials(page);
  await page.setViewportSize(PHONE);
  await openFixture(page, 'discussion');
  await openTab(page, 'Rules');
  await expectSides(page, 'horrors');
  const [first, second] = scriptSections('horrors').flatMap(
    ({ side: team, items }) => (team ? items.map(({ id }) => id) : []),
  );
  await page.locator(`#${first}`).click();
  await expect(popup(page)).toContainText('1 of 35');
  await popup(page).getByRole('button', { name: 'Next' }).click();
  await expect(popup(page)).toContainText('2 of 35');
  await popup(page).getByRole('button', { name: 'Close' }).click();
  await expect(page.locator(`#${second}`)).toBeFocused();
});

test('Standard rules omit Plus roles from both scripts, search, popups and links', async ({
  page,
}) => {
  await skipTutorials(page);
  await page.setViewportSize(PHONE);
  await openSizedFixture(page, 'discussion', { script: 'horrors', seats: 9 });
  await openTab(page, 'Rules');
  await expect(tiles(page)).toHaveCount(23);
  await expect(side(page, 'Plus')).toHaveCount(0);
  await expect(page.locator('.rules-reference')).not.toContainText(
    /Tracker|Mayor|Plus/,
  );
  await page.locator('#curse-vengeful').click();
  await expect(popup(page)).toBeVisible();
  await expect(popup(page)).not.toContainText(/Vigilante|Magistrate/);
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    window.location.hash = 'role-mayor';
  });
  const search = page
    .getByRole('searchbox', { name: 'Search the rules' })
    .filter({ visible: true });
  for (const role of ['Mayor', 'Prophet']) {
    await search.fill(role);
    await expect(tiles(page)).toHaveCount(0);
    await expect(
      page.getByText(`No matches for “${role}”.`).filter({ visible: true }),
    ).toBeVisible();
  }
  await search.fill('');
  await chooseScript(page, 'Divine Celestials');
  await expect(tiles(page)).toHaveCount(23);
  await expect(side(page, 'Plus')).toHaveCount(0);
  await expect(page.locator('#role-prophet')).toHaveCount(0);
});
