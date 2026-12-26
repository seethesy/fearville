// Tap feedback (app/styles/motion.css, Taps): a button presses in without
// moving its neighbours; a pick's check pops in; a vote waiting for the
// server ignores more presses, then confirms the side chosen; a seat row's
// panel opens and closes smoothly; a dialog action shows Done before its
// dialog closes; Copy confirms in place; an inline error rises in. Under
// Reduce motion none of it plays and each end state shows at once.
// Phone (390×844) and desktop (1280×800).
import {
  expect,
  test,
  type Locator,
  type Page,
  type WebSocketRoute,
} from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  boxOf,
  closeNightPopups,
  closesAfterDone,
  controlTime,
  motionOn,
  openFixture,
  passTime,
  seatRow,
  skipTutorials,
  viewAs,
} from './support';

const choice = (page: Page, name: 'Yes' | 'No' | 'Abstain') =>
  page.locator('.player-vote').getByRole('button', { name, exact: true });

/** The running animation's name and duration on an element. */
const animationOf = (locator: Locator) =>
  locator.evaluate((el) => {
    const style = getComputedStyle(el);
    return { name: style.animationName, duration: style.animationDuration };
  });

/** A box in page coordinates, so scrolling does not count as moving. */
const pageBox = (locator: Locator) =>
  locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height };
  });

/** Records whether a Done check ever appears, however briefly. */
async function watchForDone(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { sawDone: boolean };
    w.sawDone = false;
    new MutationObserver(() => {
      if (document.querySelector('.action-done')) w.sawDone = true;
    }).observe(document.body, { childList: true, subtree: true });
  });
}
const sawDone = (page: Page) =>
  page.evaluate(() => (window as unknown as { sawDone: boolean }).sawDone);

