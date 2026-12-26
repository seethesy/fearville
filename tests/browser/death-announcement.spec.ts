// A public death is announced on every device that shows it: the player's
// portrait and name move to the centre and two strokes cross the portrait
// out (the first at 1.8 s), then the screen the table shows for that moment
// appears. At dawn the sunrise comes first. A tap ends it on that device
// only; a reload or a rewind never replays it; under Reduce motion nothing
// moves.
import {
  expect,
  test,
  type Locator,
  type Page,
  type Route,
  type WebSocketRoute,
} from '@playwright/test';
import {
  DESKTOP,
  PHONE,
  closeNightPopups,
  closesAfterDone,
  controlTime,
  motionOn,
  nightTaskPlayer,
  openFixture,
  openTab,
  passTime,
  patchViews,
  skipTutorials,
  viewAs,
} from './support';

// This spec checks the animations, so it starts with them switched on.
test.beforeEach(async ({ page, context }) => {
  await motionOn(context);
  await controlTime(page);
});

const card = (page: Page) => page.getByTestId('title-card');
const announcement = (page: Page) => page.getByTestId('death-announcement');
/** The gun sight of a declared kill. */
const sight = (overlay: Locator) => overlay.locator('.moment-death-sight');
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const dawnDialog = (page: Page) =>
  page.getByRole('dialog', { name: 'Dawn · Night 2' });
/** The current step of the Storyteller's night order. */
const current = (page: Page) =>
  page
    .getByRole('list', { name: 'Tonight’s order' })
    .locator(':scope > li[aria-current="step"]');

/** A second device at the same Sandbox table, seeing it as `seat`. */
async function playerDevice(
  owner: Page,
  seat: string,
  before?: (page: Page) => Promise<void>,
) {
  // A new tab: its own sessionStorage, so its own record of moments.
  const page = await owner.context().newPage();
  await before?.(page);
  await skipTutorials(page);
  await closeNightPopups(page);
  await page.goto('/table');
  await viewAs(page, seat);
  return page;
}

/** Open the current night task; its dialog is named Resolve <task>. */
async function openTask(page: Page, name: string) {
  await expect(current(page)).toContainText(name);
  await current(page).getByRole('button', { name: 'Open task' }).click();
  const dialog = page.getByRole('dialog', {
    name: new RegExp(`^Resolve ${name}`),
  });
  await expect(dialog).toBeVisible();
  return dialog;
}

/**
 * Night 2: the Monster kills `victim`, the rest of the night is skipped
 * and the death resolved, so dawn is ready to announce.
 */
async function readyDawn(page: Page, victim: string) {
  const monster = await openTask(page, 'Monster');
  await monster
    .getByRole('radiogroup', { name: 'Chosen player' })
    .getByRole('radio', { name: victim, exact: true })
    .click();
  await monster.getByRole('button', { name: /^Resolve Monster · / }).click();
  await closesAfterDone(monster);
  for (const name of ['Succubus', 'Judge', 'Tracker']) {
    const dialog = await openTask(page, name);
    await dialog
      .getByRole('button', { name: 'Skip this task entirely' })
      .click();
    await page
      .getByRole('alertdialog', { name: new RegExp(`^Skip ${name}`) })
      .getByRole('button', { name: 'Skip task' })
      .click();
    await closesAfterDone(dialog);
  }
  const deaths = await openTask(page, 'Resolve night deaths');
  await deaths
    .getByRole('button', { name: 'Resolve Resolve night deaths' })
    .click();
  await closesAfterDone(deaths);
  await page.getByRole('button', { name: `Resolve death · ${victim}` }).click();
  const death = page.getByRole('dialog', { name: `Resolve death · ${victim}` });
  await death
    .getByRole('radiogroup', { name: /living neighbor feared/ })
    .getByRole('radio', { name: /^Player \d+$/ })
    .first()
    .click();
  await death.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await death
    .getByRole('button', { name: `Resolve death · ${victim}` })
    .click();
  await closesAfterDone(death);
}

