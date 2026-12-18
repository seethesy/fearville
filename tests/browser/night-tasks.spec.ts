// The night with the Night Rite off, at phone and desktop width.
// The `night-2-no-rite` fixture is Night 2 after a quiet Day 1: the
// Monster's kill is the first task, then the Succubus, Judge and Tracker.
// Seats are shuffled on every reset, so each test reads who holds a role
// from the Storyteller's night order.
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  DESKTOP,
  nightTaskPlayer,
  openFixture,
  PHONE,
  skipTutorials,
  viewAs,
  openTab,
} from './support';

/** The night order list on the Storyteller's Game tab. */
const nightOrder = (page: Page) =>
  page
    .getByRole('list')
    .filter({ has: page.getByRole('listitem').filter({ hasText: 'Monster' }) });

/** A night order entry, e.g. "02 Succubus · Player 3 Up next". */
const task = (page: Page, name: string) =>
  nightOrder(page).getByRole('listitem').filter({ hasText: name });

/**
 * A player in the private night prompt: a toggle button named
 * "<seat>. <name>", or a radio named by the player.
 */
const promptPlayer = (prompt: Locator, name: string) =>
  prompt
    .getByRole('button', { name: new RegExp(`^\\d+\\. ${name}$`) })
    .or(prompt.getByRole('radio', { name, exact: true }));

/** The Storyteller resolves the current Monster task with this victim. */
async function resolveMonster(page: Page, victim: string) {
  await page.getByRole('button', { name: /^Resolve Monster · / }).click();
  const dialog = page.getByRole('dialog', { name: /^Resolve Monster · / });
  const chosen = dialog.getByRole('radiogroup', { name: 'Chosen player' });
  await chosen.getByRole('radio', { name: victim, exact: true }).click();
  await dialog.getByRole('button', { name: /^Resolve Monster · / }).click();
  await expect(dialog).toBeHidden();
  await expect(task(page, 'Monster')).toContainText('Complete');
}

