// Moving around the rules reference at phone and desktop width: collapsible
// sections, search, the section index (a panel beside the content on
// desktop, a "Sections" sheet on phones) and the floating top and bottom
// buttons, which never cover the bottom navigation or the end of the page.
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  boxOf,
  closeNightPopups,
  expectNoSidewaysScroll,
  openFixture,
  overlaps,
  skipTutorials,
  viewAs,
} from './support';

/** The index and search: the side panel, or the sheet the phone opens. */
async function openIndex(page: Page, phone: boolean) {
  if (!phone)
    return page.getByRole('complementary', { name: 'Find in the rules' });
  await page.getByRole('button', { name: 'Sections', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Sections' });
  await expect(sheet).toBeVisible();
  return sheet;
}

async function closeIndex(page: Page, phone: boolean) {
  if (!phone) return;
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Sections' })).toBeHidden();
}

const floating = ['Back to top', 'Jump to bottom'];

/** No floating button overlaps the given box. */
async function expectFloatingClear(
  page: Page,
  other: Awaited<ReturnType<typeof boxOf>>,
  what: string,
) {
  for (const name of floating)
    expect(
      overlaps(
        await boxOf(page.getByRole('button', { name, exact: true })),
        other,
      ),
      `${name} covers ${what}`,
    ).toBe(false);
}

test('Rules: sections collapse, search filters and the index jumps', async ({
  page,
}) => {
  await skipTutorials(page);
  const tab = (name: string) =>
    page
      .getByRole('group', { name: 'Rules and scripts' })
      .getByRole('button', { name, exact: true });
  for (const [size, phone] of [
    [PHONE, true],
    [DESKTOP, false],
  ] as const) {
    await page.setViewportSize(size);
    await page.goto('/rules');
    await tab('Horrors of Fearville').click();
    // Phones get the Sections button; desktop gets the side panel.
    await expect(
      page.getByRole('button', { name: 'Sections', exact: true }),
    ).toHaveCount(phone ? 1 : 0);
    await expect(
      page.getByRole('complementary', { name: 'Find in the rules' }),
    ).toHaveCount(phone ? 0 : 1);

    // A section collapses and expands from its heading, by tap or key.
    const villagers = page.getByRole('button', {
      name: 'Villagers · Good',
      exact: true,
    });
    await expect(villagers).toHaveAttribute('aria-expanded', 'true');
    await villagers.click();
    await expect(villagers).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#role-mayor')).toBeHidden();
    await villagers.focus();
    await page.keyboard.press('Enter');
    await expect(villagers).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#role-mayor')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(villagers).toHaveAttribute('aria-expanded', 'false');

    // Searching for a role in a collapsed section opens it and hides the
    // cards and sections that don't match.
    let index = await openIndex(page, phone);
    const search = index.getByRole('searchbox', { name: 'Search the rules' });
    await search.fill('mayor');
    await expect(index.getByText(/^\d+ match(es)?$/)).toBeVisible();
    await closeIndex(page, phone);
    await expect(villagers).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#role-mayor')).toBeVisible();
    await expect(page.locator('#role-doctor')).toBeHidden();
    await expect(page.getByRole('region', { name: 'Role counts' })).toHaveCount(
      0,
    );
    if (phone)
      await expect(page.getByText(/match(es)? for “mayor”/)).toBeVisible();
    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(page.locator('#role-doctor')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Role counts' })).toHaveCount(
      1,
    );

    // A query with no match says so and clears with one tap.
    index = await openIndex(page, phone);
    await index
      .getByRole('searchbox', { name: 'Search the rules' })
      .fill('xylophone');
    await expect(index.getByText('No matches for “xylophone”.')).toBeVisible();
    await index.getByRole('button', { name: 'Clear search' }).click();
    await expect(
      index.getByRole('searchbox', { name: 'Search the rules' }),
    ).toHaveValue('');

    // Every index entry is a comfortable target; one jumps to its section.
    const links = index
      .getByRole('navigation', { name: 'Sections' })
      .getByRole('link');
    expect(await links.count()).toBeGreaterThan(5);
    for (const height of await links.evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect().height),
    ))
      expect(height).toBeGreaterThanOrEqual(44);
    await index.getByRole('link', { name: 'Curses', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Sections' })).toHaveCount(0);
    const curses = page.getByRole('button', { name: 'Curses', exact: true });
    await expect(curses).toBeInViewport();
    await expect(curses).toBeFocused();
    if (!phone)
      await expect(
        index.getByRole('link', { name: 'Curses', exact: true }),
      ).toHaveAttribute('aria-current', 'true');

    // The floating buttons stay clear of the phone's bottom navigation.
    if (phone)
      await expectFloatingClear(
        page,
        await boxOf(page.getByRole('navigation', { name: 'Main navigation' })),
        'the bottom navigation',
      );

    // Down to the end, where nothing floating covers the last card, and back.
    await page.getByRole('button', { name: 'Jump to bottom' }).click();
    const last = page.locator('.rules-main article').last();
    await expect(last).toBeInViewport();
    await expectFloatingClear(page, await boxOf(last), 'the last card');
    await page.getByRole('button', { name: 'Back to top' }).click();
    await expect(tab('Horrors of Fearville')).toBeInViewport();

    // On the Rules tab a word from a glossary definition finds its term.
    await tab('Rules').click();
    index = await openIndex(page, phone);
    await index
      .getByRole('searchbox', { name: 'Search the rules' })
      .fill('feared');
    await closeIndex(page, phone);
    await expect(page.locator('#glossary-fear')).toBeVisible();
    await page.getByRole('button', { name: 'Clear search' }).click();

    // A link to a glossary term inside a collapsed section opens it.
    const glossary = page.getByRole('button', {
      name: 'Glossary',
      exact: true,
    });
    await glossary.click();
    await expect(glossary).toHaveAttribute('aria-expanded', 'false');
    await page.evaluate(() => {
      window.location.hash = 'glossary-fear';
    });
    await expect(glossary).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#glossary-fear')).toBeInViewport();
    await expectNoSidewaysScroll(page);
  }
});

test('Rules tab in a game: the floating buttons sit above the tab bar', async ({
  page,
}) => {
  await skipTutorials(page);
  await closeNightPopups(page);
  await page.setViewportSize(PHONE);
  await openFixture(page, 'discussion');
  const bar = page.getByRole('tablist', { name: 'Game navigation' });
  // The Storyteller's tab bar, then a player's floating one.
  for (const seat of ['Storyteller', 'Player 2']) {
    if (seat !== 'Storyteller') {
      await page.evaluate(() => window.scrollTo(0, 0));
      await viewAs(page, seat);
    }
    await bar.getByRole('tab', { name: 'Rules & roles' }).click();
    const villagers = page.getByRole('region', { name: 'Villagers · Good' });
    await villagers.scrollIntoViewIfNeeded();
    await expect(
      page.getByRole('button', { name: 'Sections', exact: true }),
    ).toBeVisible();
    await expectFloatingClear(page, await boxOf(bar), `${seat}’s tab bar`);
    expect(
      overlaps(
        await boxOf(
          page.getByRole('button', { name: 'Sections', exact: true }),
        ),
        await boxOf(bar),
      ),
      `Sections covers ${seat}’s tab bar`,
    ).toBe(false);

    await page.getByRole('button', { name: 'Jump to bottom' }).click();
    const last = page.locator('.rules-main article').last();
    await expect(last).toBeInViewport();
    await expectFloatingClear(page, await boxOf(bar), `${seat}’s tab bar`);
    await expectFloatingClear(page, await boxOf(last), 'the last card');
    expect(
      overlaps(await boxOf(last), await boxOf(bar)),
      `${seat}’s tab bar covers the last card`,
    ).toBe(false);
  }
});