/** The Execution review: the vote's leader, Player 2, is executed. */
async function execute(page: Page) {
  const start = page.getByRole('button', { name: 'Start the night' });
  await start.click();
  await page.getByRole('button', { name: 'Resolve death · Player 2' }).click();
  const dialog = page.getByRole('dialog', { name: 'Resolve death · Player 2' });
  await dialog
    .getByRole('button', { name: 'Resolve death · Player 2' })
    .click();
  await closesAfterDone(dialog);
}

type Announcement = { names: string[]; playerIds?: string[] } | null;

/**
 * Add a second death to every dawn announcement the page receives (whole
 * views, polls and the socket's changes), named after a player not in
 * `besides`, so the page announces two deaths.
 */
async function addSecondDeath(page: Page, besides: string[]) {
  let other: { id: string; name: string } | undefined;
  const patch = (dawn: Announcement) => {
    if (dawn?.names.length !== 1 || !other) return;
    dawn.names.push(other.name);
    dawn.playerIds?.push(other.id);
  };
  const patchView = (view: Record<string, unknown>) => {
    other ??= (view.players as { id: string; name: string }[]).find(
      (p) => !besides.includes(p.name),
    );
    patch(view.dawnAnnouncement as Announcement);
  };
  await page.route('**/api/game?*', async (route: Route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    const view = (await response.json()) as Record<string, unknown>;
    patchView(view);
    await route.fulfill({ response, json: view });
  });
  await page.routeWebSocket(/\/api\/table\/socket/, (ws: WebSocketRoute) => {
    const server = ws.connectToServer();
    ws.onMessage((message) => server.send(message));
    server.onMessage((message) => {
      const frame = JSON.parse(String(message)) as {
        type?: string;
        data?: Record<string, unknown>;
        ops?: { op: string; path: unknown[]; value?: unknown }[];
      };
      if (frame.type === 'view' && frame.data) patchView(frame.data);
      for (const op of frame.ops ?? [])
        if (op.op === 'set' && op.path.join('.') === 'dawnAnnouncement')
          patch(op.value as Announcement);
      ws.send(JSON.stringify(frame));
    });
  });
}

/** The animation delays of the first strokes, in the order shown. */
const strokeDelays = (overlay: Locator) =>
  overlay.evaluate((el) =>
    [...el.querySelectorAll('.moment-death-stroke.is-first > i')].map(
      (stroke) =>
        Number(stroke.getAnimations()[0]?.effect?.getTiming().delay ?? -1),
    ),
  );

