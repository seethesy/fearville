// The rules reference at phone and desktop width: the shop signs that choose a
// script, the cards that open in full, links to one entry, the search, the
// section index (a panel beside the content on desktop, a "Sections" sheet on
// phones) and the floating buttons, which never cover the bottom navigation or
// the end of the page.
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  boxOf,
  closeNightPopups,
  expectNoSidewaysScroll,
  openFixture,
  openTab,
  overlaps,
  skipTutorials,
  viewAs,
} from './support';

const SIZES = [
  [PHONE, true],
  [DESKTOP, false],
] as const;
const HORRORS = 'Horrors of Fearville';
const CELESTIALS = 'Divine Celestials';
const SOON = 'Harboured Secrets';
const sign = (page: Page, name: string) => page.getByRole('radio', { name });
const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });

/** The index and search: the side panel, or the sheet the phone opens. */
async function openIndex(page: Page, phone: boolean) {
  if (!phone)
    return page.getByRole('complementary', { name: 'Find in the rules' });
  await button(page, 'Sections').click();
  const sheet = page.getByRole('dialog', { name: 'Sections' });
  await expect(sheet).toBeVisible();
  return sheet;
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
      overlaps(await boxOf(button(page, name)), other),
      `${name} covers ${what}`,
    ).toBe(false);
}

test('Rules: a shop sign chooses the script, and a reload keeps it', async ({
  page,
}) => {
  await skipTutorials(page);
  for (const [size] of SIZES) {
    await page.setViewportSize(size);
    await page.goto('/rules');
    await sign(page, HORRORS).click();
    await expect(sign(page, HORRORS)).toBeChecked();
    await expect(
      page.getByRole('radiogroup', { name: 'Script' }).getByRole('radio'),
    ).toHaveText([HORRORS, CELESTIALS, SOON]);
    const mayor = page.locator('#role-mayor');
    const prophet = page.locator('#role-prophet');
    await expect(mayor).toHaveCount(1);

    await sign(page, CELESTIALS).click();
    await expect(sign(page, CELESTIALS)).toBeChecked();
    for (const _ of ['at once', 'after a reload']) {
      await expect(prophet).toHaveCount(1);
      await expect(mayor).toHaveCount(0);
      await expect(page.locator('#dc-curse-drunk')).toHaveCount(1);
      await expect(page.locator('#curse-drunk')).toHaveCount(0);
      await page.reload();
      await expect(sign(page, CELESTIALS)).toBeChecked();
    }
    await expectNoSidewaysScroll(page);
  }
});

test('Rules: the sign of the script on its way shows its roles, and a reload forgets it', async ({
  page,
}) => {
  await skipTutorials(page);
  for (const size of [{ width: 320, height: 640 }, DESKTOP]) {
    await page.setViewportSize(size);
    await page.goto('/rules');
    await sign(page, CELESTIALS).click();
    await sign(page, SOON).click();
    await expect(sign(page, SOON)).toBeChecked();
    // Its 18 roles, and its curse after the five that can be placed.
    await expect(page.locator('.role-tile.is-soon')).toHaveCount(19);
    await expect(page.locator('button.role-tile')).toHaveCount(5);
    await expectNoSidewaysScroll(page);
    const beam = await boxOf(page.locator('.shop-signs'));
    for (const name of [HORRORS, CELESTIALS, SOON]) {
      const { x, width } = await boxOf(sign(page, name));
      expect(x, name).toBeGreaterThanOrEqual(beam.x - 1);
      expect(x + width, name).toBeLessThanOrEqual(beam.x + beam.width + 1);
    }
    await page.reload();
    await expect(sign(page, CELESTIALS)).toBeChecked();
  }
});

