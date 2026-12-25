// The Storyteller's night order with the Night Rite off, at phone and desktop
// width. The `night-2-no-rite` fixture is Night 2 after a quiet Day 1: the
// Monster's kill is the first task, then the Succubus, Judge and Tracker.
// Seats are shuffled on every reset, so each test reads who holds a role
// from the Storyteller's night order.
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  DESKTOP,
  expectAccessible,
  nightTaskPlayer,
  onPhone,
  openFixture,
  PHONE,
  skipTutorials,
  viewAs,
  openTab,
} from './support';

/** Tonight's order on the Storyteller's Game tab: a timeline of tasks. */
const nightOrder = (page: Page) =>
  page.getByRole('list', { name: 'Tonight’s order' });

/** A task in the order, e.g. "Succubus · Player 3". */
const task = (page: Page, name: string) =>
  nightOrder(page).locator(':scope > li').filter({ hasText: name });

/** The current step: the task in hand, who it concerns and its actions. */
const current = (page: Page) =>
  nightOrder(page).locator(':scope > li[aria-current="step"]');

/** The tasks in the order, top to bottom, without their players. */
const orderNames = (page: Page) =>
  nightOrder(page)
    .locator(':scope > li')
    .evaluateAll((items) =>
      items.map(
        (li) =>
          (li.querySelector('.night-name, h3')?.textContent ?? '').split(
            ' · ',
          )[0],
      ),
    );

/**
 * A player in the private night prompt: a toggle button named
 * "<seat>. <name>", or a radio named by the player.
 */
const promptPlayer = (prompt: Locator, name: string) =>
  prompt
    .getByRole('button', { name: new RegExp(`^\\d+\\. ${name}$`) })
    .or(prompt.getByRole('radio', { name, exact: true }));