for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(label, () => {
    test.use({ viewport });

    test('dawn plays the sunrise, then the death on the Storyteller’s and a player’s device, then the dawn dialog; a tap ends it on one device, and a reload does not replay it', async ({
      page,
    }) => {
      test.setTimeout(120_000);
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'night-2-no-rite');
      const victim = await nightTaskPlayer(page, 'Judge');
      const witness = await nightTaskPlayer(page, 'Tracker');
      const player = await playerDevice(page, witness);
      await readyDawn(page, victim);
      await page.getByRole('button', { name: 'Announce dawn' }).click();

      for (const device of [page, player]) {
        await expect(card(device)).toHaveText(/Dawn\s*Day 2/);
        // The death waits for the sunrise; the dawn dialog waits for both.
        await expect(announcement(device)).toHaveCount(0);
        await expect(dawnDialog(device)).toHaveCount(0);
      }
      await passTime(page, 3_200);
      for (const device of [page, player]) {
        await expect(announcement(device)).toBeVisible();
        await expect(announcement(device)).toContainText(victim);
        await expect(announcement(device)).toContainText(
          'Died during the night.',
        );
        await expect(card(device)).toHaveCount(0);
      }
      // The first stroke lands 1.8 s after the announcement starts.
      expect(await strokeDelays(announcement(player))).toEqual([1800]);

      // A tap ends it on the Storyteller's device only.
      await announcement(page).click();
      await expect(announcement(page)).toHaveCount(0);
      await expect(announcement(player)).toBeVisible();
      await expect(dawnDialog(page)).toBeVisible();
      await expect(dawnDialog(page)).toContainText(victim);

      // About 4.8 s, then the dawn dialog with today's words.
      await passTime(player, 4_800);
      await expect(announcement(player)).toHaveCount(0);
      const dawn = dawnDialog(player);
      await expect(dawn.getByRole('heading', { name: victim })).toBeVisible();
      await expect(dawn).toContainText('Died during the night.');

      // A reload shows the result without the moments: the dawn dialog
      // straight away.
      await player.reload();
      await expect(dawnDialog(player)).toBeVisible();
      await expect(card(player)).toHaveCount(0);
      await expect(announcement(player)).toHaveCount(0);
      await passTime(player, 3_000);
      await expect(card(player)).toHaveCount(0);
      await expect(announcement(player)).toHaveCount(0);
      await player.close();
    });

    test('several deaths play one after another in the announcement’s order', async ({
      page,
    }) => {
      test.setTimeout(120_000);
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'night-2-no-rite');
      const victim = await nightTaskPlayer(page, 'Judge');
      const witness = await nightTaskPlayer(page, 'Tracker');
      // A second death in the same announcement, shown after the first.
      const player = await playerDevice(page, witness, (device) =>
        addSecondDeath(device, [victim, witness]),
      );
      await readyDawn(page, victim);
      await page.getByRole('button', { name: 'Announce dawn' }).click();
      await card(player).click();
      const overlay = announcement(player);
      await expect(overlay).toBeVisible();
      const names = overlay.locator('.moment-death-name');
      await expect(names).toHaveCount(2);
      await expect(names.first()).toHaveText(victim);
      // Each has its own strokes, half a second apart, and no gun sight:
      // that is for a declared kill.
      expect(await strokeDelays(overlay)).toEqual([1800, 2320]);
      await expect(sight(overlay)).toHaveCount(0);
      await player.unrouteAll({ behavior: 'ignoreErrors' });
      await player.close();
    });

    test('an execution plays the same announcement for the executed player, then nightfall; a rewind replays neither', async ({
      page,
    }) => {
      test.setTimeout(120_000);
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'day-review');
      await expect(heading(page)).toHaveText('Execution review');
      const player = await playerDevice(page, 'Player 3');

      await execute(page);
      for (const device of [page, player]) {
        await expect(announcement(device)).toBeVisible();
        await expect(announcement(device)).toContainText('Player 2');
        await expect(announcement(device)).toContainText('Executed.');
        await expect(sight(announcement(device))).toHaveCount(0);
      }
      await announcement(page).click();
      await expect(announcement(page)).toHaveCount(0);
      await passTime(player, 4_800);
      await expect(announcement(player)).toHaveCount(0);

      await page.getByRole('button', { name: 'Start the night' }).click();
      for (const device of [page, player])
        await expect(card(device)).toHaveText(/Night falls\s*Night 2/);
      await card(page).click();

      // A device that joins at night, then the Storyteller's rewind back to
      // the day: neither the sunrise nor the execution plays there.
      const late = await playerDevice(page, 'Player 4');
      await expect(heading(late)).toHaveText('Night 2');
      await openTab(page, 'Controls');
      await page.getByRole('button', { name: 'Undo last decision' }).click();
      await page
        .getByRole('alertdialog', { name: 'Undo last decision?' })
        .getByRole('button', { name: 'Undo', exact: true })
        .click();
      await expect(heading(late)).toHaveText('Execution review');
      await passTime(late, 3_000);
      await expect(card(late)).toHaveCount(0);
      await expect(announcement(late)).toHaveCount(0);
      for (const device of [player, late]) await device.close();
    });

    test('under Reduce motion the portrait shows crossed out at once, without movement', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await skipTutorials(page);
      await closeNightPopups(page);
      await openFixture(page, 'day-review');
      await execute(page);
      const overlay = announcement(page);
      await expect(overlay).toBeVisible();
      await expect(overlay).toContainText('Player 2');
      expect(
        await overlay.evaluate(
          (el) => el.getAnimations({ subtree: true }).length,
        ),
      ).toBe(0);
      const stroke = overlay.locator('.moment-death-stroke.is-first > i');
      expect(
        await stroke.evaluate((el) => getComputedStyle(el).transform),
      ).toBe('none');
      expect(
        await overlay
          .locator('.moment-death-alive')
          .evaluate((el) => getComputedStyle(el).opacity),
      ).toBe('0');
      // Dismissed after the same time, or with a tap.
      await passTime(page, 4_800);
      await expect(overlay).toHaveCount(0);
    });
  });