for (const [width, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(`at ${width} width`, () => {
    test.use({ viewport });

    test('a player confirms a night choice and the Storyteller rules on it', async ({
      page,
    }) => {
      await skipTutorials(page);
      await openFixture(page, 'night-2-no-rite');
      await expect(task(page, 'Monster')).toContainText('Up next');
      const monster = await nightTaskPlayer(page, 'Monster');
      const target = await nightTaskPlayer(page, 'Judge');

      // The Monster's private prompt opens by itself.
      await viewAs(page, monster);
      const prompt = page.getByRole('dialog', { name: 'Your night choice' });
      await expect(prompt).toContainText('Choose a player to kill tonight.');
      await expect(
        prompt.getByRole('button', { name: 'Confirm' }),
      ).toBeDisabled();
      await promptPlayer(prompt, target).click();
      await expect(prompt.getByRole('status')).toHaveText(
        'Ready. Confirm your choice below.',
      );
      await prompt.getByRole('button', { name: 'Confirm' }).click();
      await expect(prompt).toBeHidden();
      await expect(
        page.getByText(
          'Choice sent. The Storyteller will confirm your action.',
        ),
      ).toBeVisible();

      // The Storyteller sees the answer and confirms it.
      await viewAs(page, 'Storyteller');
      const notice = page
        .getByRole('status')
        .filter({ hasText: 'Ready for your confirmation.' });
      await expect(notice).toContainText(`${monster} selected ${target}.`);
      await notice.getByRole('button', { name: 'Review choice' }).click();
      const ruling = page.getByRole('dialog', {
        name: `Resolve Monster · ${monster}`,
      });
      await expect(
        ruling
          .getByRole('radiogroup', { name: 'Chosen player' })
          .getByRole('radio', { name: target, exact: true }),
      ).toHaveAttribute('aria-checked', 'true');
      await ruling
        .getByRole('button', { name: `Resolve Monster · ${monster}` })
        .click();
      await expect(ruling).toBeHidden();
      await expect(notice).toBeHidden();

      // On to the next task.
      await expect(task(page, 'Monster')).toContainText('Complete');
      await expect(task(page, 'Succubus')).toContainText('Up next');
      await expect(
        page.getByRole('button', { name: /^Resolve Succubus · / }),
      ).toBeVisible();
    });

    test('the Storyteller works through the night order, defers a task and undoes the last ruling', async ({
      page,
    }) => {
      await skipTutorials(page);
      await openFixture(page, 'night-2-no-rite');
      await expect(nightOrder(page).getByRole('listitem')).toHaveCount(4);
      await resolveMonster(page, await nightTaskPlayer(page, 'Judge'));

      // "Do this task later" moves the Succubus behind the other open tasks.
      await expect(task(page, 'Succubus')).toContainText('Up next');
      await page.getByRole('button', { name: 'Do this task later' }).click();
      await expect(task(page, 'Judge')).toContainText('Up next');
      const items = nightOrder(page).getByRole('listitem');
      await expect(items.last()).toContainText('Succubus');
      await expect(task(page, 'Succubus')).not.toContainText('Complete');

      // Skip the Judge: a ruling the Storyteller then takes back.
      await page
        .getByRole('button', { name: 'Skip this task entirely' })
        .click();
      await expect(task(page, 'Judge')).toContainText('Complete');
      await expect(task(page, 'Tracker')).toContainText('Up next');

      await openTab(page, 'Controls');
      await page.getByRole('button', { name: 'Undo last decision' }).click();
      await page
        .getByRole('alertdialog', { name: 'Undo last decision?' })
        .getByRole('button', { name: 'Undo', exact: true })
        .click();
      await openTab(page, 'Game');
      await expect(task(page, 'Judge')).toContainText('Up next');
      await expect(task(page, 'Judge')).not.toContainText('Complete');
      // Earlier rulings stand: the Monster is done, the Succubus still last.
      await expect(task(page, 'Monster')).toContainText('Complete');
      await expect(items.last()).toContainText('Succubus');
      await expect(
        page.getByRole('button', { name: /^Resolve Judge · / }),
      ).toBeVisible();
    });

    test('dawn makes the night’s deaths public', async ({ page }) => {
      await skipTutorials(page);
      await openFixture(page, 'night-2-no-rite');
      const victim = await nightTaskPlayer(page, 'Judge');
      const witness = await nightTaskPlayer(page, 'Tracker');
      await resolveMonster(page, victim);

      // Until dawn, players see no death. (The Tracker's own prompt is open.)
      await viewAs(page, witness);
      const prompt = page.getByRole('dialog', { name: 'Your night choice' });
      await prompt.getByRole('button', { name: 'Cancel' }).click();
      await expect(prompt).toBeHidden();
      // The banner's head count.
      await expect(page.locator('.phase-banner')).toContainText(
        '12 players · 12 alive',
      );
      await expect(page.getByRole('dialog', { name: /^Dawn/ })).toHaveCount(0);
      await viewAs(page, 'Storyteller');

      // Skip the rest of the night, then resolve the deaths.
      const skip = page.getByRole('button', {
        name: 'Skip this task entirely',
      });
      for (const name of ['Succubus', 'Judge', 'Tracker']) {
        await expect(task(page, name)).toContainText('Up next');
        await skip.click();
        await expect(task(page, name)).toContainText('Complete');
      }
      await page
        .getByRole('button', { name: 'Resolve Resolve night deaths' })
        .click();
      const deaths = page.getByRole('dialog', {
        name: 'Resolve Resolve night deaths',
      });
      await deaths
        .getByRole('button', { name: 'Resolve Resolve night deaths' })
        .click();
      await expect(deaths).toBeHidden();
      // The Monster's victim dies; the Storyteller picks the feared neighbor.
      await page
        .getByRole('button', { name: `Resolve death · ${victim}` })
        .click();
      const death = page.getByRole('dialog', {
        name: `Resolve death · ${victim}`,
      });
      await expect(
        death.getByRole('button', { name: 'Use suggested result (dies)' }),
      ).toHaveAttribute('aria-pressed', 'true');
      await death
        .getByRole('radiogroup', { name: /living neighbor feared/ })
        .getByRole('radio', { name: /^Player \d+$/ })
        .first()
        .click();
      await death
        .getByRole('button', { name: `Resolve death · ${victim}` })
        .click();
      await expect(death).toBeHidden();
      await expect(
        page.getByRole('heading', { name: 'The night is complete.' }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Announce dawn' }).click();

      // Dawn names the dead, for the Storyteller and every player.
      const dawn = page.getByRole('dialog', { name: 'Dawn · Night 2' });
      for (const who of ['Storyteller', witness]) {
        if (who !== 'Storyteller') await viewAs(page, who);
        await expect(dawn.getByRole('heading', { name: victim })).toBeVisible();
        await expect(dawn).toContainText('Died during the night.');
        await dawn
          .getByRole('button', { name: 'Continue to the town' })
          .click();
        await expect(dawn).toBeHidden();
        await expect(
          page.getByRole('heading', { level: 1, name: 'Discovery' }),
        ).toBeVisible();
        await expect(page.locator('.phase-banner')).toContainText('Day 2');
        await expect(page.locator('.phase-banner')).toContainText(
          '12 players · 11 alive',
        );
      }
    });
  });
