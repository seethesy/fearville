// Role ability cards on the acting player's own device: the night choice
// card shows the role's icon; after Confirm the chosen players, the
// ability's mark and "Sent to the Storyteller" take the picker's place, and
// the Storyteller's answer joins them once it is in the player's messages.
// The entrance plays once (a reload shows it still); under Reduce motion
// nothing moves; only transform and opacity animate. A masked card has no
// role and no mark, and a role with no card shows its mark still on the
// character reveal.
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  closeNightPopups,
  expectNoSidewaysScroll,
  nightTaskPlayer,
  openFixture,
  patchViews,
  skipTutorials,
  viewAs,
} from './support';

const tonight = (page: Page) => page.getByRole('region', { name: 'Tonight' });
const sentCard = (page: Page) => tonight(page).locator('.ability-sent');

/** The table refetches its view when its page is shown again. */
const refetch = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new Event('pageshow')));

/** Turn the animations back on (the suite starts with them off). */
const motionOn = (page: Page) =>
  page.addInitScript(() => window.localStorage.removeItem('fearville-motion'));

/** Night 2 with the Night Rite off, seen as the Monster. */
async function openMonster(page: Page) {
  await skipTutorials(page);
  await closeNightPopups(page);
  await openFixture(page, 'night-2-no-rite');
  const monster = await nightTaskPlayer(page, 'Monster');
  await viewAs(page, monster);
  await expect(tonight(page)).toContainText('Choose a player to kill tonight.');
  return monster;
}

/** Choose a player other than the Monster and confirm; returns their name. */
async function confirmChoice(page: Page, monster: string) {
  const choose = tonight(page).getByRole('radiogroup', {
    name: 'Choose a player',
  });
  const open = choose.getByRole('radio', { disabled: false });
  await expect(open.first()).toBeVisible();
  const name = (
    await open.evaluateAll((els) =>
      els.map((el) => el.getAttribute('aria-label')!),
    )
  ).find((n) => n !== monster)!;
  await choose.getByRole('radio', { name, exact: true }).click();
  await tonight(page)
    .getByRole('button', { name: `Confirm ${name}` })
    .click();
  return name;
}

/** Every CSS property animated on the page right now. */
const animatedProperties = (page: Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .flatMap(
        (a) =>
          (a.effect as KeyframeEffect | null)
            ?.getKeyframes()
            .flatMap((k) =>
              Object.keys(k).filter(
                (p) =>
                  !['offset', 'computedOffset', 'easing', 'composite'].includes(
                    p,
                  ),
              ),
            ) ?? [],
      ),
  );

