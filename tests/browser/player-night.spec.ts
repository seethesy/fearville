// A player's Game tab at night: one Tonight card first, the same layout with
// and without a night choice, the vigil's puzzle on its own screen with Back,
// a choice that arrives during the puzzle, and the Puzzle Room row when the
// Night Rite is off. The character stays hidden until revealed. The night
// choice counts down with a bar, turns urgent at 20 seconds and ends; its
// tiles carry the viewer's own noted role.
import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  boxOf,
  closeNightPopups,
  controlTime,
  expectAccessible,
  expectNoSidewaysScroll,
  nightTaskPlayer,
  onPhone,
  openFixture,
  openTab,
  passTime,
  patchViews,
  skipTutorials,
  viewAs,
} from './support';
import { computed } from './look';

const tonight = (page: Page) => page.getByRole('region', { name: 'Tonight' });

/** The Sandbox's seats, in seat order. */
async function seats(page: Page) {
  const pov = page.getByRole('radiogroup', { name: 'Point of view' });
  await expect(pov.getByRole('radio').first()).toBeVisible();
  return (
    await pov
      .getByRole('radio')
      .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')))
  ).filter((name): name is string => !!name && name !== 'Storyteller');
}

/** The blocks of the night screen, top to bottom, with their left edge and
 * width: the same for every player whatever the Tonight card holds. */
async function layout(page: Page) {
  return page.locator('.night-screen').evaluate((screen) =>
    [...screen.querySelectorAll('.tonight-card, .night-side > *')].map((el) => {
      const box = el.getBoundingClientRect();
      return {
        block: el.className,
        x: Math.round(box.x),
        width: Math.round(box.width),
      };
    }),
  );
}

/** The Tonight card sits first under the page's header and is fully on
 * screen, above the phone's floating navigation bar. Measured as a player
 * sees the page: without the Sandbox toolbar, scrolled to the top. */
