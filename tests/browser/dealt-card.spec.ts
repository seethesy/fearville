// The character card dealt face down on the first night: it waits for the
// player's tap, and until then nothing on the page names their role. The
// small card in the top bar opens it on every page of the table, and a
// changed role deals it face down again.
import { expect, test, type Page } from '@playwright/test';
import { ALL_ROLES } from '../../lib/game/types.ts';
import {
  expectNoSidewaysScroll,
  nightTaskPlayer,
  openFixture,
  openTab,
  patchViews,
  skipTutorials,
  viewAs,
} from './support';

const dealt = (page: Page) =>
  page.getByRole('dialog', { name: 'Your card, face down' });
const card = (page: Page) =>
  page.getByRole('dialog', { name: 'Your character' });
const small = (page: Page) =>
  page.getByRole('button', { name: 'Reveal my character' });
const back = (page: Page) =>
  page.getByRole('button', { name: 'Turn your card over' });
const hide = (page: Page) =>
  page.getByRole('button', { name: 'Hide character' });

/** Every role the page names, in the words or the spoken names on screen.
 * Hidden tabs do not count: Messages keeps what the Storyteller wrote. */
async function namedRoles(page: Page) {
  const words = await page.evaluate(() => {
    const shell = document.querySelector<HTMLElement>('.table-shell')!;
    const spoken = [...shell.querySelectorAll('[aria-label],[alt],[title]')]
      .filter((el) => el.checkVisibility())
      .flatMap((el) =>
        ['aria-label', 'alt', 'title'].map((a) => el.getAttribute(a) ?? ''),
      );
    return [shell.innerText, ...spoken].join('\n');
  });
  return ALL_ROLES.map((r) => r.name).filter((name) =>
    new RegExp(`\\b${name}\\b`, 'i').test(words),
  );
}

test.use({ viewport: { width: 320, height: 600 } });

test('the card lies face down until the tap, then stays turned after a reload', async ({
  page,
}) => {
  await skipTutorials(page);
  await openFixture(page, 'night-1');
  const chooser = await nightTaskPlayer(page, 'Judge');
  await viewAs(page, chooser);
  await expect(dealt(page)).toBeVisible();
  await expect(back(page)).toBeFocused();
  await expect(card(page)).toHaveCount(0);
  expect(await namedRoles(page)).toEqual([]);
  await expect(page.locator('.choice-role')).toHaveCount(0);

  // Put away unseen, the night choice under it is one tap away, still
  // without the role's name.
  await page.getByRole('button', { name: 'Not now' }).click();
  await expect(dealt(page)).toHaveCount(0);
  await expect(small(page)).toBeFocused();
  await expect(
    page.getByRole('heading', { name: 'Your night choice' }),
  ).toBeVisible();
  expect(await namedRoles(page)).toEqual([]);

  // A reload deals it again; the tap turns it.
  await page.reload();
  await viewAs(page, chooser);
  await back(page).click();
  await expect(card(page).getByRole('heading', { level: 2 })).toHaveText(
    'Judge',
  );
  await expect(card(page).getByText(/^\w+ team$/)).toBeVisible();
  await hide(page).click();
  await expect(page.locator('.choice-role')).toBeVisible();
  await page.reload();
  await viewAs(page, chooser);
  await expect(page.locator('.choice-role')).toBeVisible();
  await expect(dealt(page)).toHaveCount(0);
});

test('the small card opens and closes the card on every page of the table', async ({
  page,
}) => {
  await skipTutorials(page);
  await openFixture(page, 'discovery');
  await viewAs(page, 'Player 3');
  for (const tab of ['Game', 'Notes', 'Messages', 'Rules']) {
    await openTab(page, tab);
    await small(page).click();
    await expect(hide(page)).toBeFocused();
    await hide(page).click();
    await expect(card(page)).toHaveCount(0);
    await expect(small(page)).toBeFocused();
  }
});

test('a changed role deals the card face down once, with the new role behind it', async ({
  page,
}) => {
  let change: Record<string, unknown> | null = null;
  await patchViews(page, (view) => {
    if (change && view.character)
      Object.assign(view.character as object, change);
  });
  await skipTutorials(page);
  await openFixture(page, 'discovery');
  await viewAs(page, 'Player 3');
  await small(page).click();
  await hide(page).click();
  await expect(card(page)).toHaveCount(0);

  const longest = ALL_ROLES.toSorted(
    (a, b) => b.description.length - a.description.length,
  )[0];
  change = {
    id: longest.id,
    name: longest.name,
    description: longest.description,
    told: ['Your target is Player 5.'],
  };
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  await expect(dealt(page)).toBeVisible();
  expect(await page.locator('.role-reveal').textContent()).not.toContain(
    longest.name,
  );
  await back(page).click();
  const face = card(page);
  await expect(face.getByRole('heading', { level: 2 })).toHaveText(
    longest.name,
  );
  // The longest ability scrolls inside the card, with Hide in view.
  await expect(hide(page)).toBeInViewport({ ratio: 1 });
  await face.getByText('Your target is Player 5.').scrollIntoViewIfNeeded();
  await expect(face.getByText('Your target is Player 5.')).toBeInViewport();
  await expect(hide(page)).toBeInViewport({ ratio: 1 });
  await expectNoSidewaysScroll(page);
  await hide(page).click();
  await expect(card(page)).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  await expect(dealt(page)).toHaveCount(0);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
