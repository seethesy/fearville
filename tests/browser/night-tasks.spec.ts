// The Storyteller's night as a path of lanterns, with the Night Rite off, at
// phone and desktop width. The `night-2-no-rite` fixture is Night 2 after a
// quiet Day 1: the Monster's kill is the first task, then the Succubus, Judge
// and Tracker. Seats are shuffled on every reset, so each test reads who
// holds a role from the path.
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  expectAccessible,
  expectNoSidewaysScroll,
  killTonight,
  lantern,
  nightPath,
  nightTaskPlayer,
  onPhone,
  openFixture,
  openTab,
  openTask,
  playerTile,
  readyDawn,
  skipNightTask,
  skipTutorials,
  viewAs,
} from './support';

/** The lanterns, top to bottom, without their players. */
async function pathNames(page: Page) {
  await expect(nightPath(page)).not.toHaveCount(0);
  return nightPath(page)
    .locator('h3, .night-name > strong')
    .evaluateAll((names) => names.map((el) => el.textContent ?? ''));
}

/** The lit lanterns on show. */
const litLanterns = (page: Page) =>
  nightPath(page).and(page.locator('[data-state="done"]'));

/** One button of a group, by the words it starts with. */
const choice = (within: Locator, group: string | RegExp, name: string) =>
  within
    .getByRole('group', { name: group })
    .getByRole('button', { name: new RegExp(`^${name}(?!\\d)`) });

/**
 * The open task's name and its button are on screen (above the phone's bar),
 * and the Night Rite (or, while it is off, the Puzzle Room row) starts below
 * the path. `top` measures it as a real table opens, without the Sandbox
 * toolbar.
 */
async function expectTaskInView(page: Page, { top = false } = {}) {
  await expect(
    page
      .getByRole('region', { name: 'Night Rite' })
      .or(page.getByRole('region', { name: 'Puzzles' })),
  ).toBeVisible();
  const fit = await page.evaluate((top) => {
    const toolbar = document.querySelector<HTMLElement>('.sandbox-toolbar');
    if (top) {
      toolbar?.style.setProperty('display', 'none');
      window.scrollTo(0, 0);
    }
    const bar = document.querySelector('.shell-nav')!;
    const box = (selector: string) =>
      document.querySelector(selector)!.getBoundingClientRect();
    const result = {
      fold:
        getComputedStyle(bar).position === 'fixed'
          ? bar.getBoundingClientRect().top
          : window.innerHeight,
      heading: box('.night-card h3'),
      action: box('.night-card .primary'),
      path: box('.night-path').bottom,
      rite: box('.night-rite, .puzzle-room-row').top,
    };
    toolbar?.style.removeProperty('display');
    return result;
  }, top);
  expect(fit.heading.top).toBeGreaterThanOrEqual(0);
  expect(fit.heading.bottom).toBeLessThanOrEqual(fit.fold);
  expect(fit.action.top).toBeGreaterThanOrEqual(0);
  expect(fit.action.bottom).toBeLessThanOrEqual(fit.fold);
  expect(fit.rite).toBeGreaterThanOrEqual(fit.path);
}