/** Holds the next vote frame until `release` is called. */
function holdVotes(page: Page) {
  const held: { release?: () => void } = {};
  return page
    .routeWebSocket(/\/api\/table\/socket/, (ws: WebSocketRoute) => {
      const server = ws.connectToServer();
      ws.onMessage((message) => {
        const frame = JSON.parse(String(message)) as {
          type?: string;
          command?: { action?: string };
        };
        if (frame.type === 'action' && frame.command?.action === 'vote') {
          held.release = () => server.send(message);
          return;
        }
        server.send(message);
      });
    })
    .then(() => held);
}

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const) {
  for (const reduced of [false, true]) {
    const mode = reduced ? 'with Reduce motion' : 'with motion on';
    test.describe(`tap feedback on a ${label} ${mode}`, () => {
      test.use({ viewport, permissions: ['clipboard-write'] });

      test.beforeEach(async ({ page }) => {
        // Turn the motion switch back on (playwright.config.ts sets it off).
        await motionOn(page);
        await controlTime(page);
        if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
        await skipTutorials(page);
        await closeNightPopups(page);
      });

      test('a vote presses, waits, then confirms its side; a pick shows its check', async ({
        page,
      }) => {
        const held = await holdVotes(page);
        await openFixture(page, 'voting');
        await viewAs(page, 'Player 7');

        // The point-of-view pick's check pops in (at once under Reduce motion).
        const check = page
          .getByRole('radiogroup', { name: 'Point of view' })
          .getByRole('radio', { name: 'Player 7', exact: true })
          .locator('.bubble-icon');
        await expect(check).toHaveCount(1);
        await expect(check).toHaveClass(/tap-check/);
        const pop = await animationOf(check);
        expect(pop.name).toBe('tap-pop');
        expect(pop.duration).toBe(reduced ? '0s' : '0.22s');

        // A press scales the button in place; its neighbours keep still.
        const yes = choice(page, 'Yes');
        const no = choice(page, 'No');
        const abstain = choice(page, 'Abstain');
        await yes.scrollIntoViewIfNeeded();
        const before = await Promise.all([pageBox(no), pageBox(abstain)]);
        const box = await boxOf(yes);
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await passTime(page, 200);
        const pressed = await yes.evaluate(
          (el) => getComputedStyle(el).transform,
        );
        expect(pressed).toBe(
          reduced ? 'none' : 'matrix(0.96, 0, 0, 0.96, 0, 0)',
        );
        expect(await Promise.all([pageBox(no), pageBox(abstain)])).toEqual(
          before,
        );
        // Let go away from the button, so this press casts nothing.
        await page.mouse.move(0, 0);
        await page.mouse.up();

        // Waiting for the server: a spinner, and more presses do nothing.
        await yes.click();
        await expect(yes).toHaveAttribute('aria-busy', 'true');
        await expect(yes.locator('.action-spinner')).toBeVisible();
        await expect(yes).toBeDisabled();
        await expect(no).toBeDisabled();
        await no.click({ force: true });
        await expect(yes).toHaveAttribute('aria-busy', 'true');
        expect(held.release, 'the vote frame was not held').toBeDefined();
        expect(await Promise.all([pageBox(no), pageBox(abstain)])).toEqual(
          before,
        );
        held.release!();

        // Then the side chosen confirms with its icon and the line under it.
        await expect(yes).toHaveAttribute('aria-pressed', 'true');
        await expect(yes).not.toHaveAttribute('aria-busy', 'true');
        const icon = yes.locator('svg.tap-confirm');
        await expect(icon).toBeVisible();
        const turn = await animationOf(icon);
        expect(turn.name).toBe('tap-turn-in');
        expect(turn.duration).toBe(reduced ? '0s' : '0.22s');
        await expect(page.locator('.vote-mine')).toHaveText('Your vote: Yes');
        await expect(page.locator('.vote-mine')).toHaveClass(/tap-note/);
        await expect(no).toHaveAttribute('aria-pressed', 'false');
      });

      test('a row opens smoothly, a dialog shows Done, Copy confirms in place', async ({
        page,
      }) => {
        await openFixture(page, 'voting');
        await viewAs(page, 'Storyteller');

        // Copy confirms with a check that pops in, in place.
        const code = page.locator('.phase-code');
        await expect(code).toHaveCount(1);
        const width = (await boxOf(code)).width;
        await code.click();
        const copied = code.locator('svg.tap-copied');
        await expect(copied).toBeVisible();
        // The short notice says so in words.
        await expect(page.locator('.short-notice')).toHaveText(
          'Table code copied.',
        );
        const pop = await animationOf(copied);
        expect(pop.name).toBe('tap-pop');
        expect(pop.duration).toBe(reduced ? '0s' : '0.22s');
        expect((await boxOf(code)).width).toBe(width);

        // A phone's seat row opens its panel smoothly.
        const row = await seatRow(page, 'Player 3');
        const panel = row.locator('.seat-item-actions');
        if (await panel.count()) {
          await expect(panel).toHaveClass(/tap-expand/);
          const open = await animationOf(panel);
          expect(open.name).toBe('tap-drop');
          expect(open.duration).toBe(reduced ? '0s' : '0.22s');
        }

        // A dialog's action waits, then shows Done before it closes; under
        // Reduce motion the dialog closes at once, with no Done.
        const label = 'Edit seat 3 · Player 3';
        await row.getByRole('button', { name: label, exact: true }).click();
        const edit = page.getByRole('dialog', { name: label });
        await edit
          .getByRole('checkbox', { name: 'Alive', exact: true })
          .click();
        await watchForDone(page);
        await edit.getByRole('button', { name: label, exact: true }).click();
        if (!reduced) {
          const done = edit.getByRole('button', { name: 'Done' });
          await expect(done).toBeVisible();
          await expect(done).toBeDisabled();
        }
        await closesAfterDone(edit);
        expect(await sawDone(page)).toBe(!reduced);
        await expect(row.locator('.life-state')).toHaveText('Dead');

        // The phone row closes smoothly too, then its panel leaves.
        const head = row.locator('.seat-item-head');
        if (await head.count()) {
          await head.click();
          await expect(head).toHaveAttribute('aria-expanded', 'false');
          if (!reduced) await expect(panel).toHaveClass(/is-closing/);
          await expect(panel).toHaveCount(0);
        }
      });

      test('an inline error rises in beside its field', async ({ page }) => {
        await page.goto('/');
        await page.locator('#join-code').fill('000000');
        const name = page.locator('input[name="name"]');
        if (await name.count()) await name.fill('Tapper');
        await page.getByRole('button', { name: 'Join game' }).click();
        const error = page.locator('.error').first();
        await expect(error).toBeVisible();
        const rise = await animationOf(error);
        expect(rise.name).toBe('tap-drop');
        expect(rise.duration).toBe(reduced ? '0s' : '0.22s');
      });
    });
  }
}