test('Rules: the cards start closed and open in full, by tap or key', async ({
  page,
}) => {
  await skipTutorials(page);
  await page.setViewportSize(PHONE);
  await page.goto('/rules');
  for (const name of ['How to Play', 'Glossary']) {
    const card = page.getByRole('region', { name });
    const heading = card.getByRole('heading', { level: 2 });
    const open = heading.getByRole('button');
    const parts = card.getByRole('heading', { level: 3 }).getByRole('button');
    await expect(open).toHaveAttribute('aria-expanded', 'false');
    await expect(parts).toHaveCount(0);
    await open.focus();
    await page.keyboard.press('Enter');
    await expect(open).toHaveAttribute('aria-expanded', 'true');
    const count = await parts.count();
    expect(count).toBeGreaterThan(3);
    for (const part of await parts.all())
      await expect(part).toHaveAttribute('aria-expanded', 'true');

    // One part closes alone.
    const first = card.getByRole('article').first();
    await expect(first.getByRole('paragraph').first()).toBeVisible();
    await parts.first().focus();
    await page.keyboard.press('Space');
    await expect(parts.first()).toHaveAttribute('aria-expanded', 'false');
    await expect(first.getByRole('paragraph')).toHaveCount(0);
    for (const part of (await parts.all()).slice(1))
      await expect(part).toHaveAttribute('aria-expanded', 'true');

    // Closed and opened again, the card shows all of itself.
    await open.click();
    await expect(parts).toHaveCount(0);
    await open.click();
    await expect(parts.first()).toHaveAttribute('aria-expanded', 'true');
  }

  // The signs are one Tab stop; arrows move and Enter chooses.
  await sign(page, HORRORS).focus();
  await page.keyboard.press('ArrowRight');
  await expect(sign(page, CELESTIALS)).toBeFocused();
  await expect(sign(page, HORRORS)).toBeChecked();
  await page.keyboard.press('Enter');
  await expect(sign(page, CELESTIALS)).toBeChecked();
});

test('Rules: a link to one entry opens what it points into', async ({
  page,
}) => {
  await skipTutorials(page);
  await page.setViewportSize(PHONE);
  for (const [hash, script, name] of [
    ['role-mayor', HORRORS, 'Mayor Plus'],
    ['curse-drunk', HORRORS, 'Drunk'],
    ['role-prophet', CELESTIALS, 'Prophet Plus'],
    ['dc-curse-drunk', CELESTIALS, 'Drunk'],
    ['glossary-fear', CELESTIALS],
    ['rule-death', CELESTIALS],
  ]) {
    await page.goto('about:blank');
    await page.goto(`/rules#${hash}`);
    const target = page.locator(`#${hash}`);
    await expect(target).toBeInViewport();
    // A role or curse opens in its popup, which closes onto its tile.
    if (name) {
      const popup = page.getByRole('dialog', { name, exact: true });
      await expect(popup).toBeVisible();
      await popup.getByRole('button', { name: 'Close' }).click();
      await expect(popup).toHaveCount(0);
      await expect(target).toBeFocused();
    }
    await expect(sign(page, script!)).toBeChecked();
  }
  // On the page already open, a part someone closed opens again.
  const fear = button(page, 'Fear');
  await button(page, 'Glossary').click();
  await fear.click();
  await expect(fear).toHaveAttribute('aria-expanded', 'false');
  await page.evaluate(() => {
    window.location.hash = 'glossary-fear';
  });
  await expect(fear).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#glossary-fear')).toBeInViewport();
});

test('Rules: search opens what it finds, and clearing it puts the cards back', async ({
  page,
}) => {
  await skipTutorials(page);
  for (const [size] of SIZES) {
    await page.setViewportSize(size);
    await page.goto('/rules');
    await sign(page, HORRORS).click();
    // One card open with a part closed; the rest closed.
    await button(page, 'How to Play').click();
    await button(page, 'Day and night').click();
    const states = () =>
      page
        .locator('.rules-card :is(h2, h3) > button')
        .evaluateAll((els) =>
          els.map((el) => `${el.id} ${el.getAttribute('aria-expanded')}`),
        );
    const before = await states();

    const search = page
      .getByRole('searchbox', { name: 'Search the rules' })
      .filter({ visible: true });
    await search.fill('feared');
    await expect(
      page.getByText(/^\d+ matches$/).filter({ visible: true }),
    ).toHaveCount(1);
    await expect(page.locator('#glossary-fear')).toBeVisible();
    await expect(
      page.locator('#glossary-fear').getByRole('paragraph').first(),
    ).toBeVisible();
    await expect(page.locator('#rule-fair')).toBeHidden();
    await expect(page.getByRole('region', { name: 'Role counts' })).toHaveCount(
      0,
    );
    // The other script says how many it has.
    await page
      .getByRole('button', { name: /^Divine Celestials · \d+$/ })
      .click();
    await expect(sign(page, CELESTIALS)).toBeChecked();
    await expect(search).toHaveValue('feared');
    await sign(page, HORRORS).click();

    await search.fill('xylophone');
    await expect(
      page.getByText('No matches for “xylophone”.').filter({ visible: true }),
    ).toHaveCount(1);
    await expect(
      page.locator('.rules-card').filter({ visible: true }),
    ).toHaveCount(0);
    await button(page, 'Clear search').click();
    await expect(search).toHaveValue('');
    expect(await states()).toEqual(before);
    await expectNoSidewaysScroll(page);
  }
});