/** The table refetches its view when its page is shown again. */
const refetchView = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new Event('pageshow')));

// A public ability's kill by day: the same announcement, with the acting
// player and the role their public declaration named on the line above.
// The view is patched with the public record (lib/game/view/player.ts
// declaredDeath); tests/table-moments.test.ts covers when the server sets it.
for (const [label, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  test.describe(`a declared kill at ${label} width`, () => {
    test.use({ viewport });

    test('a Vigilante’s kill by day plays the death announcement with the acting player and the role', async ({
      page,
    }) => {
      let declared: { role: string | null } | null = null;
      await patchViews(page, (view) => {
        if (!declared) return;
        const players = view.players as {
          id: string;
          name: string;
          publicAlive: boolean;
        }[];
        const alive = players.filter((p) => p.publicAlive);
        const [by, target] = alive;
        target.publicAlive = false;
        view.declaredDeath = {
          id: 'kill-1',
          player: by.id,
          by: by.name,
          role: declared.role,
          target: target.id,
        };
      });
      await skipTutorials(page);
      await openFixture(page, 'discussion');
      const seat = 'Player 1';
      await viewAs(page, seat);
      const announcement = page.getByTestId('death-announcement');
      await expect(announcement).toHaveCount(0);
      declared = { role: 'Vigilante' };
      await refetchView(page);
      await expect(announcement).toBeVisible();
      await expect(announcement.locator('.moment-death-line')).toHaveText(
        /^Player \d+ · the Vigilante$/,
      );
      await expect(announcement.locator('.moment-death-caption')).toHaveText(
        'is struck down.',
      );
      // A sight closes on the target before the first stroke.
      await expect(sight(announcement)).toHaveCount(1);
      await announcement.click();
      await expect(announcement).toHaveCount(0);
      // A reload does not replay it, on the Storyteller's view the Sandbox
      // opens on or back on the seat.
      await page.reload();
      await expect(page.locator('.table-header .table-identity')).toHaveText(
        'STORYTELLER',
      );
      await passTime(page, 1_000);
      await expect(announcement).toHaveCount(0);
      await viewAs(page, seat);
      await passTime(page, 1_000);
      await expect(announcement).toHaveCount(0);
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    });
  });

test('an Amnesiac’s kill by day names only the acting player', async ({
  page,
}) => {
  let on = false;
  await patchViews(page, (view) => {
    if (!on) return;
    const players = view.players as {
      id: string;
      name: string;
      publicAlive: boolean;
    }[];
    const [by, target] = players.filter((p) => p.publicAlive);
    target.publicAlive = false;
    view.declaredDeath = {
      id: 'kill-2',
      player: by.id,
      by: by.name,
      role: null,
      target: target.id,
    };
  });
  await skipTutorials(page);
  await openFixture(page, 'discussion');
  await viewAs(page, 'Player 1');
  const announcement = page.getByTestId('death-announcement');
  on = true;
  await refetchView(page);
  await expect(announcement.locator('.moment-death-line')).toHaveText(
    /^Player \d+$/,
  );
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