for (const [width, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(`at ${width} width`, () => {
    test.use({ viewport });

    test(`the open task stands at its lantern with everything it needs and its button in view${onPhone(width === 'phone')}`, async ({
      page,
    }) => {
      await skipTutorials(page);
      await openFixture(page, 'night-2-no-rite');
      const monster = await nightTaskPlayer(page, 'Monster');
      const target = await nightTaskPlayer(page, 'Judge');
      expect(await pathNames(page)).toEqual([
        'Monster',
        'Succubus',
        'Judge',
        'Tracker',
      ]);
      await expect(lantern(page, 'Monster')).toHaveAttribute(
        'aria-current',
        'step',
      );
      const task = openTask(page, 'Monster');
      await expect(task).toContainText(monster);
      await expect(task.getByRole('status')).toHaveText('Choosing');

      // One primary action, gray until a victim is chosen.
      const resolve = task.getByRole('button', { name: 'Resolve' });
      await expect(page.locator('main .primary:visible')).toHaveCount(1);
      await expect(resolve).toBeDisabled();
      // The Monster may not attack itself, so it is not offered.
      await expect(choice(task, 'Chosen player', monster)).toHaveCount(0);
      await choice(task, 'Chosen player', target).click();
      await expect(resolve).toBeEnabled();
      await expectTaskInView(page, { top: true });
      await expectNoSidewaysScroll(page);
      if (width === 'phone') await expectAccessible(page, 'night tasks');

      // Overriding the rules offers everyone, with the reason they were not.
      await task.getByRole('checkbox', { name: 'Override the rules' }).check();
      await expect(choice(task, 'Chosen player', monster)).toBeVisible();
    });

    test('on the first night Evil has met already, and the Night Rite follows the path', async ({
      page,
    }) => {
      await skipTutorials(page);
      await openFixture(page, 'night-1');
      // Nobody taps for the introductions: their lanterns are lit from the
      // start, and say that the app did it.
      await expectTaskInView(page, { top: true });
      await page.getByRole('button', { name: 'Show 1 earlier' }).click();
      for (const name of ['Haunt introductions', 'Horror introductions']) {
        await expect(lantern(page, name)).toHaveAttribute('data-state', 'done');
        await expect(lantern(page, name)).toContainText('Done by the app');
      }
    });

    test(`a player confirms a night choice and the Storyteller rules on it${onPhone(width === 'phone')}`, async ({
      page,
    }) => {
      await skipTutorials(page);
      await openFixture(page, 'night-2-no-rite');
      const monster = await nightTaskPlayer(page, 'Monster');
      const target = await nightTaskPlayer(page, 'Judge');

      // The Monster's private prompt is the Tonight card on the Game tab.
      await viewAs(page, monster);
      const prompt = page.getByRole('region', { name: 'Tonight' });
      await expect(prompt).toContainText('Choose a player to kill tonight.');
      await expect(
        prompt.getByRole('button', { name: 'Choose a player' }),
      ).toBeDisabled();
      await playerTile(prompt.getByRole('group'), target).click();
      await expect(prompt.getByRole('status')).toHaveText(
        'Ready. Confirm your choice.',
      );
      await prompt.getByRole('button', { name: `Confirm ${target}` }).click();
      await expect(prompt.getByRole('status')).toHaveText(
        'Sent to the Storyteller',
      );

      // On another tab a notice leads to it; the open task has it filled in.
      await viewAs(page, 'Storyteller');
      await openTab(page, 'Messages');
      const notice = page
        .getByRole('status')
        .filter({ hasText: 'Ready for your confirmation.' });
      await expect(notice).toContainText(`${monster} selected ${target}.`);
      await notice.getByRole('button', { name: 'Review choice' }).click();
      const task = openTask(page, 'Monster');
      await expect(notice).toBeHidden();
      await expect(task.getByRole('status')).toHaveText(`Chose ${target}`);
      await expect(choice(task, 'Chosen player', target)).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await task.getByRole('button', { name: 'Resolve' }).click();

      // Its lantern is lit with what it came to, and the next task is open.
      await expect(lantern(page, 'Monster')).toContainText('Done');
      await expect(lantern(page, 'Monster')).toContainText(target);
      await expect(openTask(page, 'Succubus')).toBeVisible();
    });

    test(`the Storyteller works through the night, puts a task off, skips one only after confirming, and undoes it${onPhone(width === 'phone')}`, async ({
      page,
    }) => {
      await skipTutorials(page);
      await openFixture(page, 'night-2-no-rite');
      await expect(nightPath(page)).toHaveCount(4);
      const target = await nightTaskPlayer(page, 'Judge');
      await killTonight(page, target);

      // Later moves the Succubus behind the other open tasks, and its lantern
      // says so. The Monster's kill added the night's deaths to the path.
      await openTask(page, 'Succubus')
        .getByRole('button', { name: 'Later' })
        .click();
      const judge = openTask(page, 'Judge');
      await expect(judge).toBeVisible();
      const order = [
        'Monster',
        'Judge',
        'Tracker',
        'Resolve night deaths',
        'Succubus',
      ];
      expect(await pathNames(page)).toEqual(order);
      await expect(lantern(page, 'Succubus')).toContainText('Put off');
      await expectTaskInView(page);

      // Skip asks first: one tap never skips. Escape and Go back keep it.
      const confirm = page.getByRole('alertdialog', { name: /^Skip Judge/ });
      const skip = judge.getByRole('button', { name: 'Skip', exact: true });
      await skip.click();
      await expect(confirm).toContainText(
        'Complete this task without sending information or applying its effect.',
      );
      await confirm.getByRole('button', { name: 'Go back' }).click();
      await expect(confirm).toBeHidden();
      await skip.click();
      await expect(confirm).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(confirm).toBeHidden();
      await expect(judge).toBeVisible();

      // Confirmed, the Judge is done and the Tracker is next, in view.
      await skipNightTask(page, 'Judge');
      await expect(openTask(page, 'Tracker')).toBeVisible();
      await expect(lantern(page, 'Judge')).toContainText('Skipped');
      await expectTaskInView(page);

      // Earlier lanterns fold behind one control; opened, all are lit.
      await expect(lantern(page, 'Monster')).toHaveCount(0);
      const earlier = page.getByRole('button', { name: 'Show 1 earlier' });
      await expect(earlier).toHaveAttribute('aria-expanded', 'false');
      await earlier.click();
      await expect(
        page.getByRole('button', { name: 'Hide earlier' }),
      ).toHaveAttribute('aria-expanded', 'true');
      expect(await pathNames(page)).toEqual(order);
      await expect(lantern(page, 'Monster')).toContainText('Done');

      // After a reload the same lanterns are lit with the same results.
      const lit = () =>
        nightPath(page).evaluateAll((all) =>
          all
            .filter((li) => (li as HTMLElement).dataset.state === 'done')
            .map((li) => li.textContent),
        );
      const before = await lit();
      await page.reload();
      await expect(openTask(page, 'Tracker')).toBeVisible();
      await page.getByRole('button', { name: 'Show 1 earlier' }).click();
      expect(await lit()).toEqual(before);

      // Undo puts the Judge's lantern out and opens the task again.
      await openTab(page, 'Controls');
      await page.getByRole('button', { name: 'Undo last decision' }).click();
      await page
        .getByRole('alertdialog', { name: 'Undo last decision?' })
        .getByRole('button', { name: 'Undo', exact: true })
        .click();
      await openTab(page, 'Game');
      await expect(judge).toBeVisible();
      // Earlier rulings stand: the Monster is done, the Succubus still last.
      await expect(lantern(page, 'Monster')).toContainText('Done');
      expect((await pathNames(page)).at(-1)).toBe('Succubus');
    });

    test('a drunk player is told a false answer unless the Storyteller sends the truth on purpose', async ({
      page,
    }) => {
      await skipTutorials(page);
      await openFixture(page, 'night-2-no-rite');
      // Put the Monster and the Succubus off until the Judge is open.
      for (const name of ['Monster', 'Succubus'])
        await openTask(page, name)
          .getByRole('button', { name: 'Later' })
          .click();
      const task = openTask(page, 'Judge');
      await expect(task).toBeVisible();
      const judge = await nightTaskPlayer(page, 'Judge');
      const others = [
        await nightTaskPlayer(page, 'Monster'),
        await nightTaskPlayer(page, 'Tracker'),
      ];
      // Seats are shuffled, so the Judge may already carry the Drunk curse;
      // otherwise the Storyteller makes them drunk from the task.
      const cursed = task.getByRole('button', {
        name: `Drunk: edit ${judge}’s character`,
      });
      const add = task.getByRole('button', { name: 'Not drunk' });
      await expect(cursed.or(add)).toBeVisible();
      const isCursed = await cursed.isVisible();
      // What is filled in stays while the state changes.
      for (const name of others) await choice(task, '2 players', name).click();
      if (!isCursed) await add.click();
      const drunk = isCursed
        ? cursed
        : task.getByRole('button', { name: 'Drunk', exact: true });
      await expect(drunk).toHaveAttribute('aria-pressed', 'true');
      await expect(task).toContainText(
        `${judge} is drunk, so this may be false.`,
      );
      const truth = (await task.locator('.night-true').textContent())!.replace(
        'True: ',
        '',
      );
      const answers = task
        .getByRole('group')
        .filter({ has: page.locator(':scope > legend') })
        .getByRole('button');
      const suggested = answers.and(page.locator('[aria-pressed="true"]'));
      await expect(suggested).toHaveCount(1);
      await expect(suggested).not.toHaveText(truth);
      await expect(
        task.getByRole('region', { name: 'The message' }),
      ).toContainText(`${judge} will read`);

      // The truth asks first, then goes out.
      await answers.getByText(truth, { exact: true }).click();
      await task.getByRole('button', { name: `Tell ${judge}` }).click();
      const confirm = page.getByRole('alertdialog', {
        name: `Tell ${judge} the truth?`,
      });
      await confirm.getByRole('button', { name: 'Send the truth' }).click();
      await expect(lantern(page, 'Judge')).toContainText('Done');
      await expect(openTask(page, 'Tracker')).toBeVisible();
    });

    test(`dawn makes the night’s deaths public${onPhone(width === 'phone')}`, async ({
      page,
    }) => {
      await skipTutorials(page);
      await openFixture(page, 'night-2-no-rite');
      const victim = await nightTaskPlayer(page, 'Judge');
      const witness = await nightTaskPlayer(page, 'Tracker');
      const announce = await readyDawn(page, victim);
      const deaths = page.getByRole('group', { name: 'Who dies tonight' });
      await expect(
        deaths.getByRole('button', { name: new RegExp(`^${victim}(?!\\d)`) }),
      ).toHaveAttribute('aria-pressed', 'true');
      await expect(
        deaths.getByRole('region', { name: victim, exact: true }),
      ).toContainText('Attacked by the Monster.');
      await expectNoSidewaysScroll(page);
      if (width === 'phone') await expectAccessible(page, 'dawn');

      // Until dawn, players see no death.
      const watcher = await page.context().newPage();
      await skipTutorials(watcher);
      await watcher.goto('/table');
      await viewAs(watcher, witness);
      await expect(
        watcher.getByRole('region', { name: 'Tonight' }),
      ).toBeVisible();
      // The banner's head count.
      await expect(watcher.locator('.phase-banner')).toContainText(
        '12 players · 12 alive',
      );
      await expect(watcher.getByRole('dialog', { name: /^Dawn/ })).toHaveCount(
        0,
      );

      await announce.click();

      // Dawn names the dead, for the Storyteller and every player.
      for (const device of [page, watcher]) {
        const dawn = device.getByRole('dialog', { name: 'Dawn · Night 2' });
        await expect(dawn.getByRole('heading', { name: victim })).toBeVisible();
        await expect(dawn).toContainText('Died during the night.');
        await dawn
          .getByRole('button', { name: 'Continue to the town' })
          .click();
        await expect(dawn).toBeHidden();
        await expect(
          device.getByRole('heading', { level: 1, name: 'Discovery' }),
        ).toBeVisible();
        await expect(device.locator('.phase-banner')).toContainText('Day 2');
        await expect(device.locator('.phase-banner')).toContainText(
          '12 players · 11 alive',
        );
      }
      await watcher.close();
    });
  });

test.describe('on the smallest phone', () => {
  test.use({ viewport: { width: 320, height: 600 } });

  test('a whole night is worked with the open task and its button always in view', async ({
    page,
  }) => {
    await skipTutorials(page);
    await openFixture(page, 'hms-night-1');
    const waiting = async () =>
      (await pathNames(page)).slice(await litLanterns(page).count());
    const names = await waiting();
    expect(names.length).toBeGreaterThan(4);
    // Every task is put off once.
    for (const name of names) {
      const task = openTask(page, name);
      await expect(task).toBeVisible();
      // The first one stands where the page opens; every later one is
      // brought into view.
      await expect(() =>
        expectTaskInView(page, { top: name === names[0] }),
      ).toPass({ timeout: 5_000 });
      await expectNoSidewaysScroll(page);
      await task.getByRole('button', { name: 'Later' }).click();
      await expect(task).toHaveCount(0);
    }
    // Then each is skipped as it comes back, but for those the app finishes
    // once the Storyteller has begun: they ask nobody anything.
    const dawn = page.getByRole('button', { name: 'Go to dawn' });
    const heading = page.locator('.night-card h3');
    for (let i = 0; i < names.length && !(await dawn.isVisible()); i++) {
      const name = (await heading.textContent())!;
      await expect(() => expectTaskInView(page)).toPass({ timeout: 5_000 });
      await expectNoSidewaysScroll(page);
      await skipNightTask(page, name);
      await expect(heading).not.toHaveText(name);
    }
    await expect(dawn).toBeVisible();
  });
});