test('Rules: the index jumps to a section and the floating buttons stay clear', async ({
  page,
}) => {
  await skipTutorials(page);
  for (const [size, phone] of SIZES) {
    await page.setViewportSize(size);
    await page.goto('/rules');
    // Phones get the Sections button; desktop gets the side panel.
    await expect(button(page, 'Sections')).toHaveCount(phone ? 1 : 0);
    await expect(
      page.getByRole('complementary', { name: 'Find in the rules' }),
    ).toHaveCount(phone ? 0 : 1);

    // Every index entry is a comfortable target; one jumps to its section.
    const index = await openIndex(page, phone);
    const links = index
      .getByRole('navigation', { name: 'Sections' })
      .getByRole('link');
    await expect(links.last()).toHaveText('Curses');
    expect(await links.count()).toBeGreaterThan(5);
    for (const height of await links.evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect().height),
    ))
      expect(height).toBeGreaterThanOrEqual(44);
    await index.getByRole('link', { name: 'Glossary', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Sections' })).toHaveCount(0);
    const glossary = button(page, 'Glossary');
    await expect(glossary).toBeInViewport();
    await expect(glossary).toBeFocused();
    await expect(glossary).toHaveAttribute('aria-expanded', 'true');
    if (!phone)
      await expect(
        index.getByRole('link', { name: 'Glossary', exact: true }),
      ).toHaveAttribute('aria-current', 'true');

    // The floating buttons stay clear of the phone's bottom navigation.
    if (phone)
      await expectFloatingClear(
        page,
        await boxOf(page.getByRole('navigation', { name: 'Main navigation' })),
        'the bottom navigation',
      );

    // Down to the end, where nothing floating covers the last tile, and back.
    await button(page, 'Jump to bottom').click();
    const last = page.locator('.role-tile').last();
    await expect(last).toBeInViewport();
    await expectFloatingClear(page, await boxOf(last), 'the last tile');
    await button(page, 'Back to top').click();
    await expect(sign(page, HORRORS)).toBeInViewport();
    await expectNoSidewaysScroll(page);
  }
});

test('Rules tab in a game: it starts on the table’s script under its own title, and the floating buttons sit above the bar', async ({
  page,
}) => {
  await skipTutorials(page);
  await closeNightPopups(page);
  // A script chosen on the public page does not follow into the table.
  await page.goto('/rules');
  await sign(page, CELESTIALS).click();
  await page.setViewportSize(PHONE);
  await openFixture(page, 'discussion');
  // The shell's bar: the Storyteller's (Rules is under More),
  // then a player's.
  const bar = page.locator('.shell-nav');
  for (const seat of ['Storyteller', 'Player 2']) {
    if (seat !== 'Storyteller') {
      await page.evaluate(() => window.scrollTo(0, 0));
      await viewAs(page, seat);
    }
    await openTab(page, 'Rules');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Rules', exact: true }),
    ).toBeVisible();
    await expect(sign(page, HORRORS)).toBeChecked();
    await sign(page, CELESTIALS).click();
    await expect(page.locator('#role-prophet')).toHaveCount(1);
    await sign(page, SOON).click();
    await expect(page.locator('.role-tile.is-soon')).toHaveCount(19);
    await sign(page, HORRORS).click();
    await button(page, 'Advanced Rules').scrollIntoViewIfNeeded();
    await expect(button(page, 'Sections')).toBeVisible();
    await expectFloatingClear(page, await boxOf(bar), `${seat}’s tab bar`);
    expect(
      overlaps(await boxOf(button(page, 'Sections')), await boxOf(bar)),
      `Sections covers ${seat}’s tab bar`,
    ).toBe(false);

    await button(page, 'Jump to bottom').click();
    const last = page.locator('.role-tile').last();
    await expect(last).toBeInViewport();
    await expectFloatingClear(page, await boxOf(bar), `${seat}’s tab bar`);
    await expectFloatingClear(page, await boxOf(last), 'the last tile');
    expect(
      overlaps(await boxOf(last), await boxOf(bar)),
      `${seat}’s tab bar covers the last tile`,
    ).toBe(false);
  }
});