/** Animations running inside the Tonight card. */
const cardAnimations = (page: Page) =>
  tonight(page).evaluate(
    (card) =>
      document
        .getAnimations()
        .filter((a) =>
          card.contains(
            ((a.effect as KeyframeEffect | null)?.target as Node) ?? null,
          ),
        ).length,
  );

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(`at ${label} width`, () => {
    test.use({ viewport });

    test('after Confirm the chosen player, the mark and the sent line replace the picker, once', async ({
      page,
    }) => {
      await motionOn(page);
      const monster = await openMonster(page);
      // The role's icon sits beside the title, named for assistive technology.
      await expect(tonight(page).locator('.choice-role')).toContainText(
        'Monster',
      );
      const name = await confirmChoice(page, monster);
      await expect(sentCard(page)).toHaveAttribute('data-play', 'true');
      // Only transform and opacity move while it plays.
      const moved = new Set(await animatedProperties(page));
      for (const prop of moved)
        expect(['opacity', 'transform']).toContain(prop);
      await expect(
        tonight(page).getByRole('list', { name: 'Your choice' }),
      ).toContainText(name);
      // The Monster's kill is a harm: three strokes, then the portrait dims.
      await expect(
        sentCard(page).locator(
          '.ability-mark[data-kind="harm"] .mark-strokes i',
        ),
      ).toHaveCount(3);
      await expect(tonight(page).locator('output')).toHaveText(
        'Sent to the Storyteller',
      );
      await expect(
        tonight(page).getByRole('radiogroup', { name: 'Choose a player' }),
      ).toHaveCount(0);
      // No team colour anywhere on the card.
      await expect(
        tonight(page).locator('[data-tone="good"], [data-tone="evil"]'),
      ).toHaveCount(0);
      await expectNoSidewaysScroll(page);
      // The entrance ends (2.2 s at most) and leaves the card still.
      await expect(sentCard(page)).not.toHaveAttribute('data-play', {
        timeout: 4000,
      });

      // A reload shows the sent card without playing it again.
      await page.reload();
      // The Sandbox opens on the Storyteller's view: back to the Monster.
      await viewAs(page, monster);
      await expect(sentCard(page)).toBeVisible();
      await expect(sentCard(page)).not.toHaveAttribute('data-play');
      expect(await cardAnimations(page)).toBe(0);
      // Change choice opens the picker again while the choice is open.
      await tonight(page)
        .getByRole('button', { name: 'Change choice' })
        .click();
      await expect(
        tonight(page)
          .getByRole('radiogroup', { name: 'Choose a player' })
          .getByRole('radio', { name, exact: true }),
      ).toHaveAttribute('aria-checked', 'true');
    });

    test('under Reduce motion the sent card shows at once with the mark drawn still', async ({
      page,
    }) => {
      await motionOn(page);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const monster = await openMonster(page);
      await confirmChoice(page, monster);
      await expect(sentCard(page)).toBeVisible();
      await expect(sentCard(page)).not.toHaveAttribute('data-play');
      await expect(sentCard(page).locator('.ability-mark')).toBeVisible();
      expect(await cardAnimations(page)).toBe(0);
    });

    test('the Storyteller’s answer joins the card only once it is in the player’s messages', async ({
      page,
    }) => {
      let answered = false;
      await patchViews(page, (view) => {
        const choice = view.nightChoice as { task: string } | null;
        if (!answered || !choice) return;
        (view.messages as unknown[]).push({
          id: 'answer-1',
          from: 'host',
          to: view.me,
          text: 'You chose well.',
          at: Date.now(),
          kind: 'info',
          answers: `${Number(view.gameStartedAt ?? 0)}:${Number(view.night)}:${choice.task}`,
        });
      });
      const monster = await openMonster(page);
      await confirmChoice(page, monster);
      await expect(sentCard(page)).toBeVisible();
      await expect(tonight(page)).not.toContainText('The Storyteller answers');
      answered = true;
      await refetch(page);
      const answer = tonight(page).getByRole('region', {
        name: 'The Storyteller answers',
      });
      await expect(answer).toContainText('You chose well.');
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    });

    test('a card follows the role the view gives it: a believed role’s icon and mark, none when masked', async ({
      page,
    }) => {
      let as: { task: string; kind: string | null } | null = null;
      // Whole views only: a late socket delta would put the real task back.
      await patchViews(
        page,
        (view) => {
          const choice = view.nightChoice as Record<string, unknown> | null;
          if (as && choice) Object.assign(choice, as);
        },
        { dropDeltas: true },
      );
      const monster = await openMonster(page);
      await confirmChoice(page, monster);
      await expect(sentCard(page)).toBeVisible();
      // A Drunk who believes they are the Detective.
      as = { task: 'detective:x', kind: 'learn' };
      await refetch(page);
      await expect(tonight(page).locator('.choice-role')).toContainText(
        'Detective',
      );
      await expect(
        sentCard(page).locator('.ability-mark[data-kind="learn"]'),
      ).toBeAttached();
      // An Amnesiac: no role name, icon or mark.
      as = { task: 'choice', kind: null };
      await refetch(page);
      await expect(sentCard(page)).toBeVisible();
      await expect(tonight(page).locator('.choice-role')).toHaveCount(0);
      await expect(tonight(page).locator('.ability-mark')).toHaveCount(0);
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    });

    test('a role with no card shows its mark still on the character reveal', async ({
      page,
    }) => {
      let id = 'pastor';
      await patchViews(page, (view) => {
        const character = view.character as { id: string } | null;
        if (character) character.id = id;
      });
      await openMonster(page);
      await page.getByRole('button', { name: 'Reveal my character' }).click();
      const reveal = page.getByRole('dialog', { name: 'Your character' });
      await expect(
        reveal.locator('.role-reveal-icon .ability-mark[data-kind="passive"]'),
      ).toBeVisible();
      await reveal.getByRole('button', { name: 'Hide character' }).click();
      await expect(reveal).toBeHidden();
      // A role with a night choice card shows none there.
      id = 'monster';
      await refetch(page);
      await page.getByRole('button', { name: 'Reveal my character' }).click();
      await expect(reveal.locator('.role-reveal-icon')).toBeVisible();
      await expect(reveal.locator('.ability-mark')).toHaveCount(0);
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    });
  });