async function expectTonightFirst(page: Page, phone: boolean) {
  const toolbar = page.locator('.sandbox-toolbar');
  await toolbar.evaluate((el) => {
    (el as HTMLElement).style.display = 'none';
    window.scrollTo(0, 0);
  });
  const card = await boxOf(tonight(page));
  const header = await boxOf(page.locator('.phase-banner'));
  expect(card.y).toBeGreaterThanOrEqual(header.y + header.height);
  const first = await page
    .locator('.night-screen')
    .evaluate((el) => el.firstElementChild?.classList.contains('tonight-card'));
  expect(first).toBe(true);
  const bottom = phone
    ? (await boxOf(page.getByRole('tablist', { name: 'Game navigation' }))).y
    : (page.viewportSize()?.height ?? 0);
  expect(card.y + card.height).toBeLessThanOrEqual(bottom);
  await toolbar.evaluate((el) => {
    (el as HTMLElement).style.display = '';
  });
}

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(`at ${label} width`, () => {
    test.use({ viewport });
    const phone = viewport === PHONE;

    test(`every player sees the Tonight card first, with the Puzzle Room row when the Night Rite is off${onPhone(phone)}`, async ({
      page,
    }) => {
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'night-2-no-rite');
      let chooser = '';
      let quiet = '';
      for (const seat of await seats(page)) {
        await viewAs(page, seat);
        await expect(tonight(page)).toBeVisible();
        const choosing = await tonight(page)
          .getByRole('heading', { name: 'Your night choice' })
          .isVisible();
        if (choosing && !chooser) chooser = seat;
        if (!choosing && !quiet) quiet = seat;
        if (chooser && quiet) break;
      }
      expect(chooser, 'a seat with a night choice').not.toBe('');
      expect(quiet, 'a seat with no night choice').not.toBe('');

      // With a choice: the card holds it, first and fully on screen.
      await viewAs(page, chooser);
      await expect(
        tonight(page).getByRole('button', { name: /^Confirm/ }),
      ).toBeVisible();
      await expectTonightFirst(page, phone);
      const withChoice = await layout(page);
      if (phone) await expectAccessible(page, 'night choice');

      // Without one: a card of the same shape in the same place.
      await viewAs(page, quiet);
      await expect(
        tonight(page).getByRole('heading', { name: 'No choice tonight' }),
      ).toBeVisible();
      await expect(tonight(page)).toContainText('Wait for dawn.');
      await expectTonightFirst(page, phone);
      expect(await layout(page)).toEqual(withChoice);
      await expectNoSidewaysScroll(page);

      // The Night Rite is off: no vigil and no Night Rite, but the Puzzle
      // Room row.
      await expect(
        page.getByRole('region', { name: 'Night Rite' }),
      ).toHaveCount(0);
      await expect(page.locator('.vigil-card')).toHaveCount(0);
      await expect(
        page.getByRole('button', { name: 'Open puzzle' }),
      ).toHaveCount(0);

      // The character stays hidden until revealed.
      const team = page.getByText(/^\w+ team$/);
      await expect(team).toHaveCount(0);
      await page.getByRole('button', { name: 'Reveal my character' }).click();
      await expect(team).toBeVisible();
      await page.getByRole('button', { name: 'Hide character' }).click();
      await expect(team).toHaveCount(0);

      const room = page.getByRole('link', { name: /Puzzle Room/ });
      await expect(room).toHaveAttribute('href', '/puzzles');
      await room.click();
      await expect(page).toHaveURL(/\/puzzles$/);
    });

    test(`the vigil’s puzzle opens on its own screen, and a night choice there leads back to the Tonight card${onPhone(phone)}`, async ({
      page,
    }) => {
      // Once `ask` is set, the viewer's view carries a night choice.
      let ask = false;
      await patchViews(page, (view) => {
        if (!ask || view.host) return;
        const players = view.players as { id: string; name: string }[];
        view.nightChoice = {
          task: 'watch',
          deadline: null,
          conditional: false,
          round: 'test',
          count: 1,
          min: null,
          text: false,
          guesses: null,
          guessLimit: null,
          members: [],
          optional: false,
          flag: null,
          pick: null,
          label: 'Choose a player to watch tonight.',
          options: players.map((p, i) => ({
            id: p.id,
            name: p.name,
            seat: i + 1,
            eligible: p.id !== view.me,
          })),
          choice: null,
          fearOptions: null,
        };
      });
      await skipTutorials(page);
      await closeNightPopups(page);
      // Night 2 with the Night Rite open: every seat holds an Escape
      // Fearville vigil.
      await openFixture(page, 'rite-board');
      await viewAs(page, 'Player 1');
      await expect(tonight(page)).toBeVisible();
      await expectTonightFirst(page, phone);
      const before = await tonight(page).innerText();

      // The vigil card, not the puzzle, is on the night screen.
      const rite = page.getByRole('region', { name: 'Night Rite' });
      await expect(rite).toHaveCount(0);
      const vigil = page.getByRole('region', { name: 'Escape Fearville' });
      await expect(vigil).toContainText('and you');
      await vigil.getByRole('button', { name: 'Open puzzle' }).click();

      // Its own screen, and Back to the night screen as it was.
      await expect(rite).toBeVisible();
      await expect(tonight(page)).toHaveCount(0);
      await expectNoSidewaysScroll(page);
      await page.getByRole('button', { name: 'Back', exact: true }).click();
      await expect(rite).toHaveCount(0);
      await expect(tonight(page)).toBeVisible();
      expect(await tonight(page).innerText()).toBe(before);

      // A night choice while the puzzle is open: a notice there leads to the
      // Tonight card with the choice in it.
      await vigil.getByRole('button', { name: 'Open puzzle' }).click();
      await expect(rite).toBeVisible();
      ask = true;
      await refetch(page);
      const notice = page
        .locator('.vigil-screen')
        .getByRole('status')
        .filter({ hasText: 'Your night choice is waiting.' });
      await expect(notice).toBeVisible();
      await notice.getByRole('button', { name: 'Go to Tonight' }).click();
      await expect(rite).toHaveCount(0);
      await expect(tonight(page)).toBeFocused();
      await expect(
        tonight(page).getByRole('heading', { name: 'Your night choice' }),
      ).toBeVisible();
      await expect(tonight(page)).toContainText(
        'Choose a player to watch tonight.',
      );
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    });
  });

/** The table refetches its view when its page is shown again. */
const refetch = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new Event('pageshow')));

/** Night 2 with the Night Rite off, seen as the Monster, whose night choice
 * of one player waits in the Tonight card. */
async function openMonster(page: Page) {
  await skipTutorials(page);
  await closeNightPopups(page);
  await openFixture(page, 'night-2-no-rite');
  const monster = await nightTaskPlayer(page, 'Monster');
  await viewAs(page, monster);
  await expect(tonight(page)).toContainText('Choose a player to kill tonight.');
  return monster;
}