/** Open the current task; its dialog is named Resolve <task>. */
async function openTask(page: Page, name: string) {
  await expect(current(page)).toContainText(name);
  await current(page).getByRole('button', { name: 'Open task' }).click();
  const dialog = page.getByRole('dialog', {
    name: new RegExp(`^Resolve ${name}`),
  });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** The Storyteller resolves the current Monster task with this victim. */
async function resolveMonster(page: Page, victim: string) {
  const dialog = await openTask(page, 'Monster');
  const chosen = dialog.getByRole('radiogroup', { name: 'Chosen player' });
  await chosen.getByRole('radio', { name: victim, exact: true }).click();
  await dialog.getByRole('button', { name: /^Resolve Monster · / }).click();
  await expect(dialog).toBeHidden();
  await expect(task(page, 'Monster')).toContainText('Done');
}

/** Skip the current task from inside it, through the confirmation. */
async function skipTask(page: Page, name: string) {
  const dialog = await openTask(page, name);
  await dialog.getByRole('button', { name: 'Skip this task entirely' }).click();
  const confirm = page.getByRole('alertdialog', {
    name: new RegExp(`^Skip ${name} · Player \\d+\\?$`),
  });
  await confirm.getByRole('button', { name: 'Skip task' }).click();
  await expect(confirm).toBeHidden();
  await expect(dialog).toBeHidden();
  await expect(task(page, name)).toContainText('Done');
}

/**
 * As a real table shows it (no Sandbox toolbar), the current step's heading,
 * the players it concerns and Open task sit above the fold (the phone's
 * floating bar, or the bottom of the window), and the Night Rite (or, while
 * it is off, the Puzzle Room row) starts below the order, so it never pushes
 * the step down.
 */
async function expectStepAboveFold(page: Page) {
  await expect(
    page
      .getByRole('region', { name: 'Night Rite' })
      .or(page.getByRole('region', { name: 'Puzzles' })),
  ).toBeVisible();
  const fit = await page.evaluate(() => {
    window.scrollTo(0, 0);
    const toolbar = document.querySelector<HTMLElement>('.sandbox-toolbar');
    toolbar?.style.setProperty('display', 'none');
    const bar = document.querySelector('.shell-nav')!;
    const fold =
      getComputedStyle(bar).position === 'fixed'
        ? bar.getBoundingClientRect().top
        : window.innerHeight;
    const box = (selector: string) =>
      document.querySelector(selector)!.getBoundingClientRect();
    const result = {
      fold,
      heading: box('.night-list .current h3').bottom,
      concerns: box('.night-list .current .night-concerns').bottom,
      action: box('.night-list .current .primary').bottom,
      order: box('.flow-panel').bottom,
      rite: box('.night-rite, .puzzle-room-row').top,
    };
    toolbar?.style.removeProperty('display');
    return result;
  });
  expect(fit.heading).toBeLessThanOrEqual(fit.fold);
  expect(fit.concerns).toBeLessThanOrEqual(fit.fold);
  expect(fit.action).toBeLessThanOrEqual(fit.fold);
  expect(fit.rite).toBeGreaterThanOrEqual(fit.order);
}

for (const [width, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(`at ${width} width`, () => {
    test.use({ viewport });

    test(`the current step leads the night, with who it concerns and its action in view${onPhone(width === 'phone')}`, async ({
      page,
    }) => {
      await skipTutorials(page);
      await openFixture(page, 'night-2-no-rite');
      const monster = await nightTaskPlayer(page, 'Monster');
      await expect(
        page.getByRole('heading', { level: 2, name: 'Tonight’s order' }),
      ).toBeVisible();
      expect(await orderNames(page)).toEqual([
        'Monster',
        'Succubus',
        'Judge',
        'Tracker',
      ]);
      const step = current(page);
      await expect(
        step.getByRole('heading', { level: 3, name: `Monster · ${monster}` }),
      ).toBeVisible();
      await expect(
        step.getByRole('list', { name: 'Who it concerns' }),
      ).toHaveText(monster);
      await expect(step).toContainText(
        `Waiting for ${monster}’s choice, or enter it yourself.`,
      );
      // One primary action: Open task. Later is secondary, and Skip is not
      // on the order at all.
      const open = step.getByRole('button', { name: 'Open task' });
      await expect(open).toHaveClass(/\bprimary\b/);
      await expect(step.getByRole('button', { name: 'Later' })).toHaveClass(
        /\bsecondary\b/,
      );
      await expect(page.locator('main .primary:visible')).toHaveCount(1);
      await expect(page.getByRole('button', { name: /Skip/ })).toHaveCount(0);

      await expectStepAboveFold(page);
      if (width === 'phone') await expectAccessible(page, 'night tasks');

      // Resolve is the primary button inside the opened task.
      const dialog = await openTask(page, 'Monster');
      await expect(
        dialog.getByRole('button', { name: `Resolve Monster · ${monster}` }),
      ).toHaveClass(/\bprimary\b/);
      await expect(
        dialog.getByRole('button', { name: 'Skip this task entirely' }),
      ).toHaveClass(/\bsecondary\b/);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
    });

    test('on the first night the Night Rite follows the order and the introduction names who it wakes', async ({
      page,
    }) => {
      await skipTutorials(page);
      await openFixture(page, 'night-1');
      // The Haunt introductions wake every Haunt; the Storyteller's order
      // names them, still above the fold with the Night Rite in play.
      const step = current(page);
      await expect(
        step.getByRole('heading', { level: 3, name: 'Haunt introductions' }),
      ).toBeVisible();
      await expect(
        step
          .getByRole('list', { name: 'Who it concerns' })
          .getByRole('listitem'),
      ).not.toHaveCount(0);
      await expect(step.getByRole('button', { name: 'Open task' })).toHaveClass(
        /\bprimary\b/,
      );
      await expectStepAboveFold(page);
    });

    test(`a player confirms a night choice and the Storyteller rules on it${onPhone(width === 'phone')}`, async ({
      page,
    }) => {
      await skipTutorials(page);
      await openFixture(page, 'night-2-no-rite');
      await expect(current(page)).toContainText('Monster');
      const monster = await nightTaskPlayer(page, 'Monster');
      const target = await nightTaskPlayer(page, 'Judge');

      // The Monster's private prompt is the Tonight card on the Game tab.
      await viewAs(page, monster);
      const prompt = page.getByRole('region', { name: 'Tonight' });
      await expect(prompt).toContainText('Choose a player to kill tonight.');
      await expect(
        prompt.getByRole('button', { name: 'Confirm' }),
      ).toBeDisabled();
      await promptPlayer(prompt, target).click();
      await expect(prompt.getByRole('status')).toHaveText(
        'Ready. Confirm your choice below.',
      );
      await prompt.getByRole('button', { name: 'Confirm' }).click();
      await expect(prompt.getByRole('status')).toHaveText(
        'Sent to the Storyteller',
      );

      // The Storyteller sees the answer and confirms it.
      await viewAs(page, 'Storyteller');
      await expect(current(page)).toContainText(
        `${monster} sent their choice. Open the task to review it.`,
      );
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
      await expect(task(page, 'Monster')).toContainText('Done');
      await expect(current(page)).toContainText('Succubus');
      await expect(
        current(page).getByRole('button', { name: 'Open task' }),
      ).toBeVisible();
    });

    test(`the Storyteller works through the night order, defers a task, skips one only after confirming, and undoes it${onPhone(width === 'phone')}`, async ({
      page,
    }) => {
      await skipTutorials(page);
      await openFixture(page, 'night-2-no-rite');
      await expect(nightOrder(page).locator(':scope > li')).toHaveCount(4);
      await resolveMonster(page, await nightTaskPlayer(page, 'Judge'));

      // Later moves the Succubus behind the other open tasks.
      await expect(current(page)).toContainText('Succubus');
      await current(page).getByRole('button', { name: 'Later' }).click();
      await expect(current(page)).toContainText('Judge');
      // The Monster's kill added the night's deaths to the order.
      expect(await orderNames(page)).toEqual([
        'Monster',
        'Judge',
        'Tracker',
        'Resolve night deaths',
        'Succubus',
      ]);
      await expect(task(page, 'Succubus')).not.toContainText('Done');

      // Skip sits inside the opened task and asks first: one tap never
      // skips. Cancel keeps the task and its dialog.
      const dialog = await openTask(page, 'Judge');
      await dialog
        .getByRole('button', { name: 'Skip this task entirely' })
        .click();
      const confirm = page.getByRole('alertdialog', { name: /^Skip Judge/ });
      await expect(confirm).toContainText(
        'Complete this task without sending information or applying its effect.',
      );
      await confirm.getByRole('button', { name: 'Cancel' }).click();
      await expect(confirm).toBeHidden();
      await expect(dialog).toBeVisible();
      // Escape closes the confirmation alone, then the task.
      await dialog
        .getByRole('button', { name: 'Skip this task entirely' })
        .click();
      await expect(confirm).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(confirm).toBeHidden();
      await expect(dialog).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(current(page)).toContainText('Judge');

      // Confirmed, the Judge is done and the Tracker is next.
      await skipTask(page, 'Judge');
      await expect(current(page)).toContainText('Tracker');
      // Mid-night, with the skip's notice on top, the step is still in view.
      await expectStepAboveFold(page);

      // Earlier done tasks fold behind one control; opened, they are all
      // marked done in order.
      await expect(task(page, 'Monster')).toHaveCount(0);
      const earlier = page.getByRole('button', {
        name: 'Show 1 earlier task',
      });
      await expect(earlier).toHaveAttribute('aria-expanded', 'false');
      await earlier.click();
      await expect(
        page.getByRole('button', { name: 'Hide earlier tasks' }),
      ).toHaveAttribute('aria-expanded', 'true');
      expect(await orderNames(page)).toEqual([
        'Monster',
        'Judge',
        'Tracker',
        'Resolve night deaths',
        'Succubus',
      ]);
      await expect(task(page, 'Monster')).toContainText('Done');
      await expect(task(page, 'Judge')).toContainText('Done');

      await openTab(page, 'Controls');
      await page.getByRole('button', { name: 'Undo last decision' }).click();
      await page
        .getByRole('alertdialog', { name: 'Undo last decision?' })
        .getByRole('button', { name: 'Undo', exact: true })
        .click();
      await openTab(page, 'Game');
      await expect(current(page)).toContainText('Judge');
      await expect(task(page, 'Judge')).not.toContainText('Done');
      // Earlier rulings stand: the Monster is done, the Succubus still last.
      await expect(task(page, 'Monster')).toContainText('Done');
      expect((await orderNames(page)).at(-1)).toBe('Succubus');
      await expect(
        current(page).getByRole('button', { name: 'Open task' }),
      ).toBeVisible();
    });

    test('an opened task still shows a drunk player’s false result', async ({
      page,
    }) => {
      await skipTutorials(page);
      await openFixture(page, 'night-2-no-rite');
      // Put the Monster and the Succubus off until the Judge is current.
      for (const name of ['Monster', 'Succubus']) {
        await expect(current(page)).toContainText(name);
        await current(page).getByRole('button', { name: 'Later' }).click();
      }
      const judge = await nightTaskPlayer(page, 'Judge');
      const dialog = await openTask(page, 'Judge');
      await expect(dialog).toContainText(`${judge} ability`);
      // Seats are shuffled, so the Judge may already carry the Drunk curse
      // (a locked Drunk bubble that edits their character). Otherwise the
      // Storyteller makes them drunk from the task.
      const cursed = dialog.getByRole('button', {
        name: `Edit ${judge}'s character`,
      });
      const add = dialog.getByRole('button', {
        name: `Add drunk for ${judge}`,
      });
      await expect(cursed.or(add)).toBeVisible();
      const isCursed = await cursed.isVisible();
      let opened = dialog;
      if (!isCursed) {
        // A status change applies at once and closes the task; open it again.
        await add.click();
        await expect(page.getByText(`${judge} is now drunk.`)).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
        opened = await openTask(page, 'Judge');
      }
      const drunk = isCursed
        ? cursed
        : opened.getByRole('button', { name: `Remove drunk for ${judge}` });
      await expect(drunk).toHaveAttribute('aria-pressed', 'true');
      await expect(drunk).toHaveText('Drunk');
      await expect(opened).toContainText(
        'Acting player is feared or drunk: their ability fails, but you may still give (false) information.',
      );
      if (isCursed)
        await expect(opened).toContainText(
          `${judge} carries the Drunk curse: their ability never works.`,
        );
    });

    test(`dawn makes the night’s deaths public${onPhone(width === 'phone')}`, async ({
      page,
    }) => {
      await skipTutorials(page);
      await openFixture(page, 'night-2-no-rite');
      const victim = await nightTaskPlayer(page, 'Judge');
      const witness = await nightTaskPlayer(page, 'Tracker');
      await resolveMonster(page, victim);

      // Until dawn, players see no death.
      await viewAs(page, witness);
      await expect(page.getByRole('region', { name: 'Tonight' })).toBeVisible();
      // The banner's head count.
      await expect(page.locator('.phase-banner')).toContainText(
        '12 players · 12 alive',
      );
      await expect(page.getByRole('dialog', { name: /^Dawn/ })).toHaveCount(0);
      await viewAs(page, 'Storyteller');

      // Skip the rest of the night, then resolve the deaths.
      for (const name of ['Succubus', 'Judge', 'Tracker'])
        await skipTask(page, name);
      await expect(current(page)).toContainText('Resolve night deaths');
      await expect(
        current(page).getByRole('list', { name: 'Who it concerns' }),
      ).toContainText(victim);
      const deaths = await openTask(page, 'Resolve night deaths');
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
      // On a phone the picked player's card makes the dialog scroll; Resolve
      // still takes one press from the bottom of it.
      await death.evaluate((el) => (el.scrollTop = el.scrollHeight));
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