/** Note a role guess about `name` in the Notes tab, then return to Game. */
async function noteGuess(
  page: Page,
  name: string,
  pick: (names: string[]) => string,
  confirmed: boolean,
) {
  await openTab(page, 'Notes');
  const row = page.locator('.notes-player-row').filter({
    has: page.getByText(name, { exact: true }),
  });
  await row.click();
  await page
    .getByRole('button', { name: new RegExp(`^Role guess for ${name}:`) })
    .click();
  const list = page.getByRole('radiogroup', { name: `Role for ${name}` });
  const names = await list
    .getByRole('radio')
    .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')!));
  const role = pick(names.slice(1));
  await list.getByRole('radio', { name: role, exact: true }).click();
  // A new guess starts as Maybe; a pressed button clears when pressed again.
  const button = page
    .getByRole('group', { name: `How sure about ${name}` })
    .getByRole('button', { name: confirmed ? 'Confirmed' : 'Maybe' });
  if ((await button.getAttribute('aria-pressed')) !== 'true')
    await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await row.click();
  await openTab(page, 'Game');
  return role;
}

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(`night choice at ${label} width`, () => {
    test.use({ viewport });

    test('the choice counts down in words and with a bar, turns urgent at 20 seconds and ends', async ({
      page,
    }) => {
      // The Sandbox runs no timers: give the viewer's choice `left` seconds
      // out of a 60-second night choice timer.
      let left = 30;
      await patchViews(page, (view) => {
        const choice = view.nightChoice as { deadline: number | null } | null;
        if (!choice) return;
        choice.deadline = Number(view.serverNow) + left * 1000;
        view.timerLength = 60;
      });
      await controlTime(page);
      await openMonster(page);
      await refetch(page);
      const timer = tonight(page).getByRole('timer');
      // Well above 21 seconds, so the checks below see 0:21 go by.
      await expect(timer).toHaveAccessibleName(
        /^0:(2[3-9]|30) left to choose$/,
      );

      // Read the time, the urgent style and the bar's share in one go.
      const reading = () =>
        page.evaluate(() => {
          const t = document.querySelector('.choice-timer')!;
          const bar = document.querySelector<HTMLElement>('.choice-meter i')!;
          const share =
            bar.getBoundingClientRect().width /
            bar.parentElement!.getBoundingClientRect().width;
          return {
            time: t.querySelector('strong')!.textContent,
            urgent: t.classList.contains('timer-urgent'),
            bar: Math.round(share * 60),
          };
        });
      // Half a second passes at a time, so no second goes by unseen.
      const readingAt = async (time: string) => {
        for (let halves = 0; halves < 60; halves++) {
          const r = await reading();
          if (r.time === time) return r;
          await passTime(page, 500);
        }
        throw Error(`the countdown never read ${time}`);
      };
      expect(await readingAt('0:21')).toMatchObject({ urgent: false });
      expect(await readingAt('0:19')).toMatchObject({ urgent: true });
      // The bar shows the same time left, out of the full minute.
      expect(Math.abs((await reading()).bar - 19)).toBeLessThanOrEqual(2);
      await expect(tonight(page)).toHaveAttribute('data-urgent', 'true');

      // At zero: the ended message, and nothing to send.
      left = 1;
      await refetch(page);
      await expect(timer).toHaveAccessibleName(/^0:0[01] /);
      await passTime(page, 2_000);
      await expect(tonight(page)).toContainText(
        'The night choice timer has ended. The Storyteller will decide.',
      );
      await expect(timer).toHaveAccessibleName('0:00 Time is up');
      await expect(
        tonight(page).getByRole('button', { name: /^Confirm/ }),
      ).toHaveCount(0);
      await expect(
        tonight(page).getByRole('radiogroup', { name: 'Choose a player' }),
      ).toHaveCount(0);
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    });

    test('the last player to send sees their choice as sent once the window closes', async ({
      page,
    }) => {
      // Once every choice is in, the server closes the window at once, so
      // the view never carries the last player's pick: hide the pick from
      // every view, then drop the choice as the closed window does.
      let closed = false;
      // Set once a view from the server carries the sent pick.
      let taken = false;
      await patchViews(
        page,
        (view) => {
          const choice = view.nightChoice as { choice: unknown } | null;
          if (!choice) return;
          if (choice.choice) taken = true;
          if (closed) view.nightChoice = null;
          else choice.choice = null;
        },
        { dropDeltas: true },
      );
      const monster = await openMonster(page);
      const choose = tonight(page).getByRole('radiogroup', {
        name: 'Choose a player',
      });
      // The tiles stay disabled until the table is online with no action
      // pending, so wait for an enabled tile before reading the names.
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
      await expect.poll(() => taken).toBe(true);
      closed = true;
      await refetch(page);
      await expect(tonight(page)).toContainText('Sent to the Storyteller');
      await expect(
        tonight(page).getByRole('list', { name: 'Your choice' }),
      ).toContainText(name);
      await expect(tonight(page)).not.toContainText('will decide');
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    });

    test('each tile shows the viewer’s noted role with Confirmed or Maybe, and the chosen tile is filled', async ({
      page,
    }) => {
      const monster = await openMonster(page);
      const choose = tonight(page).getByRole('radiogroup', {
        name: 'Choose a player',
      });
      // Players with nothing on their tile yet (the Horror's tiles already
      // name the Haunts it knows).
      const others = (
        await choose
          .getByRole('radio')
          .evaluateAll((els) =>
            els
              .filter((el) => !el.querySelector('.bubble-sub'))
              .map((el) => el.getAttribute('aria-label')!),
          )
      ).filter((name) => name !== monster);
      const [sure, maybe, blank] = others;
      const longest = (names: string[]) =>
        names.reduce((a, b) => (b.length > a.length ? b : a));
      const confirmedRole = await noteGuess(page, sure, longest, true);
      const maybeRole = await noteGuess(page, maybe, (n) => n[0], false);

      const tile = (name: string) =>
        choose.getByRole('radio', { name, exact: true });
      // A check beside a Confirmed guess, a question mark beside a Maybe.
      await expect(tile(sure).locator('.bubble-sub')).toHaveText(confirmedRole);
      await expect(
        tile(sure).locator('.bubble-sub[data-sure="confirmed"] svg'),
      ).toHaveCount(1);
      await expect(tile(sure)).toHaveAccessibleDescription(
        `Your note: ${confirmedRole}, confirmed`,
      );
      await expect(tile(maybe).locator('.bubble-sub')).toHaveText(maybeRole);
      await expect(
        tile(maybe).locator('.bubble-sub[data-sure="suspected"] svg'),
      ).toHaveCount(1);
      await expect(tile(maybe)).toHaveAccessibleDescription(
        `Your note: ${maybeRole}, maybe`,
      );
      // No guess: the name only.
      await expect(tile(blank).locator('.bubble-sub')).toHaveCount(0);

      // One neutral colour, never a team colour.
      for (const radio of await choose.getByRole('radio').all())
        await expect(radio).toHaveAttribute('data-tone', 'neutral');

      // Each line keeps to one line; a long role ends in an ellipsis.
      const note = tile(sure).locator('.bubble-sub > span');
      expect(
        await note.evaluate((el) => getComputedStyle(el).textOverflow),
      ).toBe('ellipsis');
      expect(
        await tile(sure)
          .locator('.bubble-name')
          .evaluate((el) => getComputedStyle(el).whiteSpace),
      ).toBe('nowrap');
      if (viewport === PHONE)
        expect(
          await note.evaluate((el) => el.scrollWidth > el.clientWidth),
        ).toBe(true);
      const box = await boxOf(tile(sure));
      expect(box.height).toBeLessThan(64);
      await expectNoSidewaysScroll(page);

      // The chosen tile is lit, with no check mark of its own.
      await tile(blank).click();
      await expect(tile(blank)).toHaveAttribute('aria-checked', 'true');
      await expect(tile(blank).locator('svg')).toHaveCount(0);
      expect(
        await tile(blank).evaluate(
          (el) => getComputedStyle(el).backgroundImage,
        ),
      ).toBe(await computed(page, 'background-image', 'var(--frame-chosen)'));

      // A changed guess shows on the tile without a reload.
      await noteGuess(page, maybe, (n) => n[0], true);
      await expect(
        tile(maybe).locator('.bubble-sub[data-sure="confirmed"] svg'),
      ).toHaveCount(1);
      await expect(tile(maybe)).toHaveAccessibleDescription(
        `Your note: ${maybeRole}, confirmed`,
      );
    });
  });
